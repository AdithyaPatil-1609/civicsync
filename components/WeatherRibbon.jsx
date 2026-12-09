"use client";
import { CloudRain, Zap, Droplets, Construction, Sun, ThermometerSun } from "lucide-react";
import { SCENARIOS, WEATHER_TEXT } from "@/lib/impact";
import { COLORS } from "@/lib/colors";

const SYS = {
  roads: { c: COLORS.poor, Icon: Construction },
  power: { c: COLORS.power, Icon: Zap },
  water: { c: COLORS.water, Icon: Droplets },
  weather: { c: COLORS.weather, Icon: Sun },
};

function HourChart({ hourly, sig, scenario }) {
  if (!hourly?.length) return <svg viewBox="0 0 480 88" />;
  const now = new Date().getHours();
  // In a what-if scenario, shape synthetic rain across the afternoon/evening.
  const rain = hourly.map((h) => (scenario === "live" ? h.precipitation ?? 0 : sig.rainDay * Math.max(0, Math.sin(((h.hour - 12) / 12) * Math.PI)) * 0.16));
  const temps = hourly.map((h) => (scenario === "heat" ? h.temperature + (sig.tempMax - 28) : h.temperature));
  const W = 480, H = 88, top = 8, base = 66;
  const maxR = Math.max(4, ...rain);
  const tMin = Math.min(...temps) - 1, tMax = Math.max(...temps) + 1;
  const x = (i) => (i / (hourly.length - 1)) * W;
  const ty = (t) => base - 4 - ((t - tMin) / (tMax - tMin)) * (base - top - 8);
  const line = temps.map((t, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${ty(t).toFixed(1)}`).join(" ");
  const nowI = hourly.findIndex((h) => h.hour === now);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Hourly rain and temperature today">
      <defs>
        <linearGradient id="tfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5f3dc4" stopOpacity=".16" /><stop offset="1" stopColor="#5f3dc4" stopOpacity="0" /></linearGradient>
      </defs>
      {rain.map((r, i) => {
        const h = (r / maxR) * (base - top - 6);
        return <rect key={i} x={x(i) - 6} y={base - h} width="12" height={Math.max(h, r > 0 ? 2 : 0)} rx="3" fill={COLORS.flood} opacity={i < nowI ? 0.35 : 0.85} />;
      })}
      <path d={`${line} L${W} ${base} L0 ${base} Z`} fill="url(#tfill)" />
      <path d={line} fill="none" stroke={COLORS.weather} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <line x1="0" x2={W} y1={base} y2={base} stroke="rgba(15,23,41,.15)" vectorEffect="non-scaling-stroke" />
      {nowI >= 0 && (
        <g>
          <line x1={x(nowI)} x2={x(nowI)} y1={top - 6} y2={base} stroke="#0f1729" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
          <circle cx={x(nowI)} cy={ty(temps[nowI])} r="4" fill="#fff" stroke={COLORS.weather} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </g>
      )}
      {[0, 6, 12, 18, 23].map((h) => {
        const i = hourly.findIndex((x) => x.hour === h);
        return i >= 0 && <text key={h} x={x(i)} y={H - 4} fontSize="10" fill="#6b7385" textAnchor={h === 0 ? "start" : h === 23 ? "end" : "middle"}>{h === 0 ? "12a" : h === 12 ? "12p" : h > 12 ? `${h - 12}p` : `${h}a`}</text>;
      })}
    </svg>
  );
}

export default function WeatherRibbon({ weather, sig, impacts, scenario, setScenario }) {
  const cur = weather?.current;
  const temp = scenario === "live" ? cur?.temperature : sig.tempNow;
  const code = scenario === "live" ? cur?.code : sig.code;
  const Icon = sig.rainNow > 0.2 || sig.rainDay > 5 ? CloudRain : sig.tempMax >= 33 ? ThermometerSun : Sun;
  return (
    <div className="ribbon">
      <div className="wx-now">
        <div className="temp display">{temp != null ? Math.round(temp) : "–"}<sup>°</sup></div>
        <div className="cond">
          <Icon size={22} color={COLORS.weather} />
          <b>{WEATHER_TEXT[code] ?? "—"}</b>
          <span>{sig.scenario ? `What-if: ${sig.scenario}` : weather?.source === "fallback" ? "Offline estimate" : `Bengaluru · feels ${Math.round(cur?.feelsLike ?? temp ?? 0)}°`}</span>
          <span>Rain today {Math.round(sig.rainDay)} mm · gusts {Math.round(sig.gustMax)} km/h</span>
        </div>
      </div>

      <div className="wx-chart">
        <div className="scen">
          <span className="eyebrow">Weather</span>
          {SCENARIOS.map((s) => (
            <button key={s.id} className={scenario === s.id ? "on" : ""} onClick={() => setScenario(s.id)}>{s.label}</button>
          ))}
        </div>
        <div className="cap"><span><b>Today</b> · rain bars, temperature line</span><span>max {Math.round(sig.tempMax)}° · {Math.round(sig.rainProb)}% rain chance</span></div>
        <HourChart hourly={weather?.hourly} sig={sig} scenario={scenario} />
      </div>

      <div className="impacts-col">
        <div className="eyebrow" style={{ marginBottom: 10 }}>What today&apos;s weather affects</div>
        <div className="impacts">
          {impacts.items.slice(0, 4).map((it, i) => {
            const s = SYS[it.system] ?? SYS.weather;
            return (
              <div key={i} className={`imp ${it.level}`} style={{ "--c": it.level === "critical" ? COLORS.alert : s.c }}>
                <span className="ic"><s.Icon size={13} /></span>
                <div><b>{it.title}</b><span>{it.detail}</span></div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
