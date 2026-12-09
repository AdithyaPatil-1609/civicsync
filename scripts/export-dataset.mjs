#!/usr/bin/env node
/**
 * Packs the whole CivicSync dataset into one shareable folder + zip:
 *   json/     the exact files the app uses (data/processed)
 *   csv/      the same data flattened into spreadsheet-friendly tables
 *   geojson/  map layers that open directly in QGIS, geojson.io or kepler.gl
 *   raw/      the original source files it was built from
 * Output: dataset-export/ and civicsync-dataset.zip
 *
 * Usage: npm run export
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const P = path.join(ROOT, "data", "processed");
const OUT = path.join(ROOT, "dataset-export");
const ZIP = path.join(ROOT, "civicsync-dataset.zip");
const EPOCH = path.join(ROOT, "source-projects", "epoch", "epoch-water-management-system-main");

const read = (f) => JSON.parse(fs.readFileSync(path.join(P, f), "utf8"));
fs.rmSync(OUT, { recursive: true, force: true });
for (const d of ["json", "csv", "geojson", "raw"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });

// ── CSV helpers ──
const cell = (v) => {
  if (v == null) return "";
  if (typeof v === "object") v = JSON.stringify(v);
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function csv(name, rows, cols = Object.keys(rows[0] ?? {})) {
  fs.writeFileSync(path.join(OUT, "csv", name), [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n");
  return { file: `csv/${name}`, rows: rows.length };
}
const line = (geometry) => ({ type: "LineString", coordinates: geometry.map(([lat, lng]) => [lng, lat]) });
const point = (lat, lng) => ({ type: "Point", coordinates: [lng, lat] });
function geojson(name, features) {
  fs.writeFileSync(path.join(OUT, "geojson", name), JSON.stringify({ type: "FeatureCollection", features }));
  return { file: `geojson/${name}`, rows: features.length };
}
const feature = (geometry, properties) => ({ type: "Feature", geometry, properties });
const omit = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

// ── 1. JSON as used by the app ──
for (const f of fs.readdirSync(P)) fs.copyFileSync(path.join(P, f), path.join(OUT, "json", f));

const landmarks = read("landmarks.json");
const roads = read("roads.json");
const water = read("water.json");
const wards = read("wards.json");
const power = read("power.json");
const areas = read("areas.json");
const lmName = Object.fromEntries(landmarks.map((l) => [l.id, l.name]));
const made = [];

// ── 2. CSV tables ──
made.push(csv("landmarks.csv", landmarks, ["id", "name", "lat", "lng", "floodProne", "roadStress"]));
made.push(csv("road_segments.csv", roads.segments.map((s) => {
  const [a, b] = [s.geometry[0], s.geometry.at(-1)];
  return { ...omit(s, "geometry"), start_lat: a[0], start_lng: a[1], end_lat: b[0], end_lng: b[1], points: s.geometry.length };
})));
made.push(csv("road_corridors.csv", roads.corridors.map((c) => ({ ...omit(c, "segments"), from_name: lmName[c.from], to_name: lmName[c.to], segment_count: c.segments.length, segment_ids: c.segments.join(" ") }))));
made.push(csv("water_nodes.csv", water.nodes.map((n) => ({
  ...omit(n, "anomaly_counts", "recent_anomalies", "series"),
  ...Object.fromEntries(Object.entries(n.anomaly_counts ?? {}).map(([k, v]) => [`anomalies_${k}`, v])),
})), ["id", "node", "name", "landmark", "lat", "lng", "kind", "avg_consumption_kl", "pressure_bar", ...new Set(water.nodes.flatMap((n) => Object.keys(n.anomaly_counts ?? {}).map((k) => `anomalies_${k}`)))]));
made.push(csv("water_node_series.csv", water.nodes.flatMap((n) => (n.series ?? []).map((v, i) => ({ node_id: n.id, name: n.name, step: i, consumption_kl: v })))));
made.push(csv("water_pipes.csv", water.pipes.map((p) => omit(p, "geometry"))));
made.push(csv("wards.csv", wards.wards.map((w) => ({
  ...omit(w, "anomaly_hours", "incidents", "active", "daily_kl"),
  landmark_name: lmName[w.landmark], incident_count: w.incidents.length,
  ...Object.fromEntries(Object.entries(w.anomaly_hours).map(([k, v]) => [`anomaly_hours_${k}`, v])),
})), ["id", "area", "landmark", "landmark_name", "lat", "lng", "avg_kl_per_hour", "incident_count", ...new Set(wards.wards.flatMap((w) => Object.keys(w.anomaly_hours).map((k) => `anomaly_hours_${k}`)))]));
made.push(csv("ward_incidents.csv", wards.wards.flatMap((w) => w.incidents.map((i) => ({ ward_id: w.id, area: w.area, lat: w.lat, lng: w.lng, ...i })))));
made.push(csv("ward_daily_consumption.csv", wards.wards.flatMap((w) => w.daily_kl.map((kl, d) => ({ ward_id: w.id, area: w.area, day: d + 1, consumption_kl: kl })))));
made.push(csv("power_substations.csv", power.substations.map((s) => ({ ...s, serves: (s.serves ?? []).join(" ") })), ["id", "name", "short", "tier", "voltage", "lat", "lng", "capacity_mw", "import_mw", "serves"]));
made.push(csv("power_lines.csv", power.lines));
made.push(csv("power_feeders.csv", power.feeders));
made.push(csv("power_areas.csv", power.areas));
made.push(csv("area_boundaries_index.csv", [...areas.neighbourhoods, ...areas.wards].map((a) => ({
  id: a.id, name: a.name, kind: a.kind, ward_no: a.no ?? "", osm: a.osm ?? "", area_km2: a.area_km2,
  centroid_lat: a.centroid[0], centroid_lng: a.centroid[1], south: a.bbox[0], west: a.bbox[1], north: a.bbox[2], east: a.bbox[3], source: a.source,
}))));

// ── 3. GeoJSON layers ──
made.push(geojson("road_segments.geojson", roads.segments.map((s) => feature(line(s.geometry), omit(s, "geometry")))));
made.push(geojson("water_pipes.geojson", water.pipes.map((p) => feature(line(p.geometry), omit(p, "geometry")))));
made.push(geojson("water_nodes.geojson", water.nodes.map((n) => feature(point(n.lat, n.lng), omit(n, "series", "recent_anomalies")))));
made.push(geojson("landmarks.geojson", landmarks.map((l) => feature(point(l.lat, l.lng), omit(l, "lat", "lng")))));
made.push(geojson("power_substations.geojson", power.substations.map((s) => feature(point(s.lat, s.lng), omit(s, "lat", "lng")))));
const at = Object.fromEntries([...power.substations, ...power.areas].map((x) => [x.id, [x.lat, x.lng]]));
made.push(geojson("power_lines_and_feeders.geojson", [
  ...power.lines.map((l) => feature(line([at[l.from], at[l.to]]), { ...l, type: `${l.voltage_kv} kV line` })),
  ...power.feeders.map((f) => feature(line([at[f.from], at[f.to]]), { ...f, type: "11 kV feeder" })),
]));
made.push(geojson("power_areas.geojson", power.areas.map((a) => feature(point(a.lat, a.lng), omit(a, "lat", "lng")))));
const poly = (rings) => (rings.length === 1
  ? { type: "Polygon", coordinates: [rings[0].map(([la, ln]) => [ln, la])] }
  : { type: "MultiPolygon", coordinates: rings.map((r) => [r.map(([la, ln]) => [ln, la])]) });
made.push(geojson("neighbourhoods.geojson", areas.neighbourhoods.map((a) => feature(poly(a.rings), omit(a, "rings", "bbox", "centroid")))));
made.push(geojson("bbmp_wards.geojson", areas.wards.map((a) => feature(poly(a.rings), omit(a, "rings", "bbox", "centroid")))));

// ── 4. Raw source files ──
const raws = [
  [path.join(EPOCH, "scripts", "data", "synthetic_consumption.csv"), "ward_hourly_consumption_108k.csv"],
  [path.join(EPOCH, "water_data.json"), "water_sensor_readings.json"],
  [path.join(EPOCH, "network.json"), "water_network.json"],
  [path.join(ROOT, "data", "raw", "bbmp_wards.geojson"), "bbmp_wards_full_detail.geojson"],
];
for (const [src, dst] of raws) if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, "raw", dst));

// ── README ──
const m = read("manifest.json");
fs.writeFileSync(path.join(OUT, "README.md"), `# CivicSync dataset — Bengaluru

Exported ${new Date().toISOString().slice(0, 10)}. Everything shown on the CivicSync live map comes from these files.

| | |
|---|---|
| Road segments | ${m.counts.road_segments} (${m.counts.road_km} km) |
| Graph nodes (landmarks) / corridors | ${m.counts.landmarks} / ${m.counts.corridors} |
| Water nodes / mains | ${m.counts.water_nodes} / ${m.counts.water_pipes} |
| Water readings | ${(m.counts.ward_hourly_rows + m.counts.water_sensor_rows).toLocaleString("en-IN")} |
| Wards (consumption) | ${m.counts.wards} |
| Power substations / lines / feeders | ${m.counts.substations} / ${m.counts.power_lines} / ${m.counts.feeders} |
| Area boundaries | ${areas.neighbourhoods.length} neighbourhoods + ${areas.wards.length} BBMP wards |

## Folders

- **json/** — the exact files the app reads (\`data/processed/\`). Nested, with full geometry.
- **csv/** — the same data as flat tables for Excel, Google Sheets or pandas. Lines are reduced to start/end points; use geojson/ for full shapes.
- **geojson/** — map layers. Drag any file onto https://geojson.io or open it in QGIS / kepler.gl.
- **raw/** — the original source files:
  - \`ward_hourly_consumption_108k.csv\` — 108,000 hourly readings (150 wards × 720 h, April 2026) with labelled anomalies (\`anomaly_type\`, \`is_planted_anomaly\`).
  - \`water_sensor_readings.json\` — 3,000 sensor readings from the water project.
  - \`water_network.json\` — the water network topology (nodes and pipes).
  - \`bbmp_wards_full_detail.geojson\` — the 243 BBMP ward boundaries at full detail.

## CSV files

${made.filter((x) => x.file.startsWith("csv/")).map((x) => `- \`${x.file}\` — ${x.rows.toLocaleString("en-IN")} rows`).join("\n")}

## GeoJSON files

${made.filter((x) => x.file.startsWith("geojson/")).map((x) => `- \`${x.file}\` — ${x.rows.toLocaleString("en-IN")} features`).join("\n")}

## What is real and what is modelled

| Data | Source | Real or modelled |
|---|---|---|
| Road geometry and street names | OpenStreetMap, via the OSRM router | Real |
| Road condition, potholes, traffic | Scored from each area's road-stress value | Modelled |
| Flood-prone junctions | Known Bengaluru water-logging hotspots | Real list, scores estimated |
| Water network, sensor and ward consumption data | epoch water-management project | Synthetic (from the project) |
| Power station names (400/220 kV, 220/66 kV) | KPTCL station names | Names real; positions and capacities approximate |
| 66/11 kV substations, lines, feeders, demand | Generated across the city | Modelled |
| Neighbourhood boundaries | OpenStreetMap (Nominatim) | Real |
| Ward boundaries | BBMP 2022 delimitation via DataMeet / KSRSAC | Real |

Field-by-field descriptions: see \`data/README.md\` in the project.

## Licences

- OpenStreetMap data (roads, neighbourhoods): © OpenStreetMap contributors, ODbL 1.0 — credit "© OpenStreetMap contributors" if you share it.
- BBMP ward boundaries: DataMeet / KSRSAC, CC BY-SA 2.5 India.
- Everything else was generated for this project.
`);

// ── zip ──
fs.rmSync(ZIP, { force: true });
execFileSync("zip", ["-rq", ZIP, "."], { cwd: OUT });
console.log(made.map((x) => `  ${x.file.padEnd(42)} ${x.rows}`).join("\n"));
console.log(`✓ dataset-export/ and civicsync-dataset.zip (${(fs.statSync(ZIP).size / 1024 / 1024).toFixed(1)} MB)`);
