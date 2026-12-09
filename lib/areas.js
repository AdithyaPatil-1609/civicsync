// Point-in-polygon lookup and per-area summaries for click-to-highlight.
import { haversine, midpoint } from "./geo.js";

function inRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if (yi > p[0] !== yj > p[0] && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function contains(area, p) {
  const [s, w, n, e] = area.bbox;
  if (p[0] < s || p[0] > n || p[1] < w || p[1] > e) return false;
  return area.rings.some((r) => inRing(p, r));
}

// Prefer the smallest OSM neighbourhood under the point (what people call the area);
// always also report the official BBMP ward.
export function findArea(areas, p) {
  if (!areas) return null;
  const ward = areas.wards.find((w) => contains(w, p)) ?? null;
  const hood = areas.neighbourhoods.filter((n) => contains(n, p)).sort((a, b) => a.area_km2 - b.area_km2)[0] ?? null;
  if (!hood && !ward) return null;
  return { ...(hood ?? ward), ward };
}

export function searchAreas(areas, q) {
  if (!areas || !q) return null;
  const t = q.trim().toLowerCase();
  return areas.neighbourhoods.find((n) => n.name.toLowerCase() === t) ?? areas.wards.find((w) => w.name.toLowerCase() === t) ?? null;
}

export function areaStats(area, { roads, bandOf, impacts, water, pipeStatus, activeWards, grid }) {
  const inside = (p) => contains(area, p);
  const segs = roads.segments.filter((s) => inside(midpoint(s.geometry)));
  const roadKm = segs.reduce((t, s) => t + s.length_m, 0) / 1000;
  const bad = segs.filter((s) => ["poor", "critical"].includes(bandOf(s)));
  const badKm = bad.reduce((t, s) => t + s.length_m, 0) / 1000;
  const potholes = segs.reduce((t, s) => t + s.potholes, 0);
  const closed = segs.filter((s) => impacts.blocked.has(s.id)).length;
  const worst = [...bad].sort((a, b) => a.condition - b.condition)[0];

  const pipes = water.pipes.filter((p) => p.geometry.some(inside));
  const bursts = pipes.filter((p) => pipeStatus[p.id] === "burst");
  const atRisk = pipes.filter((p) => pipeStatus[p.id] === "at_risk");
  const incidents = activeWards.filter((w) => inside([w.lat, w.lng]));

  const c = area.centroid;
  const powerAreas = grid.areas.filter((a) => inside([a.lat, a.lng]));
  const supply = powerAreas.length ? powerAreas : [grid.areas.reduce((b, a) => (haversine(c, [a.lat, a.lng]) < haversine(c, [b.lat, b.lng]) ? a : b))];
  const served = supply.reduce((t, a) => t + a.delivered, 0) / supply.reduce((t, a) => t + a.demand, 0);
  const mainFeeder = grid.feeders.find((f) => f.main && f.to === supply[0].id);
  const station = mainFeeder && grid.substations.find((s) => s.id === mainFeeder.from);
  const substations = grid.substations.filter((s) => inside([s.lat, s.lng]));

  const floods = impacts.floodSpots.filter((s) => inside([s.lat, s.lng]) || haversine(c, [s.lat, s.lng]) < s.radius);

  const issues =
    bursts.length + incidents.filter((i) => i.type === "pipe_rupture").length + closed + (served < 0.9 ? 1 : 0) +
    floods.filter((f) => f.severity >= 0.62).length;
  return {
    roadKm, badKm, potholes, closed, worst, segCount: segs.length,
    pipes: pipes.length, bursts, atRisk, incidents,
    served, supplyName: supply.map((a) => a.name).join(", "), station, substations, estimated: !powerAreas.length,
    floods, issues,
  };
}
