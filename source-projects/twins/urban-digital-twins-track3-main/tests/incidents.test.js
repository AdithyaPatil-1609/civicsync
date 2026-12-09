import test from "node:test";
import assert from "node:assert/strict";
import {
  parseLimit,
  validateIncidentPayload,
} from "../src/lib/incidents.js";

test("incident validation normalizes mode and uppercase severity", () => {
  const result = validateIncidentPayload({
    mode: " Disaster ",
    zone: "N2",
    severity: "critical",
    description: "Flooding near North Junction",
    aiAdvice: "Evacuate residents by the western corridor.",
    load: "98.7",
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.incident, {
    mode: "disaster",
    zone: "N2",
    severity: "CRITICAL",
    description: "Flooding near North Junction",
    aiAdvice: "Evacuate residents by the western corridor.",
    load: 99,
  });
});

test("incident validation rejects bad enums and invalid load", () => {
  const result = validateIncidentPayload({
    mode: "parks",
    zone: "",
    severity: "urgent",
    description: "",
    load: 120,
  });

  assert.equal(result.valid, false);
  assert.match(result.errors.join("\n"), /mode must be one of/);
  assert.match(result.errors.join("\n"), /severity must be one of/);
  assert.match(result.errors.join("\n"), /zone is required/);
  assert.match(result.errors.join("\n"), /description is required/);
  assert.match(result.errors.join("\n"), /load must be a number between 0 and 100/);
});

test("parseLimit clamps bad and large values", () => {
  assert.equal(parseLimit("5"), 5);
  assert.equal(parseLimit("-1"), 50);
  assert.equal(parseLimit("500"), 100);
});
