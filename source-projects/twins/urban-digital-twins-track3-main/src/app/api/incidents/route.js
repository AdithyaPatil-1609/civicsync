/**
 * GET    /api/incidents?mode=traffic&limit=50
 * POST   /api/incidents
 * DELETE /api/incidents
 */

import { getMongoDb, isMongoConfigured } from "@/lib/mongodb";
import {
  createMemoryRateLimiter,
  normalizeMode,
  parseLimit,
  validateIncidentPayload,
  VALID_MODES,
} from "@/lib/incidents";

const COLLECTION = "incidents";

const memoryStore = globalThis.__urbanTwinsIncidentStore ?? [];
globalThis.__urbanTwinsIncidentStore = memoryStore;

const checkRateLimit = createMemoryRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
});

function jsonError(error, status, details) {
  return Response.json({ error, ...(details ? { details } : {}) }, { status });
}

function getClientKey(request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")
    || "local";
}

function enforceRateLimit(request) {
  const result = checkRateLimit(getClientKey(request));
  if (result.allowed) return null;
  return Response.json(
    { error: "Too many incident requests. Please retry shortly." },
    {
      status: 429,
      headers: { "Retry-After": Math.ceil((result.resetAt - Date.now()) / 1000).toString() },
    }
  );
}

async function getIncidentCollection() {
  if (!isMongoConfigured()) return null;
  const db = await getMongoDb({ required: true });
  return db.collection(COLLECTION);
}

export async function GET(request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const mode = normalizeMode(searchParams.get("mode"));
  const limit = parseLimit(searchParams.get("limit"));

  if (mode && !VALID_MODES.includes(mode)) {
    return jsonError(`Invalid mode: ${mode}`, 400);
  }

  try {
    const collection = await getIncidentCollection();

    if (!collection) {
      const filtered = mode ? memoryStore.filter((incident) => incident.mode === mode) : memoryStore;
      return Response.json({ incidents: filtered.slice(-limit).reverse(), source: "memory" });
    }

    const docs = await collection
      .find(mode ? { mode } : {})
      .sort({ timestamp: -1 })
      .limit(limit)
      .toArray();

    return Response.json({ incidents: docs, source: "mongodb" });
  } catch (error) {
    console.error("[/api/incidents GET]", error);
    return jsonError("Failed to load incidents", 500);
  }
}

export async function POST(request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON", 400);
  }

  const validation = validateIncidentPayload(body);
  if (!validation.valid) {
    return jsonError("Invalid incident payload", 400, validation.errors);
  }

  const incident = {
    ...validation.incident,
    timestamp: new Date().toISOString(),
  };

  try {
    const collection = await getIncidentCollection();

    if (!collection) {
      const saved = { ...incident, _id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` };
      memoryStore.push(saved);
      if (memoryStore.length > 200) memoryStore.splice(0, memoryStore.length - 200);
      return Response.json({ incident: saved, source: "memory" }, { status: 201 });
    }

    const result = await collection.insertOne(incident);
    return Response.json(
      { incident: { ...incident, _id: result.insertedId }, source: "mongodb" },
      { status: 201 }
    );
  } catch (error) {
    console.error("[/api/incidents POST]", error);
    return jsonError("Failed to create incident", 500);
  }
}

export async function DELETE(request) {
  const limited = enforceRateLimit(request);
  if (limited) return limited;

  try {
    const collection = await getIncidentCollection();

    if (!collection) {
      const deletedCount = memoryStore.length;
      memoryStore.splice(0, memoryStore.length);
      return Response.json({ ok: true, deletedCount, source: "memory" });
    }

    const result = await collection.deleteMany({});
    return Response.json({ ok: true, deletedCount: result.deletedCount, source: "mongodb" });
  } catch (error) {
    console.error("[/api/incidents DELETE]", error);
    return jsonError("Failed to clear incidents", 500);
  }
}
