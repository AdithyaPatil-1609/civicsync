import { MongoClient } from "mongodb";

const DB_NAME = process.env.MONGODB_DB ?? "urbantwins";
const URI = process.env.MONGODB_URI;

export class MongoConfigurationError extends Error {
  constructor(message = "MONGODB_URI is not configured") {
    super(message);
    this.name = "MongoConfigurationError";
  }
}

function getGlobalCache() {
  if (!globalThis.__urbanTwinsMongo) {
    globalThis.__urbanTwinsMongo = { client: null, promise: null };
  }
  return globalThis.__urbanTwinsMongo;
}

export function isMongoConfigured() {
  return Boolean(URI);
}

export async function getMongoClient({ required = false } = {}) {
  if (!URI) {
    if (required) throw new MongoConfigurationError();
    return null;
  }

  const cache = getGlobalCache();
  if (cache.client) return cache.client;

  if (!cache.promise) {
    const client = new MongoClient(URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    });
    cache.promise = client.connect()
      .then((connectedClient) => {
        cache.client = connectedClient;
        return connectedClient;
      })
      .catch((error) => {
        cache.promise = null;
        throw error;
      });
  }

  return cache.promise;
}

export async function getMongoDb(options) {
  const client = await getMongoClient(options);
  return client ? client.db(DB_NAME) : null;
}
