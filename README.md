# CivicSync — Bengaluru city twin

CivicSync combines the **epoch water-management system** and the **urban-digital-twins** projects into a single live map of Bengaluru:

- **Fastest safe route, A to B.** Real streets come from OSRM. Routes are re-scored for traffic, bad roads, flooding and pipe bursts, and a Dijkstra pass over the city graph (from the twins project) proposes hazard-avoiding detours.
- **Low-current areas.** A 3-tier max-flow model (Edmonds–Karp, from the twins project) pushes power from 400/220 kV KPTCL receiving stations over 220 kV and 66 kV lines into 66/11 kV BESCOM substations, then through 11 kV feeders to each area. Areas that receive too little are ringed amber or red, with their delivered MW and current in amps.
- **Click any area.** Clicking the map outlines that neighbourhood with a red dashed boundary (OpenStreetMap), or the BBMP ward when OSM has no outline. A card then sums up its roads, water, power and flood risk.
- **Map styles.** You can switch between Map, Satellite and Light styles, and zoom out to the whole world. The app uses Google Maps tiles when `GOOGLE_MAPS_API_KEY` is set, and Esri tiles otherwise.
- **Pipe bursts and leaks.** Water mains come from the epoch network. Bursts pulse red and raise an instant alert. Ward-level incidents come from the 108k-row consumption history.
- **Today's weather impact.** Live Open-Meteo forecast, plus "what-if" scenarios (light rain, heavy rain, cloudburst, heatwave). The model floods junctions, closes roads, derates the grid and raises water advisories.
- **Bad roads.** Every segment is coloured by condition, from good to broken, and shows its pothole count.
- **Live pulse.** A real-time alert feed. Click an alert to fly to it, dispatch a crew or mark it fixed.
- **About the data** (`/atlas`). Explains where every number on the map comes from, with charts, a schema, and where to get bigger real datasets.
- **Login.** Sign in, create an account, or "Enter as demo operator".

## Run it

```bash
npm install
cp .env.example .env.local     # then set AUTH_SECRET
npm run dev                    # http://localhost:3000 (or set PORT)
```

### Google Maps (optional)

1. In Google Cloud Console, enable the **Map Tiles API** for a project with billing on.
2. Create an API key and restrict it to the Map Tiles API.
3. Put it in `.env.local` as `GOOGLE_MAPS_API_KEY=...`, then restart the dev server.

The server creates a tile session through `/api/maptiles`, and the Map and Satellite styles switch to Google tiles. Without a key, the app uses Esri World Street Map and World Imagery. The app never uses Google's unofficial tile URLs, because they break Google's terms of service.

To rebuild the dataset:

```bash
npm run data     # roads, water, wards, power → data/processed/
npm run areas    # neighbourhood + ward boundaries → data/processed/areas.json
```

## Layout

```
app/
  login/          sign-in / sign-up page
  page.jsx        live map (protected)
  atlas/          data atlas page (protected)
  api/auth/*      login, signup, demo, logout
  api/route       hazard-aware routing (OSRM + Dijkstra + scoring)
  api/weather     Open-Meteo proxy (10-min cache)
  api/areas       area boundaries
  api/maptiles    Google Map Tiles session (when a key is set)
components/       Dashboard, CityMap (Leaflet), RouteBar, PulseFeed, WeatherRibbon
lib/
  graph.js        Dijkstra + Edmonds–Karp (ported from the twins project)
  power.js        grid supply model → low-current areas
  impact.js       weather → roads / power / water impacts
  areas.js        point-in-polygon lookup + per-area summary
  session.js      signed cookie sessions
  users.js        local user store (data/users.json, scrypt hashes)
proxy.js          route protection (Next 16 "proxy", formerly middleware)
scripts/build-dataset.mjs   builds data/processed/*
scripts/build-areas.mjs     builds data/processed/areas.json
source-projects/  the two original projects, untouched
```

## Notes

- Map tiles: Google Map Tiles API if a key is set, otherwise Esri. Routing uses the public OSRM demo server; self-host OSRM for production traffic.
- Users are stored in a local JSON file. Swap `lib/users.js` for MongoDB (both source projects already had a MongoDB client) before deploying.
- Road condition, traffic and power load are modelled values. See `data/README.md` for how to replace them with real feeds.
