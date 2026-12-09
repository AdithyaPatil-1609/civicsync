/**
 * Power supply model (3 tiers):
 *   grid import / generation → 400/220 kV & 220/66 kV receiving stations
 *   → 220 kV and 66 kV lines → 66/11 kV distribution substations → 11 kV feeders → areas.
 * Each substation is split into in→out with its transformer rating as capacity, then
 * Edmonds–Karp max-flow tells us how much each area actually receives. Areas receiving
 * less than they demand are "low current" (brown-out / load-shedding risk).
 */
import { maxFlow } from "./graph.js";

// Typical Bengaluru daily load curve (fraction of evening peak).
const CURVE = [0.62, 0.58, 0.55, 0.54, 0.56, 0.64, 0.76, 0.86, 0.9, 0.88, 0.86, 0.85, 0.86, 0.85, 0.84, 0.83, 0.86, 0.93, 1.0, 1.0, 0.97, 0.9, 0.8, 0.7];
const V11 = 11000, PF = 0.92;
const amps = (mw, v = V11) => Math.round((mw * 1e6) / (Math.sqrt(3) * v * PF));

export function computeGrid(power, { hour = new Date().getHours(), capacityFactor = 1, demandFactor = 1, tripped = new Set() } = {}) {
  const k = CURVE[hour] * demandFactor;
  const areas = power.areas.map((a) => ({ ...a, demand: +(a.demand_mw / 1.18 * k).toFixed(1) }));
  // Build the network; `phase` 1 uses only main lines/feeders (normal dispatch),
  // phase 2 lets tie lines and tie feeders carry whatever is still unmet.
  const build = (phase, used = {}) => {
    const e = [];
    const add = (id, from, to, cap, primary = true) => {
      if (phase === 1 && !primary) return;
      e.push({ id, from, to, capacity: Math.max(0, cap - (used[id] ?? 0)) });
    };
    for (const s of power.substations) {
      if (s.import_mw) add(`IMP>${s.id}`, "SRC", `${s.id}:in`, s.import_mw * capacityFactor);
      add(`XF>${s.id}`, `${s.id}:in`, `${s.id}:out`, s.capacity_mw * capacityFactor);
    }
    for (const l of power.lines) add(l.id, `${l.from}:out`, `${l.to}:in`, tripped.has(l.id) ? 0 : l.capacity_mw, l.primary);
    for (const f of power.feeders) add(f.id, `${f.from}:out`, f.to, feederCap(f), f.main);
    for (const a of areas) add(`A>${a.id}`, a.id, "SINK", a.demand);
    return e;
  };
  const feederCap = (f) => (tripped.has(f.id) ? 0 : f.capacity_mw);
  const f1 = maxFlow(build(1), "SRC", "SINK").flow;
  const f2 = maxFlow(build(2, f1), "SRC", "SINK").flow;
  const flow = { ...f1 };
  for (const [id, v] of Object.entries(f2)) flow[id] = (flow[id] ?? 0) + v;

  const outAreas = areas.map((a) => {
    const delivered = flow[`A>${a.id}`] ?? 0;
    const ratio = a.demand ? delivered / a.demand : 1;
    return { ...a, delivered: +delivered.toFixed(1), ratio: +ratio.toFixed(3), current_A: amps(delivered), status: ratio < 0.7 ? "critical" : ratio < 0.9 ? "low" : "ok" };
  });
  const feeders = power.feeders.map((f) => {
    const fl = flow[f.id] ?? 0;
    const cap = feederCap(f);
    return { ...f, flow: +fl.toFixed(1), utilisation: cap ? fl / cap : 0, tripped: tripped.has(f.id), current_A: amps(fl) };
  });
  const lines = power.lines.map((l) => {
    const fl = flow[l.id] ?? 0;
    return { ...l, flow: +fl.toFixed(1), utilisation: l.capacity_mw ? fl / l.capacity_mw : 0, tripped: tripped.has(l.id), current_A: amps(fl, l.voltage_kv * 1000) };
  });
  const substations = power.substations.map((s) => {
    const load = flow[`XF>${s.id}`] ?? 0;
    const capacity = s.capacity_mw * capacityFactor;
    return {
      ...s, load: +load.toFixed(1), capacity: Math.round(capacity), utilisation: load / capacity,
      fedFrom: power.lines.filter((l) => l.to === s.id).map((l) => l.from),
      feeds: [...power.lines.filter((l) => l.from === s.id).map((l) => l.to), ...power.feeders.filter((f) => f.from === s.id && f.main).map((f) => f.to)],
    };
  });
  const demand = outAreas.reduce((s, a) => s + a.demand, 0);
  const delivered = outAreas.reduce((s, a) => s + a.delivered, 0);
  return { areas: outAreas, feeders, lines, substations, demand, delivered, served: delivered / demand };
}
