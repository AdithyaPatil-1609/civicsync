"use client";
import { Fragment, memo, useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Pane, Polyline, Polygon, CircleMarker, Circle, Marker, Popup, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { arc, midpoint, fmtKm } from "@/lib/geo";

import { COLORS } from "@/lib/colors";
export { COLORS };
const ROAD_STYLE = {
  good: { color: COLORS.good, weight: 2, opacity: 0.45 },
  fair: { color: COLORS.fair, weight: 2.6, opacity: 0.85 },
  poor: { color: COLORS.poor, weight: 3.6, opacity: 0.9 },
  critical: { color: COLORS.critical, weight: 5.5, opacity: 1 },
};

const pulseIcon = (color, slow = false, size = 16) =>
  L.divIcon({ className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2], html: `<span class="pm${slow ? " slow" : ""}" style="--c:${color};width:${size}px;height:${size}px"><b></b><i></i></span>` });
const BOLT = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>`;
const ssIcon = (hot, tx) => { const z = tx ? 30 : 22; return L.divIcon({ className: "", iconSize: [z, z], iconAnchor: [z / 2, z / 2], html: `<span class="ss${tx ? " tx" : ""}${hot ? " hot" : ""}">${BOLT}</span>` }); };
const pinIcon = (label, b) => L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 30], html: `<span class="pin${b ? " b" : ""}"><span>${label}</span></span>` });

function Spark({ values, color }) {
  if (!values?.length) return null;
  const max = Math.max(...values), min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - ((v - min) / (max - min || 1)) * 26}`).join(" ");
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
const Meter = ({ v }) => <div className="meter"><i style={{ width: `${Math.max(3, Math.min(100, v * 100))}%` }} /></div>;

function Details({ sel, ctx }) {
  const { segById, pipeById, nodeById, wardById, grid, impacts, pipeStatus, bandOf } = ctx;
  const it = sel.kind;
  if (it === "road") {
    const s = segById[sel.id]; const band = bandOf(s);
    const st = impacts.blocked.has(s.id) ? "Closed — flooded" : impacts.waterlogged.has(s.id) ? "Water-logged, slow" : "Open";
    return (
      <div className="pop" style={{ "--c": COLORS[band] === COLORS.good ? "#5c6b84" : COLORS[band] }}>
        <div className="k">Road · {band}</div><h4>{s.name}</h4>
        <Meter v={s.condition / 100} />
        <dl><dt>Surface condition</dt><dd>{s.condition}/100</dd><dt>Potholes</dt><dd>{s.potholes}</dd><dt>Length</dt><dd>{fmtKm(s.length_m)}</dd>
          <dt>Peak traffic</dt><dd>{Math.round(s.traffic_index * 100)}%</dd><dt>Flood risk</dt><dd>{Math.round(s.flood_risk * 100)}%</dd><dt>Status</dt><dd>{st}</dd></dl>
      </div>
    );
  }
  if (it === "pipe") {
    const p = pipeById[sel.id]; const st = pipeStatus[p.id];
    return (
      <div className="pop" style={{ "--c": st === "burst" ? COLORS.alert : COLORS.water }}>
        <div className="k">Water main · {st === "burst" ? "BURST" : st === "at_risk" ? "at risk" : "normal"}</div>
        <h4>{nodeById[p.from].name.replace(" Service Node", "")} → {nodeById[p.to].name.replace(" Service Node", "")}</h4>
        <Meter v={p.health / 100} />
        <dl><dt>Pipe health</dt><dd>{p.health}/100</dd><dt>Diameter</dt><dd>{p.diameter_mm} mm</dd><dt>Material · age</dt><dd>{p.material} · {p.age_years} y</dd>
          <dt>Capacity</dt><dd>{p.capacity_mld} MLD</dd><dt>Leak events (30 d)</dt><dd>{p.leak_events_30d}</dd><dt>Length</dt><dd>{fmtKm(p.length_m)}</dd></dl>
        {st === "burst" && <p className="note">Isolate valves upstream and divert supply through the nearest loop. Road above may be dug up or flooded.</p>}
      </div>
    );
  }
  if (it === "wnode") {
    const n = nodeById[sel.id];
    return (
      <div className="pop" style={{ "--c": COLORS.water }}>
        <div className="k">Water {n.kind}</div><h4>{n.name}</h4>
        <dl><dt>Pressure</dt><dd>{n.pressure_bar} bar</dd><dt>Avg draw</dt><dd>{n.avg_consumption_kl} kL / 6 h</dd>
          {Object.entries(n.anomaly_counts).map(([k, v]) => <Fragment key={k}><dt>{k.replace("_", " ")}</dt><dd>{v} events</dd></Fragment>)}</dl>
        <Spark values={n.series} color={COLORS.water} />
      </div>
    );
  }
  if (it === "ward") {
    const w = wardById[sel.id];
    return (
      <div className="pop" style={{ "--c": COLORS.alert }}>
        <div className="k">Ward incident</div><h4>{w.id} · {w.area}</h4>
        <dl><dt>Avg draw</dt><dd>{w.avg_kl_per_hour} kL/h</dd>
          {w.incidents.slice(-3).reverse().map((e) => <Fragment key={e.start + e.type}><dt>{e.type.replace("_", " ")}</dt><dd>{e.hours} h · {e.start.slice(5, 10)}</dd></Fragment>)}</dl>
        <Spark values={w.daily_kl} color={COLORS.alert} />
        <p className="note">Daily consumption, last 30 days</p>
      </div>
    );
  }
  if (it === "area") {
    const a = grid.areas.find((x) => x.id === sel.id);
    const c = a.status === "critical" ? COLORS.alert : a.status === "low" ? COLORS.power : COLORS.ok;
    return (
      <div className="pop" style={{ "--c": c }}>
        <div className="k">Power supply · {a.status === "ok" ? "normal" : a.status === "low" ? "low current" : "critical"}</div><h4>{a.name}</h4>
        <Meter v={a.ratio} />
        <dl><dt>Demand now</dt><dd>{a.demand} MW</dd><dt>Delivered</dt><dd>{a.delivered} MW</dd><dt>Served</dt><dd>{Math.round(a.ratio * 100)}%</dd><dt>Feeder current</dt><dd>{a.current_A.toLocaleString()} A</dd></dl>
        {a.status !== "ok" && <p className="note">Feeders into this area are saturated. Expect voltage dips or rotational load-shedding.</p>}
      </div>
    );
  }
  if (it === "sub") {
    const s = grid.substations.find((x) => x.id === sel.id);
    const name = (id) => grid.substations.find((x) => x.id === id)?.short ?? grid.areas.find((a) => a.id === id)?.name ?? id;
    const tx = s.tier === "transmission";
    const [hi, lo] = s.voltage.replace(" kV", "").split("/");
    return (
      <div className="pop" style={{ "--c": s.utilisation > 0.95 ? COLORS.alert : COLORS.power }}>
        <div className="k">{tx ? "Receiving station (KPTCL)" : "Distribution substation (BESCOM)"}</div><h4>{s.name}</h4>
        <p className="note" style={{ marginTop: 0 }}>Steps {hi} kV down to {lo} kV{tx ? (lo === "220" ? " for the city's 220 kV ring" : " for 66 kV lines to local substations") : " for street feeders into homes and shops"}.</p>
        <Meter v={s.utilisation} />
        <dl><dt>Load now</dt><dd>{s.load} MW</dd><dt>Transformer capacity</dt><dd>{s.capacity} MW</dd><dt>Utilisation</dt><dd>{Math.round(s.utilisation * 100)}%</dd>
          {s.fedFrom.length > 0 && <><dt>Fed from</dt><dd>{s.fedFrom.map(name).join(", ")}</dd></>}
          <dt>{tx ? "Supplies" : "Main feeders to"}</dt><dd>{s.feeds.map(name).slice(0, 4).join(", ")}{s.feeds.length > 4 ? ` +${s.feeds.length - 4}` : ""}</dd></dl>
      </div>
    );
  }
  if (it === "line") {
    const l = grid.lines.find((x) => x.id === sel.id);
    const name = (id) => grid.substations.find((x) => x.id === id)?.short ?? id;
    return (
      <div className="pop" style={{ "--c": l.tripped ? COLORS.alert : COLORS.power }}>
        <div className="k">{l.voltage_kv} kV {l.voltage_kv === 220 ? "transmission" : "sub-transmission"} line{l.primary ? "" : " · tie"}</div>
        <h4>{name(l.from)} → {name(l.to)}</h4>
        <Meter v={l.utilisation} />
        <dl><dt>Power flowing</dt><dd>{l.flow} MW</dd><dt>Rating</dt><dd>{l.capacity_mw} MW</dd><dt>Current</dt><dd>{l.current_A} A</dd><dt>Length</dt><dd>{fmtKm(l.length_m)}</dd></dl>
      </div>
    );
  }
  if (it === "feeder") {
    const f = grid.feeders.find((x) => x.id === sel.id);
    return (
      <div className="pop" style={{ "--c": f.tripped ? COLORS.alert : COLORS.power }}>
        <div className="k">11 kV feeder · {f.kind}{f.main ? "" : " · tie"}</div><h4>{f.tripped ? "Tripped" : `${f.flow} MW flowing`}</h4>
        <Meter v={f.utilisation} />
        <dl><dt>Current</dt><dd>{f.current_A} A</dd><dt>Capacity</dt><dd>{f.capacity_mw} MW</dd><dt>Condition</dt><dd>{f.condition}</dd><dt>Length</dt><dd>{fmtKm(f.length_m)}</dd></dl>
      </div>
    );
  }
  if (it === "flood") {
    const s = impacts.floodSpots.find((x) => x.id === sel.id);
    if (!s) return <div className="pop"><h4>Flood risk cleared</h4></div>;
    return (
      <div className="pop" style={{ "--c": COLORS.flood }}>
        <div className="k">Weather impact</div><h4>{s.severity >= 0.62 ? "Flooding likely" : "Water-logging"} · {s.name}</h4>
        <Meter v={s.severity} />
        <dl><dt>Severity</dt><dd>{Math.round(s.severity * 100)}%</dd><dt>Radius</dt><dd>{s.radius} m</dd></dl>
        <p className="note">Routes through this area are penalised or closed automatically.</p>
      </div>
    );
  }
  return null;
}

function Controller({ focus, onClick, routeBounds, setSel, place }) {
  const map = useMap();
  useMapEvents({ click: (e) => onClick([e.latlng.lat, e.latlng.lng]) });
  useEffect(() => {
    if (!focus) return;
    map.flyTo(focus.latlng, focus.zoom ?? 15, { duration: 0.8 });
    if (focus.select) setSel({ ...focus.select, latlng: focus.latlng });
  }, [focus?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (routeBounds) map.flyToBounds(routeBounds, { paddingTopLeft: [240, 220], paddingBottomRight: [380, 250], duration: 0.8, maxZoom: 15 });
  }, [routeBounds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!place) return;
    const [s, w, n, e] = place.area.bbox;
    const wide = map.getSize().x > 1000;
    map.flyToBounds([[s, w], [n, e]], wide ? { paddingTopLeft: [640, 150], paddingBottomRight: [420, 240], duration: 0.7, maxZoom: 16 } : { paddingTopLeft: [20, 120], paddingBottomRight: [20, 360], duration: 0.7, maxZoom: 16 });
  }, [place?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const RoadsLayer = memo(function RoadsLayer({ segments, bandOf, blocked, waterlogged, onSelect }) {
  return segments.map((s) => {
    const band = bandOf(s);
    let style = ROAD_STYLE[band];
    if (blocked.has(s.id)) style = { color: COLORS.flood, weight: 6, opacity: 1, dashArray: "1 9", lineCap: "round" };
    else if (waterlogged.has(s.id)) style = { color: COLORS.flood, weight: 4, opacity: 0.7 };
    return (
      <Polyline key={s.id} positions={s.geometry} pathOptions={style}
        eventHandlers={{ click: (e) => { L.DomEvent.stopPropagation(e); onSelect({ kind: "road", id: s.id, latlng: [e.latlng.lat, e.latlng.lng] }); } }} />
    );
  });
});

const WardOutlines = memo(function WardOutlines({ wards }) {
  return wards.map((w) => <Polygon key={w.id} positions={w.rings} pathOptions={{ color: "#5c6b84", weight: 0.9, opacity: 0.45, dashArray: "3 4", fill: false, interactive: false }} />);
});

export default function CityMap({ data, bands, pipeStatus, grid, impacts, activeWards, layers, route, onMapClick, focus, onPickAlt, basemap, areas, place, onClosePlace }) {
  const [sel, setSel] = useState(null);
  const ctx = useMemo(() => ({
    segById: Object.fromEntries(data.roads.segments.map((s) => [s.id, s])),
    pipeById: Object.fromEntries(data.water.pipes.map((p) => [p.id, p])),
    nodeById: Object.fromEntries(data.water.nodes.map((n) => [n.id, n])),
    wardById: Object.fromEntries(data.wards.wards.map((w) => [w.id, w])),
  }), [data]);
  const bandOf = useMemo(() => (s) => bands[s.id] ?? s.band, [bands]);
  const select = useMemo(() => (x) => setSel(x), []);
  const stop = (fn) => ({ click: (e) => { L.DomEvent.stopPropagation(e); fn([e.latlng.lat, e.latlng.lng]); } });

  const routes = route.result?.routes ?? [];
  const active = routes[route.active];
  const routeBounds = useMemo(() => (active ? L.latLngBounds(active.geometry) : null), [active]);
  const subById = Object.fromEntries(grid.substations.map((s) => [s.id, s]));
  const areaById = Object.fromEntries(grid.areas.map((a) => [a.id, a]));

  return (
    <MapContainer className={`map bm-${basemap.google ? "google" : basemap.id}`} center={[12.968, 77.615]} zoom={12} minZoom={4} maxZoom={20} zoomControl={false} attributionControl worldCopyJump>
      <TileLayer key={basemap.url} url={basemap.url} maxNativeZoom={basemap.maxNativeZoom ?? 19} maxZoom={20} attribution={`${basemap.attribution} &middot; routing OSRM &middot; weather Open-Meteo &middot; wards BBMP/DataMeet`} />
      {basemap.labels && (
        <Pane name="labels" style={{ zIndex: 455, pointerEvents: "none" }}>
          <TileLayer key={basemap.labels} url={basemap.labels} maxNativeZoom={basemap.maxNativeZoom ?? 19} maxZoom={20} />
        </Pane>
      )}
      <ZoomCtl />
      <Controller focus={focus} place={place} onClick={(ll) => { setSel(null); onMapClick(ll); }} routeBounds={routeBounds} setSel={setSel} />

      {layers.areas && areas && (
        <Pane name="areas" style={{ zIndex: 402 }}>
          <WardOutlines wards={areas.wards} />
        </Pane>
      )}
      {place && (
        <Pane name="place" style={{ zIndex: 404 }}>
          <Polygon positions={place.area.rings} pathOptions={{ color: "#e03131", weight: 2.6, dashArray: "2 6", lineCap: "round", fillColor: "#e03131", fillOpacity: 0.07, interactive: false }} />
        </Pane>
      )}

      {layers.weather && (
        <Pane name="flood" style={{ zIndex: 405 }}>
          {impacts.floodSpots.map((s) => (
            <Circle key={s.id} center={[s.lat, s.lng]} radius={s.radius} pathOptions={{ stroke: false, fillColor: COLORS.flood, fillOpacity: 0.1 + s.severity * 0.22 }}
              eventHandlers={stop((ll) => setSel({ kind: "flood", id: s.id, latlng: ll }))} />
          ))}
        </Pane>
      )}

      {layers.roads && (
        <Pane name="roads" style={{ zIndex: 410 }}>
          <RoadsLayer segments={data.roads.segments} bandOf={bandOf} blocked={impacts.blocked} waterlogged={impacts.waterlogged} onSelect={select} />
        </Pane>
      )}

      {layers.power && (
        <Pane name="power" style={{ zIndex: 420 }}>
          {grid.areas.filter((a) => a.status !== "ok").map((a) => (
            <Circle key={a.id} center={[a.lat, a.lng]} radius={a.status === "critical" ? 1300 : 1000}
              pathOptions={{ color: a.status === "critical" ? COLORS.alert : COLORS.power, weight: 1.5, dashArray: "4 6", fillColor: a.status === "critical" ? COLORS.alert : COLORS.power, fillOpacity: 0.08 + (1 - a.ratio) * 0.35 }}
              eventHandlers={stop((ll) => setSel({ kind: "area", id: a.id, latlng: ll }))} />
          ))}
          {grid.feeders.map((f) => {
            const s = subById[f.from], a = areaById[f.to];
            const line = arc([s.lat, s.lng], [a.lat, a.lng], 0.1, 10);
            return (
              <Polyline key={f.id} positions={line}
                pathOptions={f.tripped ? { color: COLORS.alert, weight: 2.2, dashArray: "3 6", opacity: 0.95 } : { color: COLORS.power, weight: f.main ? 1.2 : 0.8, opacity: f.main ? 0.35 + f.utilisation * 0.35 : 0.22, dashArray: "2 5" }}
                eventHandlers={stop((ll) => setSel({ kind: "feeder", id: f.id, latlng: ll }))} />
            );
          })}
          {grid.lines.map((l) => {
            const a = subById[l.from], b = subById[l.to];
            const hv = l.voltage_kv === 220;
            return (
              <Polyline key={l.id} positions={arc([a.lat, a.lng], [b.lat, b.lng], 0.04, 8)}
                pathOptions={l.tripped ? { color: COLORS.alert, weight: 3, dashArray: "4 6" } : { color: hv ? "#a35200" : COLORS.power, weight: hv ? 3.4 : 2.2, opacity: hv ? 0.8 : 0.65, className: hv ? "" : "flow-power" }}
                eventHandlers={stop((ll) => setSel({ kind: "line", id: l.id, latlng: ll }))} />
            );
          })}
        </Pane>
      )}

      {layers.water && (
        <Pane name="pipes" style={{ zIndex: 430 }}>
          {data.water.pipes.map((p) => {
            const st = pipeStatus[p.id];
            const w = p.diameter_mm >= 900 ? 6 : p.diameter_mm >= 600 ? 4.5 : 3.5;
            const ev = stop((ll) => setSel({ kind: "pipe", id: p.id, latlng: ll }));
            return [
              <Polyline key={p.id} positions={p.geometry} pathOptions={{ color: st === "burst" ? COLORS.alert : COLORS.water, weight: w, opacity: 0.9, dashArray: st === "at_risk" ? "8 6" : null }} eventHandlers={ev} />,
              st === "ok" && <Polyline key={p.id + "f"} positions={p.geometry} pathOptions={{ color: "#c3fae8", weight: w - 1.5, opacity: 1, className: "flow-water", interactive: false }} />,
            ];
          })}
          {data.water.nodes.map((n) => (
            <CircleMarker key={n.id} center={[n.lat, n.lng]} radius={n.kind === "inlet" ? 8 : 4.5}
              pathOptions={{ color: COLORS.water, weight: 2.5, fillColor: n.kind === "inlet" ? COLORS.water : "#fff", fillOpacity: 1 }}
              eventHandlers={stop((ll) => setSel({ kind: "wnode", id: n.id, latlng: ll }))} />
          ))}
        </Pane>
      )}

      {/* route */}
      <Pane name="route" style={{ zIndex: 445 }}>
        {routes.map((r, i) => i !== route.active && (
          <Polyline key={"alt" + i} positions={r.geometry} pathOptions={{ color: r.blocked ? COLORS.alert : "#5c6b84", weight: 5, opacity: 0.4, dashArray: r.blocked ? "6 8" : null }}
            eventHandlers={{ click: (e) => { L.DomEvent.stopPropagation(e); onPickAlt(i); } }} />
        ))}
        {active && [
          <Polyline key="halo" positions={active.geometry} pathOptions={{ color: COLORS.route, weight: 16, opacity: 0.16, interactive: false }} />,
          <Polyline key="core" positions={active.geometry} pathOptions={{ color: COLORS.route, weight: 6, opacity: 1, interactive: false }} />,
          <Polyline key="flow" positions={active.geometry} pathOptions={{ color: "#fff", weight: 2.5, opacity: 0.95, className: "flow-route", interactive: false }} />,
        ]}
      </Pane>

      {/* markers */}
      {layers.power && grid.substations.map((s) => (
        <Marker key={s.id} position={[s.lat, s.lng]} icon={ssIcon(s.utilisation > 0.95, s.tier === "transmission")} zIndexOffset={s.tier === "transmission" ? 500 : 0}
          eventHandlers={stop(() => setSel({ kind: "sub", id: s.id, latlng: [s.lat, s.lng] }))}>
          <Tooltip direction="top" offset={[0, -12]} className="lbl-tip">{s.name}</Tooltip>
        </Marker>
      ))}
      {layers.water && data.water.pipes.filter((p) => pipeStatus[p.id] === "burst").map((p) => {
        const m = midpoint(p.geometry);
        return <Marker key={"b" + p.id} position={m} icon={pulseIcon(COLORS.alert, false, 20)} zIndexOffset={900} eventHandlers={stop(() => setSel({ kind: "pipe", id: p.id, latlng: m }))} />;
      })}
      {layers.water && activeWards.map((w) => (
        <Marker key={w.key} position={[w.lat, w.lng]} icon={pulseIcon(w.type === "pipe_rupture" ? COLORS.alert : w.type === "leak" ? COLORS.water : "#868e96", w.type !== "pipe_rupture", w.type === "pipe_rupture" ? 18 : 13)}
          eventHandlers={stop(() => setSel({ kind: "ward", id: w.id, latlng: [w.lat, w.lng] }))} />
      ))}
      {layers.weather && impacts.floodSpots.filter((s) => s.severity >= 0.62).map((s) => (
        <Marker key={"f" + s.id} position={[s.lat, s.lng]} icon={pulseIcon(COLORS.flood, true, 18)} eventHandlers={stop(() => setSel({ kind: "flood", id: s.id, latlng: [s.lat, s.lng] }))} />
      ))}
      {route.from && <Marker position={route.from.latlng} icon={pinIcon("A")} interactive={false} />}
      {route.to && <Marker position={route.to.latlng} icon={pinIcon("B", true)} interactive={false} />}

      {sel && (
        <Popup key={`${sel.kind}-${sel.id}-${sel.latlng.join()}`} position={sel.latlng} eventHandlers={{ remove: () => setSel(null) }} autoPanPaddingTopLeft={[250, 140]} autoPanPaddingBottomRight={[380, 260]}>
          <Details sel={sel} ctx={{ ...ctx, grid, impacts, pipeStatus, bandOf }} />
        </Popup>
      )}
    </MapContainer>
  );
}

function ZoomCtl() {
  const map = useMap();
  useEffect(() => {
    const z = L.control.zoom({ position: "bottomright" });
    z.addTo(map);
    return () => z.remove();
  }, [map]);
  return null;
}
