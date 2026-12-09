"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Route, Droplets, Zap, CloudRain, LogOut, Siren, Activity, Map as MapIcon, Satellite, Layers, Shapes, Eye, EyeOff, Waypoints } from "lucide-react";
import "./dashboard.css";
import Logo from "./Logo";
import RouteBar from "./RouteBar";
import WeatherRibbon from "./WeatherRibbon";
import PulseFeed from "./PulseFeed";
import { computeImpacts, signalsFrom } from "@/lib/impact";
import { computeGrid } from "@/lib/power";
import { haversine, midpoint, fmtKm } from "@/lib/geo";
import { COLORS } from "@/lib/colors";
import { findArea, areaStats } from "@/lib/areas";
import AreaCard from "./AreaCard";

const CityMap = dynamic(() => import("./CityMap"), { ssr: false, loading: () => <div className="map" /> });

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const BASEMAPS = {
  streets: { id: "streets", label: "Map", Icon: MapIcon, url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, attribution: "Tiles &copy; Esri, HERE, Garmin &middot; &copy; OpenStreetMap", maxNativeZoom: 19 },
  satellite: { id: "satellite", label: "Satellite", Icon: Satellite, url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, labels: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, attribution: "Imagery &copy; Esri, Maxar, Earthstar", maxNativeZoom: 19 },
  light: { id: "light", label: "Light", Icon: Layers, url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, labels: `${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, attribution: "Tiles &copy; Esri, HERE, Garmin &middot; &copy; OpenStreetMap", maxNativeZoom: 16 },
};

const LEVEL_RANK = { critical: 0, warning: 1, info: 2 };
const WARD_TEXT = {
  pipe_rupture: ["critical", "Pipe rupture in"], leak: ["warning", "Leak detected in"], theft: ["info", "Suspected water theft in"],
  metering_error: ["info", "Meter fault in"], equipment_failure: ["warning", "Pump failure in"], event_spike: ["info", "Demand spike in"],
};
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pickWeighted = (items, w) => {
  const total = items.reduce((s, x) => s + w(x), 0);
  let r = Math.random() * total;
  for (const x of items) if ((r -= w(x)) <= 0) return x;
  return items[items.length - 1];
};

export default function Dashboard({ data, user }) {
  const { landmarks, roads, water, wards, power } = data;
  const [layers, setLayers] = useState({ roads: true, water: true, power: true, weather: true, areas: false });
  const [basemapId, setBasemapId] = useState("streets");
  const [google, setGoogle] = useState({});
  const [areas, setAreas] = useState(null);
  const [placeSel, setPlaceSel] = useState(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [clean, setClean] = useState(false); // "map only": hide every panel
  const [bare, setBare] = useState(false); // in map-only mode, also hide the data overlays
  const NO_LAYERS = useMemo(() => ({ roads: false, water: false, power: false, weather: false, areas: false }), []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === "h" || e.key === "H") setClean((c) => !c);
      else if (e.key === "Escape") setClean(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (window.innerHeight >= 960) setLegendOpen(true); }, []);
  const [weather, setWeather] = useState(null);
  const [scenario, setScenario] = useState("live");
  const [pipeStatus, setPipeStatus] = useState(() => Object.fromEntries(water.pipes.map((p) => [p.id, p.status])));
  const [tripped, setTripped] = useState(() => new Set());
  const [bands, setBands] = useState({});
  const [wardFixed, setWardFixed] = useState(() => new Set());
  const [dispatched, setDispatched] = useState(() => new Set());
  const [now, setNow] = useState(() => Date.now());
  const [toasts, setToasts] = useState([]);
  const [focus, setFocus] = useState(null);
  const [feedOpen, setFeedOpen] = useState(false);
  const [route, setRoute] = useState({ from: null, to: null, picking: null, result: null, active: 0, loading: false, error: null });
  const [seen, setSeen] = useState({});
  const booted = useRef(false);

  const hour = new Date(now).getHours();
  const lmById = useMemo(() => Object.fromEntries(landmarks.map((l) => [l.id, l])), [landmarks]);
  const nodeById = useMemo(() => Object.fromEntries(water.nodes.map((n) => [n.id, n])), [water]);
  const short = (n) => n.name.replace(" Service Node", "");

  // ── live weather ──
  useEffect(() => {
    const load = () => fetch("/api/weather").then((r) => r.json()).then(setWeather).catch(() => {});
    load();
    const t = setInterval(load, 10 * 60 * 1000);
    const c = setInterval(() => setNow(Date.now()), 30 * 1000);
    fetch("/api/areas").then((r) => r.json()).then(setAreas).catch(() => {});
    for (const type of ["roadmap", "satellite"]) {
      fetch(`/api/maptiles?type=${type}`).then((r) => r.json()).then((j) => j.provider === "google" && setGoogle((g) => ({ ...g, [type]: j }))).catch(() => {});
    }
    return () => { clearInterval(t); clearInterval(c); };
  }, []);

  const basemap = useMemo(() => {
    const b = BASEMAPS[basemapId];
    const g = basemapId === "streets" ? google.roadmap : basemapId === "satellite" ? google.satellite : null;
    return g ? { ...b, url: g.url, labels: null, attribution: g.attribution, maxNativeZoom: 19, google: true } : b;
  }, [basemapId, google]);

  const sig = useMemo(() => signalsFrom(weather, scenario), [weather, scenario]);
  const roadsView = useMemo(() => ({ ...roads, segments: roads.segments.map((s) => (bands[s.id] ? { ...s, band: bands[s.id] } : s)) }), [roads, bands]);
  const impacts = useMemo(() => computeImpacts(sig, { landmarks, roads: roadsView, power }), [sig, landmarks, roadsView, power]);
  const grid = useMemo(() => computeGrid(power, { hour, capacityFactor: impacts.power.capacityFactor, demandFactor: impacts.power.demandFactor, tripped }), [power, hour, impacts.power, tripped]);

  const activeWards = useMemo(() => wards.wards.flatMap((w) => [...new Set(w.active)].filter((t) => !wardFixed.has(`${w.id}:${t}`)).map((t) => ({ key: `${w.id}:${t}`, id: w.id, type: t, lat: w.lat, lng: w.lng, area: w.area }))), [wards, wardFixed]);

  // ── derive the alert list from current city state ──
  const alerts = useMemo(() => {
    const out = [];
    for (const p of water.pipes) {
      const st = pipeStatus[p.id];
      const a = nodeById[p.from], b = nodeById[p.to];
      if (st === "burst") out.push({ id: `pipe:${p.id}`, kind: "water", level: "critical", title: `Pipe burst — ${short(b)} main`, place: `${p.diameter_mm} mm ${p.material.toLowerCase()} from ${short(a)}`, latlng: midpoint(p.geometry), select: { kind: "pipe", id: p.id }, fixable: true, ref: ["pipe", p.id] });
      else if (st === "at_risk") out.push({ id: `pipe:${p.id}`, kind: "water", level: "warning", title: `Pressure loss risk — ${short(b)} main`, place: `health ${p.health}/100 · ${p.age_years} y old`, latlng: midpoint(p.geometry), select: { kind: "pipe", id: p.id }, fixable: true, ref: ["pipe", p.id] });
    }
    for (const w of activeWards) {
      const [level, text] = WARD_TEXT[w.type] ?? ["info", "Anomaly in"];
      out.push({ id: `ward:${w.key}`, kind: "water", level, title: `${text} ${w.area}`, place: `ward ${w.id}`, latlng: [w.lat, w.lng], select: { kind: "ward", id: w.id }, fixable: true, ref: ["ward", w.key] });
    }
    for (const f of grid.feeders.filter((x) => x.tripped)) {
      out.push({ id: `trip:${f.id}`, kind: "power", level: "critical", title: `Feeder tripped → ${lmById[f.to].name}`, place: `${f.kind} 11 kV from ${grid.substations.find((s) => s.id === f.from).name}`, latlng: [lmById[f.to].lat, lmById[f.to].lng], select: { kind: "feeder", id: f.id }, fixable: true, ref: ["feeder", f.id] });
    }
    for (const a of grid.areas.filter((x) => x.status !== "ok")) {
      out.push({ id: `pwr:${a.id}`, kind: "power", level: a.status === "critical" ? "critical" : "warning", title: `Low current in ${a.name}`, place: `${Math.round(a.ratio * 100)}% of ${a.demand} MW served · ${a.current_A.toLocaleString()} A`, latlng: [a.lat, a.lng], select: { kind: "area", id: a.id } });
    }
    for (const s of impacts.floodSpots) {
      out.push({ id: `flood:${s.id}`, kind: "weather", level: s.severity >= 0.62 ? "critical" : "warning", title: s.severity >= 0.62 ? `Flooding likely at ${s.name}` : `Water-logging at ${s.name}`, place: `${Math.round(s.severity * 100)}% severity · ${s.radius} m radius`, latlng: [s.lat, s.lng], select: { kind: "flood", id: s.id } });
    }
    const crit = roadsView.segments.filter((s) => s.band === "critical").sort((a, b) => b.potholes - a.potholes).slice(0, 10);
    for (const s of crit) {
      out.push({ id: `road:${s.id}`, kind: "roads", level: "warning", title: `Severe potholes on ${s.name}`, place: `${s.potholes} potholes · ${fmtKm(s.length_m)} · ${lmById[s.corridor.split("__")[0]].name}`, latlng: midpoint(s.geometry), select: { kind: "road", id: s.id }, fixable: true, ref: ["road", s.id] });
    }
    return out;
  }, [water, pipeStatus, nodeById, activeWards, grid, impacts.floodSpots, roadsView, lmById]); // eslint-disable-line react-hooks/exhaustive-deps

  const place = useMemo(() => {
    if (!placeSel) return null;
    return { ...placeSel, stats: areaStats(placeSel.area, { roads, bandOf: (s) => bands[s.id] ?? s.band, impacts, water, pipeStatus, activeWards, grid }) };
  }, [placeSel, roads, bands, impacts, water, pipeStatus, activeWards, grid]);
  const closePlace = useCallback((key) => setPlaceSel((p) => (!key || p?.key === key ? null : p)), []);
  useEffect(() => {
    if (!placeSel) return;
    const onKey = (e) => e.key === "Escape" && setPlaceSel(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [placeSel]);

  // names people can type into the route box: landmarks + neighbourhoods + wards
  const places = useMemo(() => {
    const out = new Map(landmarks.map((l) => [l.name.toLowerCase(), { id: l.id, name: l.name, lat: l.lat, lng: l.lng }]));
    for (const a of [...(areas?.neighbourhoods ?? []), ...(areas?.wards ?? [])]) {
      if (!out.has(a.name.toLowerCase())) out.set(a.name.toLowerCase(), { id: a.id, name: a.name, lat: a.centroid[0], lng: a.centroid[1] });
    }
    return [...out.values()];
  }, [landmarks, areas]);

  const toast = useCallback((t) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((x) => [...x.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 6500);
  }, []);

  // first-seen timestamps + toast for brand-new critical alerts
  useEffect(() => {
    const fresh = alerts.filter((a) => !seen[a.id]);
    if (!fresh.length) return;
    const t = Date.now();
    const next = { ...seen };
    for (const a of fresh) next[a.id] = booted.current ? t : t - (hash(a.id) % 170) * 60 * 1000 - 60 * 1000;
    setSeen(next);
    if (booted.current) fresh.filter((a) => a.level === "critical").slice(0, 2).forEach((a) => toast({ title: a.title, sub: a.place, alert: a }));
    booted.current = true;
  }, [alerts]); // eslint-disable-line react-hooks/exhaustive-deps

  const sorted = useMemo(() => [...alerts].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || (seen[b.id] ?? 0) - (seen[a.id] ?? 0)), [alerts, seen]);

  // ── live simulation: new incidents keep arriving ──
  const risk = useRef(impacts.power.tripRisk);
  risk.current = impacts.power.tripRisk;
  useEffect(() => {
    const tick = setInterval(() => {
      const r = Math.random();
      if (r < 0.14) {
        setPipeStatus((ps) => {
          const cands = water.pipes.filter((p) => ps[p.id] !== "burst");
          if (cands.length < 14) return ps;
          const p = pickWeighted(cands, (x) => 105 - x.health);
          return { ...ps, [p.id]: "burst" };
        });
      } else if (r < 0.14 + 0.08 + risk.current * 0.4) {
        setTripped((t) => {
          if (t.size >= 5) return t;
          const cands = power.feeders.filter((f) => !t.has(f.id));
          const f = pickWeighted(cands, (x) => (x.kind === "overhead" ? 3 : 1) * (x.condition === "degraded" ? 3 : 1));
          return new Set([...t, f.id]);
        });
      } else if (r < 0.42) {
        setBands((b) => {
          const cands = roads.segments.filter((s) => (b[s.id] ?? s.band) === "poor");
          const s = cands[Math.floor(Math.random() * cands.length)];
          return s ? { ...b, [s.id]: "critical" } : b;
        });
      } else if (r < 0.5) {
        setTripped((t) => (t.size ? new Set([...t].slice(1)) : t));
      }
    }, 9000);
    return () => clearInterval(tick);
  }, [water, power, roads]);

  // ── actions ──
  const focusAlert = (a) => { setFocus({ latlng: a.latlng, zoom: 15, key: Date.now(), select: a.select }); setFeedOpen(false); };
  const dispatch = (a) => { setDispatched((d) => new Set([...d, a.id])); toast({ title: "Crew dispatched", sub: a.title, info: true }); };
  const fix = (a) => {
    const [type, id] = a.ref;
    if (type === "pipe") setPipeStatus((s) => ({ ...s, [id]: "ok" }));
    if (type === "feeder") setTripped((t) => new Set([...t].filter((x) => x !== id)));
    if (type === "road") setBands((b) => ({ ...b, [id]: "good" }));
    if (type === "ward") setWardFixed((w) => new Set([...w, id]));
    toast({ title: "Marked as fixed", sub: a.title, info: true });
  };

  // ── routing ──
  const hazardsPayload = () => ({
    hour,
    floodSpots: impacts.floodSpots,
    bursts: [
      ...water.pipes.filter((p) => pipeStatus[p.id] === "burst").map((p) => { const m = midpoint(p.geometry); return { lat: m[0], lng: m[1], name: short(nodeById[p.to]), landmark: nodeById[p.to].landmark }; }),
      ...activeWards.filter((w) => w.type === "pipe_rupture").map((w) => ({ lat: w.lat, lng: w.lng, name: w.area, landmark: null })),
    ],
    blocked: [...impacts.blocked],
    waterlogged: [...impacts.waterlogged],
    bands,
    roadFactor: impacts.roadFactor,
  });
  const runRoute = async (silent = false) => {
    if (!route.from || !route.to) return;
    setRoute((s) => ({ ...s, loading: true, error: null, picking: null }));
    try {
      const res = await fetch("/api/route", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from: route.from.latlng, to: route.to.latlng, ...hazardsPayload() }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setRoute((s) => {
        const prev = s.result?.routes?.[s.active];
        const next = j.routes[0];
        if (silent && prev && Math.abs(prev.distance - next.distance) > 200) toast({ title: "Route updated", sub: `New conditions — now ${Math.round(next.eta / 60)} min`, info: true });
        return { ...s, result: j, active: 0, loading: false };
      });
    } catch (e) {
      setRoute((s) => ({ ...s, loading: false, error: e.message || "Routing failed" }));
    }
  };
  // re-route automatically when hazards change
  const hazardKey = `${scenario}|${Object.values(pipeStatus).filter((x) => x === "burst").length}|${Object.keys(bands).length}`;
  useEffect(() => { if (route.result) runRoute(true); }, [hazardKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMapClick = (ll) => {
    if (!route.picking) {
      const area = findArea(areas, ll);
      setPlaceSel(area ? { area, latlng: ll, key: `${area.id}-${Date.now()}` } : null);
      return;
    }
    const near = landmarks.reduce((b, l) => { const d = haversine(ll, [l.lat, l.lng]); return d < b.d ? { l, d } : b; }, { d: Infinity });
    const label = near.d < 600 ? near.l.name : `Pin near ${near.l.name}`;
    setRoute((s) => ({ ...s, [s.picking]: { latlng: ll, label }, picking: s.picking === "from" && !s.to ? "to" : null }));
  };

  const counts = {
    roads: alerts.filter((a) => a.kind === "roads").length,
    water: alerts.filter((a) => a.kind === "water" && a.level === "critical").length,
    power: alerts.filter((a) => a.kind === "power" && a.level === "critical").length,
    weather: alerts.filter((a) => a.kind === "weather").length,
  };
  const LAYERS_EXTRA = [["areas", "Area boundaries", Shapes, "#e03131", areas ? `${areas.wards.length} BBMP wards · click any area` : "loading…"]];
  const LAYERS = [
    ["roads", "Roads", Route, COLORS.poor, `${roads.segments.length} segments`],
    ["water", "Water mains", Droplets, COLORS.water, `${water.pipes.length} mains · ${wards.wards.length} wards`],
    ["power", "Power grid", Zap, COLORS.power, `${Math.round(grid.served * 100)}% of demand served`],
    ["weather", "Weather impact", CloudRain, COLORS.flood, impacts.floodSpots.length ? `${impacts.floodSpots.length} flood spots` : "no flood risk"],
    ...LAYERS_EXTRA,
  ];

  return (
    <div className={`dash style-${basemapId}${clean ? " clean" : ""}`}>
      <CityMap data={data} bands={bands} pipeStatus={pipeStatus} grid={grid} impacts={impacts} activeWards={activeWards}
        layers={clean && bare ? NO_LAYERS : layers} route={route} onMapClick={onMapClick} focus={focus} onPickAlt={(i) => setRoute((s) => ({ ...s, active: i }))}
        basemap={basemap} areas={areas} place={place} onClosePlace={closePlace} />

      <div className="fog top" /><div className="fog bottom" /><div className="fog right" />

      <header className="topbar">
        <a className="brand" href="/"><Logo /> CivicSync</a>
        <span className="live"><i /> Bengaluru · live</span>
        <nav className="nav"><a className="on" href="/">Live map</a><a href="/atlas" title="Where every number on this map comes from">About the data</a></nav>
        <div className="who">
          <div className="meta"><b>{user.name}</b><span>{user.email}</span></div>
          <span className="avatar">{user.name.split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase()}</span>
          <form action="/api/auth/logout" method="post"><button title="Sign out" aria-label="Sign out"><LogOut size={16} /></button></form>
        </div>
      </header>

      <RouteBar landmarks={places} route={route} setRoute={setRoute} onGo={() => runRoute(false)} />

      <div className="rail">
        <span className="eyebrow">Layers</span>
        {LAYERS.map(([id, label, Icon, c, sub]) => (
          <button key={id} className={`layer${layers[id] ? " on" : ""}`} style={{ "--c": c }} onClick={() => setLayers((l) => ({ ...l, [id]: !l[id] }))} aria-pressed={layers[id]}>
            <span className="knob"><Icon size={17} />{counts[id] > 0 && <span className="badge">{counts[id]}</span>}</span>
            <span className="txt"><b>{label}</b><span>{sub}</span></span>
          </button>
        ))}
        <details className="legend" open={legendOpen} onToggle={(e) => setLegendOpen(e.currentTarget.open)}>
          <summary>Map key</summary>
          <div className="row"><span className="sw" style={{ background: COLORS.route }} />Recommended route</div>
          <div className="row"><span className="sw" style={{ background: `linear-gradient(90deg, ${COLORS.good}, ${COLORS.fair}, ${COLORS.poor}, ${COLORS.critical})` }} />Road: good → broken</div>
          <div className="row"><span className="sw" style={{ background: COLORS.water }} />Water main</div>
          <div className="row"><span className="glyph ss tx" />400 / 220 kV receiving station</div>
          <div className="row"><span className="glyph ss" />66/11 kV substation</div>
          <div className="row"><span className="sw" style={{ background: "#a35200" }} />220 kV line</div>
          <div className="row"><span className="sw" style={{ background: `repeating-linear-gradient(90deg, ${COLORS.power} 0 4px, transparent 4px 7px)` }} />66 kV line · 11 kV feeder</div>
          <div className="row"><span className="sw ring" style={{ background: "rgba(240,140,0,.25)", border: `1.5px dashed ${COLORS.power}` }} />Low-current area</div>
          <div className="row"><span className="sw ring" style={{ background: "rgba(28,126,214,.3)" }} />Flood / water-logging</div>
          <div className="row"><span className="sw ring" style={{ background: COLORS.alert }} />Burst / critical</div>
        </details>
      </div>

      <PulseFeed alerts={sorted} seen={seen} dispatched={dispatched} onFocus={focusAlert} onDispatch={dispatch} onFix={fix} open={feedOpen} onClose={() => setFeedOpen(false)} now={now} />
      <button className="mob-toggle" onClick={() => setFeedOpen((o) => !o)}><Activity size={16} /> {alerts.filter((a) => a.level === "critical").length} alerts</button>

      {place && <AreaCard key={place.key} place={place} onClose={() => closePlace()} />}

      <div className="map-tools">
      <button className={`panels-toggle${clean ? " on" : ""}`} onClick={() => setClean((c) => !c)} aria-pressed={clean} title={clean ? "Show panels (H)" : "Hide panels and see only the map (H)"}>
        {clean ? <Eye size={15} /> : <EyeOff size={15} />}<span>{clean ? "Show panels" : "Map only"}</span><kbd>H</kbd>
      </button>
      {clean && (
        <button className={`panels-toggle${bare ? " on" : ""}`} onClick={() => setBare((b) => !b)} aria-pressed={bare} title="Hide or show roads, water, power and weather drawn on the map">
          <Waypoints size={15} /><span>{bare ? "Show overlays" : "Hide overlays"}</span>
        </button>
      )}
      <div className="basemaps" role="group" aria-label="Map style">
        {Object.values(BASEMAPS).map((b) => (
          <button key={b.id} className={basemapId === b.id ? "on" : ""} onClick={() => setBasemapId(b.id)} aria-pressed={basemapId === b.id}>
            <b.Icon size={15} /><span>{b.label}</span>
          </button>
        ))}
      </div>
      </div>

      <WeatherRibbon weather={weather} sig={sig} impacts={impacts} scenario={scenario} setScenario={setScenario} />

      <div className="toasts" aria-live="assertive">
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.info ? " info" : ""}`} onClick={() => t.alert && focusAlert(t.alert)}>
            <span className="siren"><Siren size={15} /></span>
            <div><b>{t.title}</b><span>{t.sub}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}
