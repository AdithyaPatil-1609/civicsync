import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { loadCity } from "@/lib/cityData";
import { computeGrid } from "@/lib/power";
import { readSession, SESSION_COOKIE } from "@/lib/session";
import { COLORS } from "@/lib/colors";
import Logo from "@/components/Logo";
import "./atlas.css";

export const metadata = { title: "About the data · CivicSync" };
export const dynamic = "force-dynamic";

const SOURCES = [
  {
    layer: "Roads & routing", c: COLORS.route, items: [
      ["OpenStreetMap — Geofabrik extracts", "https://download.geofabrik.de/asia/india.html", "Every street in India as a downloadable .osm.pbf file (southern-zone file covers Karnataka). Load with OSMnx or osmium."],
      ["OSMnx (Python)", "https://github.com/gboeing/osmnx", "One line turns the Bengaluru road network into a routable graph with lengths and speed limits."],
      ["OSRM routing engine", "https://project-osrm.org/", "What this app uses for real street routes. Self-host it with the OSM extract for unlimited queries."],
      ["RDD2022 road damage dataset", "https://github.com/sekilab/RoadDamageDetector", "~47k road images with labelled potholes and cracks, including India. Train a detector to score road condition."],
      ["Kaggle: “pothole detection”, “Bangalore traffic”", "https://www.kaggle.com/search?q=bangalore+traffic", "Search these terms for community traffic-volume and pothole image sets."],
    ],
  },
  {
    layer: "Water network & leaks", c: COLORS.water, items: [
      ["BattLeDIM 2020 (L-Town)", "https://zenodo.org/search?q=BattLeDIM", "A full year of real-style pressure and flow sensor data, with every leak's start time labelled. The best open benchmark for leak detection."],
      ["LeakDB", "https://github.com/KIOS-Research/LeakDB", "1,000 simulated leak scenarios on standard EPANET networks."],
      ["EPANET example networks", "https://www.epa.gov/water-research/epanet", "Pipe-network models (Net1–3) for hydraulic simulation."],
      ["Kaggle: “water quality”, “water consumption”", "https://www.kaggle.com/search?q=water+consumption", "Quality-parameter and household metering datasets."],
    ],
  },
  {
    layer: "Power & electricity", c: COLORS.power, items: [
      ["Open Infrastructure Map", "https://openinframap.org/", "Real substations and transmission lines from OpenStreetMap, exportable via Overpass."],
      ["UCI: Individual household electric power consumption", "https://archive.ics.uci.edu/dataset/235", "2 million minute-level readings of voltage, current and power."],
      ["UCI / Kaggle: Electrical grid stability (simulated)", "https://archive.ics.uci.edu/dataset/471", "60k grid-stability samples for training an instability classifier."],
      ["Grid-India (POSOCO) reports", "https://grid-india.in/", "Daily state-level demand, supply and shortage reports for India."],
    ],
  },
  {
    layer: "Weather & flooding", c: COLORS.flood, items: [
      ["Open-Meteo", "https://open-meteo.com/", "What this app uses: free hourly forecasts plus 80 years of historical weather. No API key needed."],
      ["IMD data portal", "https://dsp.imdpune.gov.in/", "Official Indian Meteorological Department gridded rainfall."],
      ["Kaggle: Indian weather repository", "https://www.kaggle.com/search?q=indian+weather+repository", "Weather for Indian cities, updated daily."],
    ],
  },
  {
    layer: "City-wide (Bengaluru)", c: COLORS.ink ?? "#0f1729", items: [
      ["OpenCity — Bengaluru", "https://data.opencity.in/", "BBMP ward boundaries, flood-prone locations, pothole complaints, BWSSB and BESCOM datasets."],
      ["data.gov.in", "https://data.gov.in/", "Government of India open data: water, power and transport."],
      ["DataMeet", "https://github.com/datameet", "Community-maintained Indian ward and administrative boundaries (GeoJSON)."],
    ],
  },
];

function Bars({ rows, color, unit = "", max }) {
  const m = max ?? Math.max(...rows.map((r) => r[1]));
  return (
    <div className="bars">
      {rows.map(([label, v, c]) => (
        <div key={label} className="bar">
          <span className="lab">{label}</span>
          <span className="track"><i style={{ width: `${(v / m) * 100}%`, background: c ?? color }} /></span>
          <span className="val">{typeof v === "number" ? v.toLocaleString("en-IN") : v}{unit}</span>
        </div>
      ))}
    </div>
  );
}

function Spark({ values, color }) {
  const max = Math.max(...values), min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / (max - min || 1)) * 24}`).join(" ");
  return <svg viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}

export default async function Atlas() {
  const session = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect("/login");
  const { manifest, roads, water, wards, power } = loadCity();
  const areasFile = path.join(process.cwd(), "data", "processed", "areas.json");
  const areas = fs.existsSync(areasFile) ? JSON.parse(fs.readFileSync(areasFile, "utf8")) : { neighbourhoods: [], wards: [] };
  const c = manifest.counts;

  const bandKm = ["good", "fair", "poor", "critical"].map((b) => [b, Math.round(roads.segments.filter((s) => s.band === b).reduce((a, s) => a + s.length_m, 0) / 1000), COLORS[b]]);
  const byName = {};
  for (const s of roads.segments) {
    if (s.name === "Local road") continue;
    const r = (byName[s.name] ??= { pot: 0, m: 0 });
    r.pot += s.potholes; r.m += s.length_m;
  }
  const worst = Object.entries(byName).filter(([, r]) => r.m > 1500).map(([n, r]) => [n, +(r.pot / (r.m / 1000)).toFixed(1)]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const anomalies = {};
  for (const w of wards.wards) for (const [k, v] of Object.entries(w.anomaly_hours)) anomalies[k] = (anomalies[k] ?? 0) + v;
  const anomalyRows = Object.entries(anomalies).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k.replace("_", " "), v, k === "pipe_rupture" ? COLORS.alert : COLORS.water]);
  const grid = computeGrid(power, { hour: 19 });
  const subRows = grid.substations.sort((a, b) => b.utilisation - a.utilisation).map((s) => [s.name, Math.round(s.utilisation * 100), s.utilisation > 0.92 ? COLORS.alert : s.tier === "transmission" ? "#a35200" : COLORS.power]);
  const txCount = power.substations.filter((s) => s.tier === "transmission").length;

  const FILES = [
    ["roads.json", "segments[]: id, name, geometry, length_m, freeflow_s, condition (0–100), band, potholes, traffic_index, flood_risk · corridors[]: from, to, segments", `${c.road_segments} segments · ${c.road_km} km`],
    ["water.json", "nodes[]: id, name, lat/lng, pressure_bar, anomaly_counts, series · pipes[]: from, to, diameter_mm, material, age_years, health, status, geometry", `${c.water_nodes} nodes · ${c.water_pipes} mains`],
    ["wards.json", "wards[]: id, area, lat/lng, avg_kl_per_hour, anomaly_hours, incidents[] (type, start, end, hours), daily_kl[]", `${c.wards} wards · ${c.ward_hourly_rows.toLocaleString("en-IN")} hourly rows`],
    ["power.json", "substations[]: tier (transmission | distribution), voltage, capacity_mw, import_mw · lines[]: from, to, voltage_kv, capacity_mw, primary · feeders[]: from, to (area), kind, capacity_mw, main · areas[]: demand_mw", `${txCount} receiving stations · ${c.substations - txCount} substations · ${c.power_lines ?? power.lines.length} lines · ${c.feeders} feeders`],
    ["areas.json", "neighbourhoods[] (OpenStreetMap) and wards[] (BBMP 2022): id, name, area_km2, centroid, bbox, rings [[lat,lng]…]. Used for click-to-highlight.", `${areas.neighbourhoods.length} neighbourhoods · ${areas.wards.length} wards`],
    ["landmarks.json", "id, name, lat, lng, floodProne (0–1), roadStress (0–1)", `${c.landmarks} graph nodes`],
  ];

  return (
    <main className="atlas">
      <header className="atlas-top">
        <a className="brand" href="/"><Logo /> CivicSync</a>
        <nav className="nav"><a href="/">Live map</a><a className="on" href="/atlas">About the data</a></nav>
        <form action="/api/auth/logout" method="post" style={{ marginLeft: "auto" }}><button className="out"><LogOut size={15} /> Sign out</button></form>
      </header>

      <section className="hero">
        <span className="eyebrow">About the data · Bengaluru</span>
        <h1>One city, four systems, <em>one dataset.</em></h1>
        <p>This page explains where every number on the live map comes from: what each file holds, what is real and what is modelled, and where to download bigger real datasets. Real street geometry from OpenStreetMap, sensor history from the water-management project, and the graph and power models from the urban-twins project, merged by <code>scripts/build-dataset.mjs</code>.</p>
        <div className="nums">
          <div><b>{c.road_km}</b><span>km of real streets</span></div>
          <div><b>{c.road_segments}</b><span>named road segments</span></div>
          <div><b>{(c.ward_hourly_rows + c.water_sensor_rows).toLocaleString("en-IN")}</b><span>water sensor readings</span></div>
          <div><b>{c.wards}</b><span>wards tracked</span></div>
          <div><b>{c.feeders}</b><span>power feeders</span></div>
        </div>
      </section>

      <section className="flow">
        <h2>How it fits together</h2>
        <svg viewBox="0 0 1000 250" role="img" aria-label="Data flow from sources to map layers">
          {[["OpenStreetMap · OSRM", 30, COLORS.route], ["Water project CSV + JSON", 90, COLORS.water], ["Twins graph + power model", 150, COLORS.power], ["Open-Meteo (live)", 210, COLORS.flood]].map(([t, y, col]) => (
            <g key={t}><circle cx="20" cy={y} r="7" fill={col} /><text x="38" y={y + 5}>{t}</text>
              <path d={`M230 ${y} C 330 ${y}, 330 125, 420 125`} stroke={col} strokeWidth="2.5" fill="none" opacity=".7" /></g>
          ))}
          <g><circle cx="500" cy="125" r="62" fill="#fff" stroke="#0f1729" strokeWidth="2" /><text x="500" y="120" textAnchor="middle" fontWeight="600">build-dataset</text><text x="500" y="140" textAnchor="middle" fill="#6b7385">clean · join · score</text></g>
          {[["Roads + condition", 30, COLORS.poor], ["Water mains + leaks", 90, COLORS.water], ["Feeders + current", 150, COLORS.power], ["Flood + impact", 210, COLORS.flood]].map(([t, y, col]) => (
            <g key={t}><path d={`M580 125 C 670 125, 670 ${y}, 770 ${y}`} stroke={col} strokeWidth="2.5" fill="none" opacity=".7" /><circle cx="780" cy={y} r="7" fill={col} /><text x="798" y={y + 5}>{t}</text></g>
          ))}
        </svg>
      </section>

      <section className="grid2">
        <div>
          <h2>Road surface, by length</h2>
          <p className="lede">Each segment has a 0–100 condition score. <b>{bandKm[2][1] + bandKm[3][1]} km</b> is poor or broken.</p>
          <div className="stack">{bandKm.map(([b, km, col]) => <i key={b} style={{ flex: km, background: col }} title={`${b}: ${km} km`} />)}</div>
          <div className="stack-legend">{bandKm.map(([b, km, col]) => <span key={b}><i style={{ background: col }} /><em>{b}</em> <b>{km} km</b></span>)}</div>
          <h3>Worst named roads, potholes per km</h3>
          <Bars rows={worst} color={COLORS.poor} />
        </div>
        <div>
          <h2>Water anomalies across {c.ward_hourly_rows.toLocaleString("en-IN")} hourly readings</h2>
          <p className="lede">Labelled anomaly hours from the water project&apos;s 30-day ward history ({wards.range.first.slice(0, 10)} → {wards.range.last.slice(0, 10)}).</p>
          <Bars rows={anomalyRows} color={COLORS.water} unit=" h" />
          <h3>Consumption at each network node, last 7 days</h3>
          <div className="smalls">
            {water.nodes.map((n) => (
              <div key={n.id} className="small"><Spark values={n.series} color={n.recent_anomalies.length ? COLORS.alert : COLORS.water} /><span>{n.name.replace(" Service Node", "")}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid2">
        <div>
          <h2>Substation load at the 7 pm peak</h2>
          <p className="lede">Max-flow from 400/220 kV receiving stations, over 220 kV and 66 kV lines, into 66/11 kV substations, then 11 kV feeders to areas. Bars show evening-peak transformer load. Serves <b>{Math.round(grid.served * 100)}%</b> of {Math.round(grid.demand)} MW demand.</p>
          <div className="keep-case"><Bars rows={subRows} color={COLORS.power} unit="%" max={100} /></div>
        </div>
        <div>
          <h2>Files</h2>
          <p className="lede">In <code>data/processed/</code>. Swap any file for a real feed with the same fields and the map just works.</p>
          <table className="files">
            <tbody>
              {FILES.map(([f, schema, n]) => (
                <tr key={f}><td><code>{f}</code><span>{n}</span></td><td>{schema}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sources">
        <h2>Where to get a bigger dataset</h2>
        <p className="lede">Real, downloadable sources for each layer. Kaggle is good for quick CSVs; for a city-scale twin, OpenStreetMap, BattLeDIM and OpenCity are the strongest.</p>
        <div className="src-cols">
          {SOURCES.map((g) => (
            <div key={g.layer} className="src" style={{ "--c": g.c }}>
              <h3>{g.layer}</h3>
              <ul>
                {g.items.map(([name, url, desc]) => (
                  <li key={name}><a href={url} target="_blank" rel="noreferrer">{name} ↗</a><p>{desc}</p></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <footer className="atlas-foot">Generated {new Date(manifest.generated_at).toLocaleString("en-IN")} · road condition, traffic and power load are modelled values. See data/README.md.</footer>
    </main>
  );
}
