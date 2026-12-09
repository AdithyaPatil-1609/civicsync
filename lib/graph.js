/**
 * Graph algorithms — ported from source-projects/twins/src/lib/algorithms.js
 * (Dijkstra for routing, Edmonds–Karp max-flow for the power grid), extended to
 * return per-edge flows so the map can show how much current each feeder carries.
 */

// ─── Dijkstra ─────────────────────────────────────────────────
// adj: { node: [{ to, weight, edgeId }] }
export function dijkstra(adj, source, target) {
  const dist = { [source]: 0 };
  const prev = {};
  const prevEdge = {};
  const visited = new Set();
  const pq = [[0, source]];
  const push = (d, n) => {
    let lo = 0, hi = pq.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pq[mid][0] < d) lo = mid + 1; else hi = mid; }
    pq.splice(lo, 0, [d, n]);
  };
  while (pq.length) {
    const [d, u] = pq.shift();
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === target) break;
    for (const { to: v, weight, edgeId } of adj[u] ?? []) {
      if (visited.has(v) || !Number.isFinite(weight)) continue;
      const alt = d + weight;
      if (alt < (dist[v] ?? Infinity)) { dist[v] = alt; prev[v] = u; prevEdge[v] = edgeId; push(alt, v); }
    }
  }
  if (dist[target] === undefined) return null;
  const path = [], edgeIds = [];
  for (let cur = target; cur !== undefined; cur = prev[cur]) {
    path.unshift(cur);
    if (prevEdge[cur]) edgeIds.unshift(prevEdge[cur]);
  }
  return { path, edgeIds, distance: dist[target] };
}

// ─── Edmonds–Karp max flow ────────────────────────────────────
// edges: [{ id, from, to, capacity }]  → { maxFlow, flow: { edgeId: amount } }
export function maxFlow(edges, source, sink) {
  const cap = new Map();
  const adj = new Map();
  const key = (u, v) => `${u}\u0000${v}`;
  const link = (u, v) => { if (!adj.has(u)) adj.set(u, new Set()); adj.get(u).add(v); };
  for (const e of edges) {
    cap.set(key(e.from, e.to), (cap.get(key(e.from, e.to)) ?? 0) + Math.max(0, e.capacity));
    if (!cap.has(key(e.to, e.from))) cap.set(key(e.to, e.from), 0);
    link(e.from, e.to); link(e.to, e.from);
  }
  let total = 0;
  for (;;) {
    const parent = new Map([[source, null]]);
    const queue = [source];
    while (queue.length && !parent.has(sink)) {
      const u = queue.shift();
      for (const v of adj.get(u) ?? []) {
        if (!parent.has(v) && cap.get(key(u, v)) > 1e-9) { parent.set(v, u); queue.push(v); }
      }
    }
    if (!parent.has(sink)) break;
    let f = Infinity;
    for (let v = sink; parent.get(v) !== null; v = parent.get(v)) f = Math.min(f, cap.get(key(parent.get(v), v)));
    for (let v = sink; parent.get(v) !== null; v = parent.get(v)) {
      const u = parent.get(v);
      cap.set(key(u, v), cap.get(key(u, v)) - f);
      cap.set(key(v, u), cap.get(key(v, u)) + f);
    }
    total += f;
  }
  const flow = {};
  for (const e of edges) flow[e.id] = Math.max(0, e.capacity - cap.get(key(e.from, e.to)));
  return { maxFlow: total, flow };
}
