"use client";
import { X } from "lucide-react";
import { COLORS } from "@/lib/colors";

export default function AreaCard({ place, onClose }) {
  const { area, stats: s } = place;
  const tone = s.issues ? COLORS.alert : COLORS.ok;
  const pct = Math.round(s.served * 100);
  return (
    <aside className="place-card pop place" style={{ "--c": "#e03131" }} aria-label={`${area.name} summary`}>
      <button className="x" onClick={onClose} aria-label="Close area card"><X size={16} /></button>
      <div className="k">{area.kind === "ward" ? `BBMP ward ${area.no}` : "Neighbourhood"}</div>
      <h4>{area.name}</h4>
      <p className="sub">{area.area_km2} km²{area.kind !== "ward" && area.ward ? ` · ward ${area.ward.no} ${area.ward.name}` : ""}</p>
      <div className="verdict" style={{ color: tone }}>{s.issues ? `${s.issues} active issue${s.issues > 1 ? "s" : ""}` : "All systems normal"}</div>
      <ul className="facts">
        <li style={{ "--c": COLORS.poor }}><b>Roads</b><span>{s.segCount ? `${s.roadKm.toFixed(1)} km mapped · ${s.badKm.toFixed(1)} km bad · ${s.potholes} potholes${s.closed ? ` · ${s.closed} closed` : ""}` : "No major roads mapped here"}</span>{s.worst && <em>Worst: {s.worst.name} ({s.worst.condition}/100)</em>}</li>
        <li style={{ "--c": COLORS.water }}><b>Water</b><span>{s.pipes ? `${s.pipes} main${s.pipes > 1 ? "s" : ""}` : "No trunk mains"}{s.bursts.length ? ` · ${s.bursts.length} burst` : ""}{s.atRisk.length ? ` · ${s.atRisk.length} at risk` : ""}{s.incidents.length ? ` · ${s.incidents.length} ward incident${s.incidents.length > 1 ? "s" : ""}` : s.pipes ? " · no leaks" : ""}</span></li>
        <li style={{ "--c": pct < 90 ? COLORS.alert : COLORS.power }}><b>Power</b><span>{pct}% of demand served{s.estimated ? " (nearest feeder area)" : ""}</span>{s.station && <em>Fed by {s.station.name}</em>}</li>
        <li style={{ "--c": COLORS.flood }}><b>Weather</b><span>{s.floods.length ? s.floods.map((f) => `${f.severity >= 0.62 ? "flooding likely" : "water-logging"} near ${f.name}`).join(", ") : "No flood risk right now"}</span></li>
      </ul>
      <p className="src">Boundary: {area.source}</p>
    </aside>
  );
}
