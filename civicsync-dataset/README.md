# CivicSync dataset — Bengaluru

Exported 2026-12-09. Everything shown on the CivicSync live map comes from these files.

| | |
|---|---|
| Road segments | 708 (458 km) |
| Graph nodes (landmarks) / corridors | 42 / 80 |
| Water nodes / mains | 25 / 24 |
| Water readings | 1,11,000 |
| Wards (consumption) | 150 |
| Power substations / lines / feeders | 26 / 48 / 84 |
| Area boundaries | 37 neighbourhoods + 243 BBMP wards |

## Folders

- **json/** — the exact files the app reads (`data/processed/`). Nested, with full geometry.
- **csv/** — the same data as flat tables for Excel, Google Sheets or pandas. Lines are reduced to start/end points; use geojson/ for full shapes.
- **geojson/** — map layers. Drag any file onto https://geojson.io or open it in QGIS / kepler.gl.
- **raw/** — the original source files:
  - `ward_hourly_consumption_108k.csv` — 108,000 hourly readings (150 wards × 720 h, April 2026) with labelled anomalies (`anomaly_type`, `is_planted_anomaly`).
  - `water_sensor_readings.json` — 3,000 sensor readings from the water project.
  - `water_network.json` — the water network topology (nodes and pipes).
  - `bbmp_wards_full_detail.geojson` — the 243 BBMP ward boundaries at full detail.

## CSV files

- `csv/landmarks.csv` — 42 rows
- `csv/road_segments.csv` — 708 rows
- `csv/road_corridors.csv` — 80 rows
- `csv/water_nodes.csv` — 25 rows
- `csv/water_node_series.csv` — 700 rows
- `csv/water_pipes.csv` — 24 rows
- `csv/wards.csv` — 150 rows
- `csv/ward_incidents.csv` — 54 rows
- `csv/ward_daily_consumption.csv` — 4,500 rows
- `csv/power_substations.csv` — 26 rows
- `csv/power_lines.csv` — 48 rows
- `csv/power_feeders.csv` — 84 rows
- `csv/power_areas.csv` — 42 rows
- `csv/area_boundaries_index.csv` — 280 rows

## GeoJSON files

- `geojson/road_segments.geojson` — 708 features
- `geojson/water_pipes.geojson` — 24 features
- `geojson/water_nodes.geojson` — 25 features
- `geojson/landmarks.geojson` — 42 features
- `geojson/power_substations.geojson` — 26 features
- `geojson/power_lines_and_feeders.geojson` — 132 features
- `geojson/power_areas.geojson` — 42 features
- `geojson/neighbourhoods.geojson` — 37 features
- `geojson/bbmp_wards.geojson` — 243 features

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

Field-by-field descriptions: see `data/README.md` in the project.

## Licences

- OpenStreetMap data (roads, neighbourhoods): © OpenStreetMap contributors, ODbL 1.0 — credit "© OpenStreetMap contributors" if you share it.
- BBMP ward boundaries: DataMeet / KSRSAC, CC BY-SA 2.5 India.
- Everything else was generated for this project.
