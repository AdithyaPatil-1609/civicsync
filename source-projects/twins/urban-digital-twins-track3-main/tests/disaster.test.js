import test from "node:test";
import assert from "node:assert/strict";
import { cloneGraph } from "../src/lib/graphUtils.js";
import { cityGraph } from "../src/data/cityGraph.js";
import { dijkstra, triggerFlood } from "../src/modes/disaster.js";

test("triggerFlood blocks flooded nodes and every connected edge immutably", () => {
  const original = cloneGraph(cityGraph);
  const flooded = triggerFlood(original, ["N1"]);

  assert.notEqual(flooded, original);
  assert.equal(original.nodes.find((node) => node.id === "N1").isBlocked, false);
  assert.equal(flooded.nodes.find((node) => node.id === "N1").isBlocked, true);

  const connectedEdges = flooded.edges.filter((edge) => edge.from === "N1" || edge.to === "N1");
  assert.ok(connectedEdges.length > 0);
  assert.equal(connectedEdges.every((edge) => edge.isBlocked), true);

  const untouchedEdges = flooded.edges.filter((edge) => edge.from !== "N1" && edge.to !== "N1");
  assert.equal(untouchedEdges.some((edge) => edge.isBlocked), false);
});

test("dijkstra never routes to a flooded destination", () => {
  const flooded = triggerFlood(cloneGraph(cityGraph), ["N2"]);

  assert.deepEqual(dijkstra(flooded, "N1", "N2"), []);
});

test("dijkstra excludes blocked nodes and blocked roads", () => {
  const graph = cloneGraph(cityGraph);
  const edge = graph.edges.find((candidate) => candidate.from === "N1" && candidate.to === "N4");
  edge.isBlocked = true;

  const path = dijkstra(graph, "N1", "N10");
  assert.notDeepEqual(path, ["N1", "N4", "N10"]);
  assert.equal(path.includes("N4") && path[path.indexOf("N4") - 1] === "N1", false);
});
