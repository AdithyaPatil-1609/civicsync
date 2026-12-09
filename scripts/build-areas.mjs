#!/usr/bin/env node
/**
 * Area boundaries for click-to-highlight.
 *   • Neighbourhoods (Indiranagar, Koramangala…) — OpenStreetMap boundaries via Nominatim
 *     (one request per second, cached in data/cache/nominatim, so re-runs are offline).
 *   • BBMP wards (243, 2022 delimitation) — DataMeet / KSRSAC open data, CC BY-SA 2.5 IN.
 * Output: data/processed/areas.json
 *
 * Usage: npm run areas
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, "data", "cache", "nominatim");
const RAW = path.join(ROOT, "data", "raw", "bbmp_wards.geojson");
const OUT = path.join(ROOT, "data", "processed", "areas.json");
const WARDS_URL = "https://raw.githubusercontent.com/datameet/Municipal_Spatial_Data/master/Bangalore/BBMP.geojson";
fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(path.dirname(RAW), { recursive: true });

const NEIGHBOURHOODS = [
  "Indiranagar", "Koramangala", "HSR Layout", "BTM Layout", "Jayanagar", "JP Nagar", "Whitefield", "Marathahalli",
  "Bellandur", "Malleshwaram", "Rajajinagar", "Basavanagudi", "Banashankari", "Hebbal", "Yelahanka", "Electronic City",
  "Domlur", "Halasuru", "Shivajinagar", "Frazer Town", "Sadashivanagar", "RT Nagar", "Banaswadi", "Kalyan Nagar",
  "Hennur", "Krishnarajapuram", "Mahadevapura", "Varthur", "Bommanahalli", "Vijayanagar", "Nagarbhavi",
  "Rajarajeshwari Nagar", "Kengeri", "Yeshwanthpur", "Peenya", "Jalahalli", "Gandhinagar", "Richmond Town", "Cox Town",
  "Seshadripuram", "Wilson Garden", "CV Raman Nagar", "Kadugodi", "Hoodi", "Kumaraswamy Layout", "Uttarahalli", "Begur",
  "Hulimavu", "Ejipura", "Vasanth Nagar", "Sanjaynagar", "Vidyaranyapura", "Thanisandra", "Horamavu",
  "Ramamurthy Nagar", "Kaggadasapura", "Jeevan Bima Nagar", "HAL 2nd Stage", "Sarjapur", "Madiwala", "Ulsoor",
  "Basaveshwaranagar", "Mathikere", "Sahakara Nagar", "Jakkur", "Brookefield", "Bannerghatta", "Arekere", "Chandra Layout",
];
const VIEWBOX = "77.40,13.20,77.85,12.75"; // left,top,right,bottom

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (v) => Math.round(v * 1e5) / 1e5;

function simplify(points, tol) {
  if (points.length < 4) return points;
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
  return points.filter((_, i) => keep[i]);
}
// GeoJSON [lng,lat] outer rings → [[lat,lng]…] rings, simplified
function outerRings(geom, tol) {
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
  return polys.map((p) => simplify(p[0].map(([lng, lat]) => [round(lat), round(lng)]), tol)).filter((r) => r.length >= 4);
}
function ringArea(r) { // km², shoelace on equirectangular projection
  const k = Math.cos((r[0][0] * Math.PI) / 180) * 111.32, m = 110.57;
  let s = 0;
  for (let i = 0; i < r.length; i++) { const [a, b] = [r[i], r[(i + 1) % r.length]]; s += a[1] * k * b[0] * m - b[1] * k * a[0] * m; }
  return Math.abs(s / 2);
}
function centroid(rings) {
  const big = rings.reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
  const n = big.length;
  return [round(big.reduce((s, p) => s + p[0], 0) / n), round(big.reduce((s, p) => s + p[1], 0) / n)];
}
function bbox(rings) {
  const pts = rings.flat();
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))].map(round);
}

async function nominatim(name) {
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const file = path.join(CACHE, `${key}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(name + ", Bengaluru")}&format=jsonv2&polygon_geojson=1&limit=5&viewbox=${VIEWBOX}&bounded=1`;
  const res = await fetch(url, { headers: { "User-Agent": "CivicSync-dataset-builder/0.1 (one-off boundary import, cached)" } });
  const data = res.ok ? await res.json() : [];
  fs.writeFileSync(file, JSON.stringify(data));
  await sleep(1100); // Nominatim usage policy: max 1 request / second
  return data;
}

// ── Neighbourhoods ──
const neighbourhoods = [];
for (const name of NEIGHBOURHOODS) {
  const results = await nominatim(name);
  const hit = results.find((r) => r.geojson && /Polygon/.test(r.geojson.type) && ["boundary", "place"].includes(r.category));
  if (!hit) { console.log(`  · no boundary for ${name}`); continue; }
  if (neighbourhoods.some((n) => n.osm === `${hit.osm_type}/${hit.osm_id}`)) continue;
  const rings = outerRings(hit.geojson, 0.00008);
  const area = rings.reduce((s, r) => s + ringArea(r), 0);
  if (area > 60 || area < 0.15) { console.log(`  · skipped ${name} (${area.toFixed(1)} km²)`); continue; }
  neighbourhoods.push({ id: `n_${neighbourhoods.length}`, name: hit.name || name, kind: "neighbourhood", source: "OpenStreetMap", osm: `${hit.osm_type}/${hit.osm_id}`, area_km2: +area.toFixed(2), centroid: centroid(rings), bbox: bbox(rings), rings });
}

// ── BBMP wards ──
if (!fs.existsSync(RAW)) {
  const res = await fetch(WARDS_URL);
  fs.writeFileSync(RAW, await res.text());
}
const wardGeo = JSON.parse(fs.readFileSync(RAW, "utf8"));
const wards = wardGeo.features.map((f) => {
  const rings = outerRings(f.geometry, 0.00006);
  return {
    id: `w_${f.properties.KGISWardNo}`, name: f.properties.KGISWardName.replace(/\s+/g, " ").trim(), no: Number(f.properties.KGISWardNo), kind: "ward",
    source: "BBMP 2022 delimitation (DataMeet / KSRSAC)", area_km2: +rings.reduce((s, r) => s + ringArea(r), 0).toFixed(2), centroid: centroid(rings), bbox: bbox(rings), rings,
  };
}).sort((a, b) => a.no - b.no);

fs.writeFileSync(OUT, JSON.stringify({ neighbourhoods, wards }));
console.log(`✓ ${neighbourhoods.length} neighbourhoods, ${wards.length} wards → data/processed/areas.json (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
