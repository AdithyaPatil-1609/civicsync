/**
 * Google Maps basemap via the official Google Map Tiles API.
 * Set GOOGLE_MAPS_API_KEY in .env.local (enable "Map Tiles API" for the key in Google Cloud).
 * Without a key the map falls back to Esri World Street Map.
 */
import { NextResponse } from "next/server";

const sessions = {};

export async function GET(req) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  const type = new URL(req.url).searchParams.get("type") === "satellite" ? "satellite" : "roadmap";
  if (!key) return NextResponse.json({ provider: "esri" });
  const s = sessions[type];
  if (s && s.expiry * 1000 > Date.now() + 3600e3) return NextResponse.json(s.payload);
  try {
    const res = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mapType: type, language: "en-IN", region: "IN", ...(type === "satellite" ? { layerTypes: ["layerRoadmap"] } : {}) }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error?.message || `HTTP ${res.status}`);
    const payload = {
      provider: "google",
      url: `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${j.session}&key=${key}`,
      attribution: `Map data &copy;${new Date().getFullYear()} Google`,
      maxNativeZoom: 21,
    };
    sessions[type] = { expiry: Number(j.expiry), payload };
    return NextResponse.json(payload);
  } catch (e) {
    return NextResponse.json({ provider: "esri", error: String(e.message || e) });
  }
}
