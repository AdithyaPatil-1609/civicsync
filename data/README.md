# CivicSync dataset

Everything the app shows comes from `data/processed/`, built by:

```bash
npm run data        # node scripts/build-dataset.mjs
npm run areas       # node scripts/build-areas.mjs → areas.json
```

OSRM responses are cached in `data/cache/osrm/`, so re-runs work offline and give identical output (the random parts use a fixed seed).

## What is real and what is modelled

| Layer | Source | Real or modelled |
|---|---|---|
| Road geometry and street names | OpenStreetMap, via the public OSRM router | **Real** |
| Road condition, potholes, traffic index | Scored from each area's `roadStress` in `landmarks` | Modelled |
| Flood-prone junctions | Known Bengaluru water-logging hotspots (Silk Board, Bellandur, KR Puram, Hebbal…) | Real list, scores estimated |
| Water network topology | `source-projects/epoch/network.json` | From the water project |
| Water sensor history (3,000 rows) | `source-projects/epoch/water_data.json` | From the water project (synthetic) |
| Ward consumption history (108,000 hourly rows) | `source-projects/epoch/scripts/data/synthetic_consumption.csv` | From the water project (synthetic, labelled anomalies) |
| Power receiving stations (400/220 kV, 220/66 kV) | Real KPTCL station names (Somanahalli, Hoody, Peenya, Hebbal…); approximate positions | Names real, capacities modelled |
| 66/11 kV substations, lines, feeders, demand | Placed across the city by farthest-point sampling | Modelled |
| Neighbourhood boundaries | OpenStreetMap via Nominatim (cached in `data/cache/nominatim/`), © OpenStreetMap contributors, ODbL | **Real** |
| Ward boundaries (243 wards, 2022) | BBMP delimitation via DataMeet / KSRSAC, CC BY-SA 2.5 IN | **Real** |
| Weather | Open-Meteo, live at runtime (`/api/weather`) | **Real** |

## Files

### `landmarks.json` — the city graph's nodes
`id, name, lat, lng, floodProne (0–1), roadStress (0–1)`

### `roads.json`
- `segments[]`: `id, name, corridor, length_m, freeflow_s, condition (0–100), band (good|fair|poor|critical), potholes, flood_risk (0–1), traffic_index (0–1, at peak), geometry [[lat,lng]…]`
- `corridors[]`: `id, from, to, distance_m, duration_s, segments[]`. These are the edges Dijkstra runs on.

### `water.json`
- `nodes[]`: `id, node, name, landmark, lat, lng, kind (inlet|junction|terminal), avg_consumption_kl, pressure_bar, anomaly_counts, recent_anomalies, series[]`
- `pipes[]`: `id, from, to, capacity_mld, diameter_mm, material, age_years, length_m, leak_events_30d, health (0–100), status (ok|at_risk|burst), geometry`

### `wards.json`
- `wards[]`: `id, landmark, area, lat, lng, avg_kl_per_hour, anomaly_hours{type: hours}, incidents[{type,start,end,hours}], active[], daily_kl[]`
- `range`: first and last timestamp; `rows`: number of hourly readings

### `power.json`
The grid has three tiers, like Bengaluru's real one:

`grid import → 400/220 kV and 220/66 kV receiving stations → 220 kV and 66 kV lines → 66/11 kV substations → 11 kV feeders → areas`

- `substations[]`: `id, name, short, tier (transmission|distribution), voltage, lat, lng, capacity_mw, import_mw (receiving stations only), serves[]`
- `lines[]`: `id, from, to, voltage_kv (220|66), length_m, capacity_mw, primary` (non-primary lines are ties, used only when the main path is short)
- `feeders[]`: `id, from (substation), to (area), kind (overhead|underground), length_m, capacity_mw, voltage_kv, condition, main`
- `areas[]`: `id, name, lat, lng, demand_mw` (evening-peak baseline)

### `areas.json`
- `neighbourhoods[]`: `id, name, kind, source, osm, area_km2, centroid, bbox [s,w,n,e], rings [[[lat,lng]…]…]`
- `wards[]`: `id, name, no, kind, source, area_km2, centroid, bbox, rings`

Clicking the map picks the smallest neighbourhood containing the point. If there is none (OSM has no outline for Koramangala, Jayanagar or BTM, for example), it uses the BBMP ward.

### `manifest.json`
Counts, bounding box and source notes.

## Plugging in a bigger, real dataset

Keep the same field names and the app needs no code changes.

- **Roads:** download the Karnataka extract from Geofabrik, load it with OSMnx, and write each edge as a `segments[]` entry. Replace `condition` and `potholes` with BBMP pothole complaints (OpenCity) or a detector trained on RDD2022.
- **Water:** BattLeDIM 2020 (L-Town) has real-style pressure and flow sensors with labelled leaks. Map its nodes to `water.nodes` and its leak list to pipe `status`.
- **Power:** Open Infrastructure Map has real substation positions. Use UCI household power data, or BESCOM feeder data from OpenCity, for `demand_mw`.
- **Weather history:** Open-Meteo's archive API has hourly rainfall back to 1940. Use it to calibrate the flood thresholds in `lib/impact.js`.
