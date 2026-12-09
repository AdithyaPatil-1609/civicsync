"use client";
import { useState } from "react";
import { X } from "lucide-react";
import { timeAgo } from "@/lib/geo";
import { COLORS } from "@/lib/colors";

const KIND_COLOR = { water: COLORS.water, power: COLORS.power, roads: COLORS.poor, weather: COLORS.flood };
const TABS = [["all", "All"], ["water", "Water"], ["power", "Power"], ["roads", "Roads"], ["weather", "Weather"]];

export default function PulseFeed({ alerts, seen, dispatched, onFocus, onDispatch, onFix, open, onClose, now }) {
  const [tab, setTab] = useState("all");
  const list = alerts.filter((a) => tab === "all" || a.kind === tab);
  const critical = alerts.filter((a) => a.level === "critical").length;
  return (
    <aside className={`pulse${open ? " open" : ""}`} aria-label="Live alerts">
      <div className="pulse-head">
        <h3>Live pulse</h3>
        {critical > 0 && <span className="count">{critical} critical</span>}
        <button className="pulse-close" onClick={onClose} aria-label="Close alerts"><X size={16} /></button>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map(([id, label]) => {
          const n = id === "all" ? alerts.length : alerts.filter((a) => a.kind === id).length;
          return <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}{n ? ` ${n}` : ""}</button>;
        })}
      </div>
      <div className="feed">
        {list.length === 0 && <p className="empty">Nothing to report here. All clear.</p>}
        <ol>
          {list.map((a) => {
            const c = a.level === "critical" ? COLORS.alert : a.level === "info" ? COLORS.muted : KIND_COLOR[a.kind];
            return (
              <li key={a.id} className={`ev ${a.level}`} style={{ "--c": c }} onClick={() => a.latlng && onFocus(a)}>
                <div className="t">{a.title}</div>
                <div className="p">
                  <span className="kind" style={{ color: KIND_COLOR[a.kind] }}>{a.kind}</span>
                  <span>·</span><span>{a.place}</span>
                  {seen[a.id] && <><span>·</span><span>{timeAgo(seen[a.id], now)}</span></>}
                </div>
                {a.fixable && (
                  <div className="acts" onClick={(e) => e.stopPropagation()}>
                    {dispatched.has(a.id) ? <span className="tag">Crew dispatched</span> : <button onClick={() => onDispatch(a)}>Dispatch crew</button>}
                    <button className="fix" onClick={() => onFix(a)}>Mark fixed</button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </aside>
  );
}
