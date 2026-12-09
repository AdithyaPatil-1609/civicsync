/**
 * Hazard-aware routing.
 *  1. Ask OSRM (real OpenStreetMap streets) for the fastest route + alternatives.
 *  2. Build one more candidate with Dijkstra over the city corridor graph, where each
 *     corridor's weight includes traffic, road condition and active hazards; then let
 *     OSRM draw it on real streets through those waypoints.
 *  3. Score every candidate with live traffic, bad-road slowdowns, flooding and
 *     pipe-burst closures, and recommend the quickest *safe* one.
 */
import { NextResponse } from "next/server";
import { loadCity } from "@/lib/cityData";
import { dijkstra } from "@/lib/graph";
import { haversine, pointSegDist, distToLine } from "@/lib/geo";

const PEAK = [0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.45, 0.85, 1, 0.9, 0.7, 0.6, 0.6, 0.6, 0.6, 0.65, 0.8, 0.95, 1, 0.95, 0.75, 0.5, 0.3, 0.2];
const COND_PENALTY = { good: 0, fair: 0.06, poor: 0.2, critical: 0.5 };

let index = null;
function segIndex() {
  if (index) return index;
  const { roads } = loadCity();
  const cell = 0.004;
  const grid = new Map();
  const segs = Object.fromEntries(roads.segments.map((s) => [s.id, s]));
  for (const s of roads.segments) {
    for (let i = 1; i < s.geometry.length; i++) {
      const a = s.geometry[i - 1], b = s.geometry[i];
      for (let x = Math.floor(Math.min(a[0], b[0]) / cell); x <= Math.floor(Math.max(a[0], b[0]) / cell); x++)
        for (let y = Math.floor(Math.min(a[1], b[1]) / cell); y <= Math.floor(Math.max(a[1], b[1]) / cell); y++) {
          const k = `${x}:${y}`;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push([s.id, a, b]);
        }
    }
  }
  index = { grid, cell, segs };
  return index;
}
function matchSegment(p) {
  const { grid, cell, segs } = segIndex();
  const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
  let best = null, bestD = 30;
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (const [id, a, b] of grid.get(`${cx + dx}:${cy + dy}`) ?? []) {
        const d = pointSegDist(p, a, b);
        if (d < bestD) { bestD = d; best = id; }
      }
  return best ? segs[best] : null;
}

const osrmCache = new Map();
async function osrm(points, alternatives = false) {
  const coords = points.map(([lat, lng]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(";");
  const key = coords + alternatives;
  if (osrmCache.has(key)) return osrmCache.get(key);
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson${alternatives ? "&alternatives=3" : ""}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  const data = await res.json();
  if (data.code !== "Ok") throw new Error(data.message || "No route found");
  const routes = data.routes.map((r) => ({ geometry: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]), distance: r.distance, duration: r.duration }));
  osrmCache.set(key, routes);
  if (osrmCache.size > 300) osrmCache.delete(osrmCache.keys().next().value);
  return routes;
}

function score(route, h) {
  const peak = PEAK[h.hour ?? new Date().getHours()];
  const g = route.geometry;
  const hazards = [];
  let time = 0, badM = 0;
  const hitSegs = new Set();
  let blocked = false;
  for (let i = 1; i < g.length; i++) {
    const d = haversine(g[i - 1], g[i]);
    const base = (d / route.distance) * route.duration;
    const mid = [(g[i - 1][0] + g[i][0]) / 2, (g[i - 1][1] + g[i][1]) / 2];
    const seg = d > 2 ? matchSegment(mid) : null;
    let mult = 1 + 0.35 * peak;
    if (seg) {
      mult = 1 + seg.traffic_index * peak * 0.9 + COND_PENALTY[h.bands?.[seg.id] ?? seg.band];
      if ((h.bands?.[seg.id] ?? seg.band) === "poor" || (h.bands?.[seg.id] ?? seg.band) === "critical") badM += d;
      if (h.blocked.has(seg.id)) {
        if (!hitSegs.has(seg.name)) { blocked = true; hazards.push({ type: "flood", name: `${seg.name} closed (flooded)`, penalty: hitSegs.size ? 240 : 1200 }); }
        hitSegs.add(seg.name);
      } else if (h.waterlogged.has(seg.id)) mult += 0.6;
    }
    time += base * mult * (h.roadFactor ?? 1);
  }
  for (const s of h.floodSpots) {
    const d = distToLine([s.lat, s.lng], g);
    if (d < s.radius * 0.55 && !hazards.some((x) => x.type === "flood" && x.spot === s.id)) {
      const p = s.severity >= 0.62 ? 600 : Math.round(240 * s.severity);
      hazards.push({ type: "flood", spot: s.id, name: `Water-logging at ${s.name}`, penalty: p });
    }
  }
  for (const b of h.bursts) {
    if (distToLine([b.lat, b.lng], g) < 140) hazards.push({ type: "burst", name: `Pipe burst — ${b.name}`, penalty: 420 });
  }
  const penalty = hazards.reduce((s, x) => s + x.penalty, 0);
  return {
    geometry: g,
    distance: Math.round(route.distance),
    freeflow: Math.round(route.duration),
    eta: Math.round(time + penalty),
    driveTime: Math.round(time),
    badRoadKm: +(badM / 1000).toFixed(1),
    hazards,
    blocked,
  };
}

function graphGuided(from, to, h) {
  const { landmarks, roads } = loadCity();
  const nearest = (p) => landmarks.reduce((b, l) => { const d = haversine(p, [l.lat, l.lng]); return d < b.d ? { l, d } : b; }, { d: Infinity }).l;
  const A = nearest(from), B = nearest(to);
  if (A.id === B.id) return null;
  const segById = Object.fromEntries(roads.segments.map((s) => [s.id, s]));
  const peak = PEAK[h.hour ?? new Date().getHours()];
  const adj = {};
  for (const c of roads.corridors) {
    let w = 0;
    for (const id of c.segments) {
      const s = segById[id];
      const band = h.bands?.[id] ?? s.band;
      w += s.freeflow_s * (1 + s.traffic_index * peak * 0.9 + COND_PENALTY[band] + (h.waterlogged.has(id) ? 0.6 : 0)) + (h.blocked.has(id) ? 5000 : 0);
    }
    for (const b of h.bursts) if (c.from === b.landmark || c.to === b.landmark) w += 420;
    for (const s of h.floodSpots) if (s.severity >= 0.62 && (c.from === s.id || c.to === s.id)) w += 2500;
    (adj[c.from] ??= []).push({ to: c.to, weight: w, edgeId: c.id });
    (adj[c.to] ??= []).push({ to: c.from, weight: w, edgeId: c.id });
  }
  const res = dijkstra(adj, A.id, B.id);
  if (!res) return null;
  const lm = Object.fromEntries(landmarks.map((l) => [l.id, l]));
  return { via: res.path.map((id) => lm[id].name), waypoints: res.path.map((id) => [lm[id].lat, lm[id].lng]) };
}

export async function POST(req) {
  const body = await req.json().catch(() => null);
  if (!body?.from || !body?.to) return NextResponse.json({ error: "Pick a start and a destination." }, { status: 400 });
  const h = {
    hour: body.hour,
    floodSpots: body.floodSpots ?? [],
    bursts: body.bursts ?? [],
    blocked: new Set(body.blocked ?? []),
    waterlogged: new Set(body.waterlogged ?? []),
    bands: body.bands ?? {},
    roadFactor: body.roadFactor ?? 1,
  };
  try {
    const candidates = (await osrm([body.from, body.to], true)).map((r, i) => ({ ...r, label: i === 0 ? "Shortest drive (OSRM)" : `Alternative ${i}` }));
    const guided = graphGuided(body.from, body.to, h);
    if (guided) {
      try {
        const [r] = await osrm([body.from, ...guided.waypoints, body.to]);
        candidates.push({ ...r, label: `Hazard-aware via ${guided.via.slice(1, -1).slice(0, 3).join(" · ") || guided.via.join(" · ")}`, via: guided.via });
      } catch { /* guided candidate optional */ }
    }
    const scored = candidates.map((c) => ({ label: c.label, via: c.via, ...score(c, h) }));
    // de-duplicate near-identical routes
    const unique = [];
    for (const s of scored) if (!unique.some((u) => Math.abs(u.distance - s.distance) < 150 && Math.abs(u.eta - s.eta) < 45)) unique.push(s);
    unique.sort((a, b) => (a.blocked - b.blocked) || a.eta - b.eta);
    const fastestRaw = Math.min(...unique.map((u) => u.freeflow));
    return NextResponse.json({ routes: unique.map((u, i) => ({ ...u, recommended: i === 0, isRawFastest: u.freeflow === fastestRaw })) });
  } catch (e) {
    return NextResponse.json({ error: `Routing failed: ${e.message}` }, { status: 502 });
  }
}
