// Server-side loader for the processed dataset (read once per server process).
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), "data", "processed");
let cached = null;

export function loadCity() {
  if (cached) return cached;
  const read = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
  cached = {
    manifest: read("manifest.json"),
    landmarks: read("landmarks.json"),
    roads: read("roads.json"),
    water: read("water.json"),
    wards: read("wards.json"),
    power: read("power.json"),
  };
  return cached;
}
