/**
 * Weather → infrastructure impact model.
 * Turns an Open-Meteo forecast (or a "what-if" rain scenario) into concrete effects:
 * flooded junctions, water-logged / blocked road segments, power derating and
 * feeder-trip risk, and water demand / quality advisories.
 */
import { distToLine } from "./geo.js";

const THUNDER = new Set([95, 96, 99]);

export const WEATHER_TEXT = {
  0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Rime fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
  66: "Freezing rain", 67: "Freezing rain", 71: "Snow", 73: "Snow", 75: "Snow", 80: "Rain showers",
  81: "Heavy showers", 82: "Violent showers", 95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Severe thunderstorm",
};

export const SCENARIOS = [
  { id: "live", label: "Live forecast" },
  { id: "light", label: "Light rain", rainDay: 24, gust: 28 },
  { id: "heavy", label: "Heavy rain", rainDay: 48, gust: 42, thunder: true },
  { id: "cloudburst", label: "Cloudburst", rainDay: 95, gust: 58, thunder: true },
  { id: "heat", label: "Heatwave", rainDay: 0, gust: 18, temp: 38 },
];

export function signalsFrom(weather, scenarioId = "live") {
  const now = new Date();
  const h = now.getHours();
  const hourly = weather?.hourly ?? [];
  const ahead = hourly.filter((x) => x.hour >= h).slice(0, 12);
  const base = {
    tempNow: weather?.current?.temperature ?? 24,
    tempMax: weather?.daily?.[0]?.tempMax ?? 28,
    rainNow: weather?.current?.precipitation ?? 0,
    rainMaxHour: Math.max(0, ...ahead.map((x) => x.precipitation ?? 0)),
    rainDay: weather?.daily?.[0]?.precipSum ?? 0,
    rainProb: weather?.daily?.[0]?.precipProbMax ?? 0,
    gustMax: Math.max(weather?.current?.gusts ?? 0, ...ahead.map((x) => x.gusts ?? 0)),
    thunder: THUNDER.has(weather?.current?.code) || ahead.some((x) => THUNDER.has(x.code)),
    code: weather?.current?.code ?? 1,
  };
  const sc = SCENARIOS.find((s) => s.id === scenarioId);
  if (!sc || sc.id === "live") return { ...base, scenario: null };
  return {
    ...base,
    rainDay: sc.rainDay,
    rainMaxHour: sc.rainDay * 0.35,
    rainNow: sc.rainDay * 0.2,
    rainProb: sc.rainDay > 0 ? 95 : 5,
    gustMax: sc.gust,
    thunder: !!sc.thunder,
    tempMax: sc.temp ?? Math.min(base.tempMax, sc.rainDay > 20 ? 25 : base.tempMax),
    tempNow: sc.temp ?? Math.min(base.tempNow, sc.rainDay > 20 ? 22 : base.tempNow),
    code: sc.thunder ? 95 : sc.rainDay > 30 ? 65 : sc.rainDay > 0 ? 61 : 0,
    scenario: sc.label,
  };
}

export function computeImpacts(sig, { landmarks, roads, power }) {
  const rain = Math.min(1, Math.max(sig.rainMaxHour / 25, sig.rainDay / 100));
  const items = [];

  // Flooding at known water-logging junctions
  const floodSpots = landmarks
    .map((l) => ({ id: l.id, name: l.name, lat: l.lat, lng: l.lng, severity: Math.min(1, l.floodProne * rain * 1.35) }))
    .filter((s) => s.severity >= 0.24)
    .map((s) => ({ ...s, radius: Math.round(300 + s.severity * 600) }))
    .sort((a, b) => b.severity - a.severity);

  const blocked = new Set();
  const waterlogged = new Set();
  if (floodSpots.length) {
    for (const seg of roads.segments) {
      for (const s of floodSpots) {
        const d = distToLine([s.lat, s.lng], seg.geometry);
        if (d > s.radius) continue;
        if (s.severity >= 0.62 && seg.flood_risk >= 0.6 && d < 320) blocked.add(seg.id);
        else if (d < s.radius * 0.8) waterlogged.add(seg.id);
        break;
      }
    }
  }
  const severe = floodSpots.filter((s) => s.severity >= 0.62);
  if (floodSpots.length) {
    items.push({
      system: "roads", level: severe.length ? "critical" : "warning",
      title: severe.length ? `${severe.length} junction${severe.length > 1 ? "s" : ""} likely to flood` : `Water-logging possible at ${floodSpots.length} spot${floodSpots.length > 1 ? "s" : ""}`,
      detail: `${floodSpots.slice(0, 3).map((s) => s.name).join(", ")}${floodSpots.length > 3 ? "…" : ""} · ${blocked.size} road stretches closed, ${waterlogged.size} slow`,
    });
  }

  const poorKm = roads.segments.filter((s) => s.band === "poor" || s.band === "critical").reduce((a, s) => a + s.length_m, 0) / 1000;
  if (rain > 0.15) {
    items.push({ system: "roads", level: "warning", title: "New potholes expected", detail: `Rain on ${Math.round(poorKm)} km of already-poor road surface accelerates damage` });
  }

  // Power
  let capacityFactor = 1, tripRisk = 0.02;
  if (sig.thunder) { capacityFactor = 0.86; tripRisk = 0.22; items.push({ system: "power", level: "critical", title: "Lightning risk to substations", detail: "Expect protective trips; capacity derated ~14% across the grid" }); }
  if (sig.gustMax >= 35) { tripRisk += 0.12; items.push({ system: "power", level: "warning", title: `Gusts up to ${Math.round(sig.gustMax)} km/h`, detail: "Tree-fall risk on overhead 11 kV feeders" }); }
  if (rain > 0.5) tripRisk += 0.08;
  const hotDemand = Math.max(0, sig.tempMax - 30) * 0.035;
  if (hotDemand > 0) items.push({ system: "power", level: hotDemand > 0.15 ? "critical" : "warning", title: `Cooling load +${Math.round(hotDemand * 100)}%`, detail: `Max ${Math.round(sig.tempMax)}°C pushes evening peak demand up` });

  // Water
  const waterDemand = 1 + Math.max(0, sig.tempMax - 29) * 0.025 - rain * 0.08;
  if (sig.tempMax >= 31) items.push({ system: "water", level: "warning", title: `Water demand +${Math.round((waterDemand - 1) * 100)}%`, detail: "Low-pressure risk at tail-end wards in the evening" });
  if (rain > 0.45) items.push({ system: "water", level: "warning", title: "Contamination advisory", detail: "Storm-water ingress risk in low-lying mains; boil-water notice for flood spots" });

  if (!items.length) items.push({ system: "weather", level: "ok", title: "No weather impact expected", detail: "Conditions are benign for roads, water and power today" });

  return {
    rain,
    floodSpots,
    blocked,
    waterlogged,
    power: { capacityFactor, tripRisk: Math.min(0.6, tripRisk), demandFactor: 1 + hotDemand },
    water: { demandFactor: waterDemand },
    roadFactor: 1 + rain * 0.45,
    items: items.sort((a, b) => rank(a.level) - rank(b.level)),
  };
}
const rank = (l) => ({ critical: 0, warning: 1, info: 2, ok: 3 })[l] ?? 4;
