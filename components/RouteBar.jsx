"use client";
import { useEffect, useState } from "react";
import { ArrowUpDown, Crosshair, Navigation, Loader2, ShieldCheck, X } from "lucide-react";
import { fmtDuration, fmtKm } from "@/lib/geo";

function EndInput({ which, value, landmarks, onSet, picking, onPick }) {
  const [text, setText] = useState(value?.label ?? "");
  useEffect(() => setText(value?.label ?? ""), [value]);
  const commit = (t) => {
    const l = landmarks.find((x) => x.name.toLowerCase() === t.trim().toLowerCase());
    if (l) onSet({ latlng: [l.lat, l.lng], label: l.name });
  };
  return (
    <div className={`route-end ${which}`}>
      <span className={`dot ${which}`} />
      <input
        list="cs-landmarks"
        placeholder={which === "a" ? "From — type a place or pick on map" : "To — where are you going?"}
        value={text}
        onChange={(e) => { setText(e.target.value); commit(e.target.value); }}
        onBlur={(e) => commit(e.target.value)}
        aria-label={which === "a" ? "Start point" : "Destination"}
      />
      <button type="button" className={`icon-btn${picking ? " armed" : ""}`} title="Pick on map" onClick={onPick} aria-label="Pick on map">
        <Crosshair size={16} />
      </button>
    </div>
  );
}

export default function RouteBar({ landmarks, route, setRoute, onGo }) {
  const r = route.result?.routes?.[route.active];
  const rec = route.result?.routes?.find((x) => x.recommended);
  const raw = route.result?.routes?.find((x) => x.isRawFastest);
  const avoided = r && raw && r !== raw ? raw.hazards.filter((h) => !r.hazards.some((x) => x.name === h.name)) : [];

  return (
    <div className="routebar">
      <datalist id="cs-landmarks">{landmarks.map((l) => <option key={l.id} value={l.name} />)}</datalist>
      <form className="route-pill" onSubmit={(e) => { e.preventDefault(); onGo(); }}>
        <EndInput which="a" value={route.from} landmarks={landmarks} picking={route.picking === "from"}
          onSet={(v) => setRoute((s) => ({ ...s, from: v }))} onPick={() => setRoute((s) => ({ ...s, picking: s.picking === "from" ? null : "from" }))} />
        <button type="button" className="icon-btn swap" title="Swap" aria-label="Swap start and destination" onClick={() => setRoute((s) => ({ ...s, from: s.to, to: s.from }))}>
          <ArrowUpDown size={15} />
        </button>
        <span className="route-sep" aria-hidden="true" />
        <EndInput which="b" value={route.to} landmarks={landmarks} picking={route.picking === "to"}
          onSet={(v) => setRoute((s) => ({ ...s, to: v }))} onPick={() => setRoute((s) => ({ ...s, picking: s.picking === "to" ? null : "to" }))} />
        {route.result && (
          <button type="button" className="icon-btn clear" title="Clear route" aria-label="Clear route" onClick={() => setRoute({ from: null, to: null, picking: null, result: null, active: 0 })}>
            <X size={16} />
          </button>
        )}
        <button className="go" disabled={!route.from || !route.to || route.loading}>
          {route.loading ? <Loader2 size={16} className="spin" /> : <Navigation size={16} />} Route
        </button>
      </form>

      {route.picking && <p className="picking-hint">Click the map to set {route.picking === "from" ? "the start point (A)" : "the destination (B)"}</p>}
      {route.error && <p className="route-error">{route.error}</p>}

      {r && (
        <div className="route-result">
          <div className="route-headline">
            <span className="eta">{fmtDuration(r.eta)}</span>
            <span className="dist">{fmtKm(r.distance)}</span>
            {r === rec && <span className="route-why" style={{ display: "inline-flex", gap: 5, alignItems: "center", color: "var(--ok)", fontWeight: 600 }}><ShieldCheck size={14} /> Fastest safe route</span>}
          </div>
          <div className="route-why">
            {r.blocked
              ? <><b style={{ color: "var(--alert)" }}>Passes a closed road.</b> No fully clear alternative found.</>
              : r.hazards.length
                ? <>Watch out: {r.hazards.map((h) => h.name).join(" · ")}</>
                : <>Clear of floods and pipe bursts</>}
            {r.badRoadKm > 0 && <> · <b>{r.badRoadKm} km</b> of bad road</>}
            {avoided.length > 0 && <> · <span className="avoid">avoids {avoided.map((h) => h.name).join(", ")}</span></>}
          </div>
          {route.result.routes.length > 1 && (
            <div className="route-alts">
              {route.result.routes.map((x, i) => (
                <button key={i} className={i === route.active ? "on" : ""} onClick={() => setRoute((s) => ({ ...s, active: i }))} title={x.label}>
                  {fmtDuration(x.eta)} · {fmtKm(x.distance)}{x.blocked && <span className="x"> · blocked</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
