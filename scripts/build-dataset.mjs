#!/usr/bin/env node
/**
 * CivicSync dataset builder
 * ─────────────────────────
 * Merges three sources into one organised city dataset under data/processed:
 *
 *   1. REAL road geometry + street names  → OSRM (OpenStreetMap routing engine)
 *   2. Water network + sensor history      → source-projects/epoch (network.json,
 *                                             water_data.json, synthetic_consumption.csv)
 *   3. City graph + flood / power model    → source-projects/twins (cityGraph, algorithms)
 *
 * Road condition, traffic and power-load values are MODELLED (seeded, deterministic),
 * because no open live feed exists for them. Swap them for real feeds when available —
 * see data/README.md for the schema each file must follow.
 *
 * Usage:  npm run data          (OSRM responses are cached in data/cache, so re-runs are offline)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "processed");
const CACHE = path.join(ROOT, "data", "cache", "osrm");
const EPOCH = path.join(ROOT, "source-projects", "epoch", "epoch-water-management-system-main");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

// ─── Deterministic RNG ────────────────────────────────────────
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(2026);
const rand = (a, b) => a + rng() * (b - a);
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

// ─── Geo helpers ──────────────────────────────────────────────
const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;
export function haversine([lat1, lng1], [lat2, lng2]) {
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function simplify(points, tol = 0.00006) {
  // Douglas–Peucker on [lat,lng]
  if (points.length < 3) return points;
  const sq = (p, a, b) => {
    let [x, y] = a; let dx = b[0] - x, dy = b[1] - y;
    if (dx || dy) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = p[0] - x; dy = p[1] - y; return dx * dx + dy * dy;
  };
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop(); let max = 0, idx = 0;
    for (let i = s + 1; i < e; i++) { const d = sq(points[i], points[s], points[e]); if (d > max) { max = d; idx = i; } }
    if (max > tol * tol) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return points.filter((_, i) => keep[i]).map(([a, b]) => [round(a, 5), round(b, 5)]);
}

// ─── 1. Landmarks (nodes of the city graph) ───────────────────
// floodProne: historically water-logged spots (BBMP / KSNDMC hotspot lists, news reports)
// roadStress: 0–1, how prone the area is to potholes / surface damage (modelled)
const LANDMARKS = [
  ["majestic", "Majestic (KBS)", 12.9767, 77.5713, { floodProne: 0.6, roadStress: 0.5 }],
  ["mg_road", "MG Road", 12.9756, 77.6050, { roadStress: 0.2 }],
  ["shivajinagar", "Shivajinagar", 12.9857, 77.6050, { floodProne: 0.5, roadStress: 0.5 }],
  ["ulsoor", "Ulsoor", 12.9810, 77.6200, { roadStress: 0.3 }],
  ["indiranagar", "Indiranagar", 12.9719, 77.6412, { roadStress: 0.3 }],
  ["domlur", "Domlur", 12.9609, 77.6387, { roadStress: 0.35 }],
  ["koramangala", "Koramangala", 12.9352, 77.6245, { floodProne: 0.55, roadStress: 0.45 }],
  ["silk_board", "Silk Board Jn", 12.9177, 77.6233, { floodProne: 0.9, roadStress: 0.8 }],
  ["btm", "BTM Layout", 12.9166, 77.6101, { floodProne: 0.4, roadStress: 0.55 }],
  ["hsr", "HSR Layout", 12.9116, 77.6474, { floodProne: 0.6, roadStress: 0.5 }],
  ["bellandur", "Bellandur", 12.9260, 77.6762, { floodProne: 0.95, roadStress: 0.85 }],
  ["marathahalli", "Marathahalli", 12.9569, 77.7011, { floodProne: 0.5, roadStress: 0.7 }],
  ["whitefield", "Whitefield", 12.9698, 77.7500, { floodProne: 0.3, roadStress: 0.75 }],
  ["varthur", "Varthur", 12.9406, 77.7470, { floodProne: 0.7, roadStress: 0.8 }],
  ["kadugodi", "Kadugodi", 12.9970, 77.7600, { roadStress: 0.6 }],
  ["mahadevapura", "Mahadevapura", 12.9910, 77.6880, { floodProne: 0.65, roadStress: 0.7 }],
  ["kr_puram", "KR Puram", 13.0050, 77.6960, { floodProne: 0.8, roadStress: 0.8 }],
  ["banaswadi", "Banaswadi", 13.0140, 77.6510, { roadStress: 0.5 }],
  ["kalyan_nagar", "Kalyan Nagar", 13.0250, 77.6400, { roadStress: 0.45 }],
  ["hennur", "Hennur", 13.0350, 77.6400, { floodProne: 0.6, roadStress: 0.75 }],
  ["hebbal", "Hebbal", 13.0358, 77.5970, { floodProne: 0.7, roadStress: 0.4 }],
  ["rt_nagar", "RT Nagar", 13.0210, 77.5950, { roadStress: 0.35 }],
  ["yelahanka", "Yelahanka", 13.1007, 77.5963, { roadStress: 0.45 }],
  ["jalahalli", "Jalahalli", 13.0450, 77.5480, { roadStress: 0.4 }],
  ["peenya", "Peenya Industrial", 13.0300, 77.5200, { floodProne: 0.3, roadStress: 0.85 }],
  ["yeshwanthpur", "Yeshwanthpur", 13.0237, 77.5507, { floodProne: 0.35, roadStress: 0.55 }],
  ["malleshwaram", "Malleshwaram", 12.9950, 77.5700, { roadStress: 0.25 }],
  ["rajajinagar", "Rajajinagar", 12.9900, 77.5520, { roadStress: 0.3 }],
  ["vijayanagar", "Vijayanagar", 12.9650, 77.5300, { roadStress: 0.4 }],
  ["nagarbhavi", "Nagarbhavi", 12.9600, 77.5100, { roadStress: 0.55 }],
  ["rr_nagar", "RR Nagar", 12.9274, 77.5155, { roadStress: 0.6 }],
  ["kengeri", "Kengeri", 12.9081, 77.4850, { roadStress: 0.6 }],
  ["banashankari", "Banashankari", 12.9255, 77.5468, { roadStress: 0.4 }],
  ["basavanagudi", "Basavanagudi", 12.9420, 77.5740, { roadStress: 0.25 }],
  ["lalbagh", "Lalbagh", 12.9507, 77.5848, { roadStress: 0.2 }],
  ["jayanagar", "Jayanagar", 12.9250, 77.5830, { floodProne: 0.3, roadStress: 0.3 }],
  ["jp_nagar", "JP Nagar", 12.9063, 77.5857, { roadStress: 0.4 }],
  ["bannerghatta", "Bannerghatta Rd", 12.8950, 77.6010, { floodProne: 0.35, roadStress: 0.65 }],
  ["bommanahalli", "Bommanahalli", 12.9000, 77.6300, { floodProne: 0.55, roadStress: 0.7 }],
  ["electronic_city", "Electronic City", 12.8452, 77.6602, { floodProne: 0.4, roadStress: 0.6 }],
  ["sarjapur", "Sarjapur Rd", 12.9100, 77.6860, { floodProne: 0.6, roadStress: 0.85 }],
  ["kanakapura", "Kanakapura Rd", 12.8800, 77.5600, { roadStress: 0.5 }],
].map(([id, name, lat, lng, m]) => ({ id, name, lat, lng, floodProne: m.floodProne ?? 0.1, roadStress: m.roadStress ?? 0.3 }));

const byId = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
const pt = (l) => [l.lat, l.lng];

// ─── OSRM with on-disk cache ──────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let networkCalls = 0;
async function osrm(coords, key) {
  const file = path.join(CACHE, `${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const c = coords.map(([lat, lng]) => `${lng},${lat}`).join(";");
  const url = `https://router.project-osrm.org/route/v1/driving/${c}?overview=full&geometries=geojson&steps=true`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      networkCalls++;
      const res = await fetch(url, { headers: { "User-Agent": "CivicSync-dataset-builder/0.1" } });
      if (res.ok) {
        const data = await res.json();
        if (data.code === "Ok") { fs.writeFileSync(file, JSON.stringify(data)); await sleep(250); return data; }
      }
    } catch { /* retry */ }
    await sleep(1000 * 2 ** attempt);
  }
  return null;
}

// ─── 2. Road corridors (k-nearest neighbour graph routed on real streets) ──
function buildCorridorPairs(k = 3) {
  const pairs = new Map();
  for (const a of LANDMARKS) {
    const near = LANDMARKS.filter((b) => b !== a)
      .map((b) => [b, haversine(pt(a), pt(b))])
      .sort((x, y) => x[1] - y[1])
      .slice(0, k);
    for (const [b] of near) {
      const key = [a.id, b.id].sort().join("__");
      if (!pairs.has(key)) pairs.set(key, [a.id, b.id].sort());
    }
  }
  return [...pairs.values()];
}

function conditionFor(stress) {
  // 0 = destroyed, 100 = perfect.  Higher area stress → lower, noisier scores.
  const c = 94 - stress * 68 + (rng() - 0.5) * 40;
  return Math.max(8, Math.min(98, Math.round(c)));
}
const bandOf = (c) => (c >= 75 ? "good" : c >= 55 ? "fair" : c >= 35 ? "poor" : "critical");

async function buildRoads() {
  const pairs = buildCorridorPairs(3);
  console.log(`→ Routing ${pairs.length} corridors on real streets via OSRM…`);
  const segments = [];
  const corridors = [];
  let segId = 0;
  for (const [aId, bId] of pairs) {
    const a = byId[aId], b = byId[bId];
    const data = await osrm([pt(a), pt(b)], `c_${aId}__${bId}`);
    if (!data) { console.warn(`  ! no route ${aId}→${bId}`); continue; }
    const route = data.routes[0];
    const stress = (a.roadStress + b.roadStress) / 2;
    const flood = Math.max(a.floodProne, b.floodProne);
    const corridorSegs = [];
    // one segment per OSRM step that has a street name & real length
    for (const leg of route.legs) {
      for (const step of leg.steps) {
        if (step.distance < 60) continue;
        const coords = step.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        const condition = conditionFor(stress);
        const potholes = Math.max(0, Math.round(((100 - condition) / 100) * (step.distance / 1000) * rand(4, 14)));
        const seg = {
          id: `R${++segId}`,
          name: step.name || step.ref || "Local road",
          corridor: `${aId}__${bId}`,
          length_m: Math.round(step.distance),
          freeflow_s: Math.round(step.duration),
          condition,
          band: bandOf(condition),
          potholes,
          flood_risk: round(Math.min(1, flood * rand(0.5, 1.05)), 2),
          traffic_index: round(Math.min(1, 0.25 + stress * 0.4 + rng() * 0.35), 2), // 0 free → 1 jammed (peak-hour baseline)
          geometry: simplify(coords),
        };
        segments.push(seg);
        corridorSegs.push(seg.id);
      }
    }
    corridors.push({
      id: `${aId}__${bId}`, from: aId, to: bId,
      distance_m: Math.round(route.distance), duration_s: Math.round(route.duration),
      segments: corridorSegs,
    });
  }
  return { segments, corridors };
}

// ─── 3. Water network (epoch network.json topology, placed on the city) ──
async function buildWater() {
  const net = JSON.parse(fs.readFileSync(path.join(EPOCH, "network.json"), "utf8"));
  const sensor = JSON.parse(fs.readFileSync(path.join(EPOCH, "water_data.json"), "utf8"));
  const nodeIds = [...new Set(net.flatMap((e) => [e.from, e.to]))].sort((x, y) => x - y);

  // Node 0 is the bulk inflow; place it at the Cauvery inlet (south-west), then greedily
  // place each child at the closest unused landmark to its parent — keeps pipes short and plausible.
  const children = {};
  for (const e of net) (children[e.from] ??= []).push(e.to);
  const placed = { 0: { id: "inlet", name: "Cauvery Bulk Inlet (Tataguni)", lat: 12.862, lng: 77.512 } };
  const used = new Set();
  const queue = [0];
  while (queue.length) {
    const p = queue.shift();
    for (const c of children[p] ?? []) {
      const parent = placed[p];
      const best = LANDMARKS.filter((l) => !used.has(l.id))
        .map((l) => [l, haversine([parent.lat, parent.lng], pt(l))])
        .sort((x, y) => x[1] - y[1])[0][0];
      used.add(best.id);
      placed[c] = best;
      queue.push(c);
    }
  }

  // Per-zone sensor statistics from water_data.json (Zone_N ↔ network node N)
  const stats = {};
  for (const r of sensor) {
    const n = Number(r.zone.split("_")[1]);
    const s = (stats[n] ??= { readings: 0, consumption: 0, pressure: 0, anomalies: {}, last: [] });
    s.readings++; s.consumption += r.consumption; s.pressure += r.pressure;
    if (r.anomaly) s.anomalies[r.anomaly] = (s.anomalies[r.anomaly] ?? 0) + 1;
    s.last.push(r);
  }

  const nodes = nodeIds.map((n) => {
    const p = placed[n], s = stats[n];
    const recent = s.last.slice(-20); // last 5 days (6-hourly)
    const recentAnoms = recent.filter((r) => r.anomaly).map((r) => r.anomaly);
    return {
      id: `W${n}`, node: n, name: n === 0 ? p.name : `${p.name} Service Node`, landmark: p.id ?? null,
      lat: p.lat, lng: p.lng, kind: n === 0 ? "inlet" : (children[n] ? "junction" : "terminal"),
      avg_consumption_kl: round(s.consumption / s.readings, 1),
      pressure_bar: round(s.pressure / s.readings, 2),
      anomaly_counts: s.anomalies,
      recent_anomalies: recentAnoms,
      series: s.last.slice(-28).map((r) => round(r.consumption, 1)), // last 7 days for sparklines
    };
  });
  const nodeByNum = Object.fromEntries(nodes.map((n) => [n.node, n]));

  console.log(`→ Routing ${net.length} water mains along streets…`);
  const pipes = [];
  for (const e of net) {
    const a = nodeByNum[e.from], b = nodeByNum[e.to];
    const data = await osrm([[a.lat, a.lng], [b.lat, b.lng]], `w_${e.from}__${e.to}`);
    const geom = data ? data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]) : [[a.lat, a.lng], [b.lat, b.lng]];
    const leakHist = (b.anomaly_counts.leak ?? 0) + (b.anomaly_counts.drop ?? 0);
    const recentLeak = [...b.recent_anomalies, ...a.recent_anomalies].some((x) => x === "leak" || x === "drop");
    const age = Math.round(rand(4, 48));
    const health = Math.max(5, Math.round(100 - leakHist * 6 - age * 0.6 - (recentLeak ? 25 : 0) + rand(-6, 6)));
    pipes.push({
      id: `P${e.from}-${e.to}`, from: a.id, to: b.id,
      capacity_mld: round(e.capacity, 1),
      diameter_mm: e.capacity > 120 ? 900 : e.capacity > 80 ? 600 : 450,
      material: age > 30 ? "Cast iron" : age > 15 ? "Ductile iron" : "HDPE",
      age_years: age,
      length_m: data ? Math.round(data.routes[0].distance) : Math.round(haversine([a.lat, a.lng], [b.lat, b.lng])),
      leak_events_30d: leakHist,
      health,
      status: recentLeak ? "burst" : health < 45 ? "at_risk" : "ok",
      geometry: simplify(geom),
    });
  }
  return { nodes, pipes };
}

// ─── 4. Ward-level consumption history (epoch synthetic_consumption.csv) ──
function buildWards() {
  const csv = fs.readFileSync(path.join(EPOCH, "scripts", "data", "synthetic_consumption.csv"), "utf8").trim().split("\n");
  csv.shift();
  const wards = {};
  let first = null, last = null;
  for (const line of csv) {
    const [ts, ward, litres, type] = line.split(",");
    first ??= ts; last = ts;
    const w = (wards[ward] ??= { total: 0, hours: 0, types: {}, events: [], daily: {} });
    const v = Number(litres);
    w.total += v; w.hours++;
    const day = ts.slice(0, 10);
    w.daily[day] = (w.daily[day] ?? 0) + v;
    if (type !== "normal") {
      w.types[type] = (w.types[type] ?? 0) + 1;
      const prev = w.events.at(-1);
      if (prev && prev.type === type && Date.parse(ts) - Date.parse(prev.end) <= 3600e3) prev.end = ts;
      else w.events.push({ type, start: ts, end: ts });
    }
  }
  const lastMs = Date.parse(last);
  const out = Object.entries(wards).map(([id, w]) => {
    const [, num, sub] = id.split("-");
    const lm = LANDMARKS[(Number(num) - 1) % LANDMARKS.length];
    const ang = ("ABCDE".indexOf(sub) / 5) * Math.PI * 2 + Number(num);
    const r = 0.006 + ((Number(num) * 7) % 5) * 0.0012;
    return {
      id, landmark: lm.id, area: lm.name,
      lat: round(lm.lat + Math.sin(ang) * r, 5), lng: round(lm.lng + Math.cos(ang) * r, 5),
      avg_kl_per_hour: round(w.total / w.hours / 1000, 2),
      anomaly_hours: w.types,
      incidents: w.events.map((e) => ({ ...e, hours: Math.round((Date.parse(e.end) - Date.parse(e.start)) / 3600e3) + 1 })),
      active: w.events.filter((e) => lastMs - Date.parse(e.end) <= 7 * 24 * 3600e3).map((e) => e.type),
      daily_kl: Object.values(w.daily).map((v) => round(v / 1000, 1)),
    };
  });
  return { wards: out, range: { first, last }, rows: csv.length };
}

// ─── 5. Power grid (modelled 3-tier network) ─────────────────
// 400/220 kV receiving stations → 220 kV lines → 220/66 kV stations → 66 kV lines →
// 66/11 kV distribution substations → 11 kV feeders → areas.
// Station localities follow KPTCL / BESCOM names; positions and ratings are approximate.
function buildPower() {
  const TX = [
    ["SS_SOMANAHALLI", "Somanahalli", "400/220 kV", 12.866, 77.540, 820, 800],
    ["SS_HOODY", "Hoody", "400/220 kV", 12.990, 77.716, 700, 650],
    ["SS_PEENYA", "Peenya", "220/66 kV", 13.034, 77.512, 340, 300],
    ["SS_HEBBAL", "Hebbal", "220/66 kV", 13.046, 77.590, 320, 0],
    ["SS_YLK", "Yelahanka", "220/66 kV", 13.105, 77.585, 260, 200],
    ["SS_HSR", "HSR Layout", "220/66 kV", 12.908, 77.642, 320, 0],
    ["SS_ECITY", "Electronic City", "220/66 kV", 12.851, 77.668, 280, 0],
    ["SS_SUBRAMANYAPURA", "Subramanyapura", "220/66 kV", 12.895, 77.545, 280, 0],
  ].map(([id, name, voltage, lat, lng, cap, imp]) => ({ id, name: `${name} ${voltage}`, short: name, tier: "transmission", voltage, lat, lng, capacity_mw: cap, import_mw: imp }));

  const hour = 19; // evening peak baseline
  const areas = LANDMARKS.map((l) => ({ id: l.id, name: l.name, lat: l.lat, lng: l.lng, demand_mw: round(rand(14, 52) * 1.18, 1) }));

  // Pick 18 distribution substations by farthest-point sampling, then cluster areas around them.
  const K = 18;
  const seeds = [areas.find((a) => a.id === "majestic")];
  while (seeds.length < K) {
    const far = areas.filter((a) => !seeds.includes(a))
      .map((a) => [a, Math.min(...seeds.map((s) => haversine([a.lat, a.lng], [s.lat, s.lng])))])
      .sort((x, y) => y[1] - x[1])[0][0];
    seeds.push(far);
  }
  const clusterOf = (a) => seeds.reduce((b, s) => (haversine([a.lat, a.lng], [s.lat, s.lng]) < haversine([a.lat, a.lng], [b.lat, b.lng]) ? s : b));
  const NAME = { majestic: "Anand Rao Circle", indiranagar: "Indiranagar", rajajinagar: "Rajajinagar" };
  const DIST = seeds.map((s) => {
    const members = areas.filter((a) => clusterOf(a) === s);
    const demand = members.reduce((t, a) => t + a.demand_mw, 0);
    const lat = members.reduce((t, a) => t + a.lat, 0) / members.length + 0.0025;
    const lng = members.reduce((t, a) => t + a.lng, 0) / members.length + 0.002;
    return {
      id: `DS_${s.id}`, name: `${NAME[s.id] ?? s.name} 66/11 kV`, short: NAME[s.id] ?? s.name, tier: "distribution", voltage: "66/11 kV",
      lat: round(lat, 5), lng: round(lng, 5), capacity_mw: Math.round((demand * rand(0.92, 1.3)) / 5) * 5, members: members.map((m) => m.id),
    };
  });

  const lines = [];
  const near = (p, list, n) => list.filter((x) => x !== p).map((x) => [x, haversine([p.lat, p.lng], [x.lat, x.lng])]).sort((a, b) => a[1] - b[1]).slice(0, n);
  // 220 kV ring: every 220/66 station fed from its two nearest 400/220 or 220 kV stations
  const four = TX.filter((t) => t.voltage.startsWith("400"));
  for (const t of TX.filter((x) => !x.voltage.startsWith("400"))) {
    const srcs = [near(t, four, 1)[0], near(t, TX.filter((x) => x !== t && !four.includes(x) && x.import_mw > 0).concat(four), 2).find(([x]) => x !== near(t, four, 1)[0][0])];
    srcs.filter(Boolean).forEach(([s, d], i) => lines.push({ id: `L220_${s.id}_${t.id}`, from: s.id, to: t.id, voltage_kv: 220, primary: i === 0, length_m: Math.round(d), capacity_mw: Math.round(t.capacity_mw * (i ? 0.55 : 0.85)) }));
  }
  // 66 kV lines: every distribution substation fed from its two nearest transmission stations
  for (const d of DIST) {
    near(d, TX, 2).forEach(([s, dist], i) => lines.push({ id: `L66_${s.id}_${d.id}`, from: s.id, to: d.id, voltage_kv: 66, primary: i === 0, length_m: Math.round(dist), capacity_mw: Math.round(d.capacity_mw * (i ? rand(0.45, 0.7) : rand(0.75, 1.05))) }));
  }
  // 11 kV feeders: main feeder from own substation + a smaller tie feeder from the next nearest
  const feeders = [];
  for (const a of areas) {
    const own = DIST.find((d) => d.members.includes(a.id));
    const tie = near(a, DIST.filter((d) => d !== own), 1)[0][0];
    [[own, 1], [tie, 0]].forEach(([d, main]) => {
      const dist = haversine([a.lat, a.lng], [d.lat, d.lng]);
      const healthy = rng() > 0.12;
      feeders.push({
        id: `F_${d.id}_${a.id}`, from: d.id, to: a.id, main: !!main, kind: dist < 4000 ? "underground" : "overhead", voltage_kv: 11, length_m: Math.round(dist),
        capacity_mw: round(a.demand_mw * (main ? rand(0.85, 1.25) : rand(0.15, 0.4)) * (healthy ? 1 : 0.55), 1), condition: healthy ? "ok" : "degraded",
      });
    });
  }
  void hour;
  return { substations: [...TX, ...DIST.map(({ members, ...d }) => ({ ...d, serves: members }))], lines, areas, feeders };
}

// ─── Main ─────────────────────────────────────────────────────
const t0 = Date.now();
const roads = await buildRoads();
const water = await buildWater();
const wards = buildWards();
const power = buildPower();

const write = (name, obj) => {
  const f = path.join(OUT, name);
  fs.writeFileSync(f, JSON.stringify(obj));
  return `${name} (${(fs.statSync(f).size / 1024).toFixed(0)} KB)`;
};
const files = [
  write("landmarks.json", LANDMARKS),
  write("roads.json", roads),
  write("water.json", water),
  write("wards.json", wards),
  write("power.json", power),
];
const manifest = {
  generated_at: new Date().toISOString(),
  city: "Bengaluru",
  bbox: [12.84, 77.48, 13.11, 77.77],
  counts: {
    landmarks: LANDMARKS.length,
    road_segments: roads.segments.length,
    road_km: Math.round(roads.segments.reduce((s, r) => s + r.length_m, 0) / 1000),
    corridors: roads.corridors.length,
    water_nodes: water.nodes.length,
    water_pipes: water.pipes.length,
    water_sensor_rows: 3000,
    wards: wards.wards.length,
    ward_hourly_rows: wards.rows,
    substations: power.substations.length,
    power_lines: power.lines.length,
    feeders: power.feeders.length,
  },
  sources: {
    road_geometry: "OpenStreetMap via OSRM (router.project-osrm.org) — real",
    road_condition_traffic: "Modelled from area stress index (replace with pothole / traffic feeds)",
    water_network: "source-projects/epoch network.json + water_data.json",
    ward_history: "source-projects/epoch scripts/data/synthetic_consumption.csv",
    power_grid: "Modelled 3-tier grid: 400/220 kV → 66/11 kV → 11 kV feeders (KPTCL/BESCOM locality names; positions approximate)",
    weather: "Open-Meteo live API at runtime",
  },
};
files.push(write("manifest.json", manifest));
console.log(`\n✓ Dataset written to data/processed in ${((Date.now() - t0) / 1000).toFixed(1)}s (${networkCalls} network calls)`);
files.forEach((f) => console.log("  •", f));
console.log(manifest.counts);
