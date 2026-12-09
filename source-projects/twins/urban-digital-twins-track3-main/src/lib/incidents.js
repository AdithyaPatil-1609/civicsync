export const VALID_MODES = ["traffic", "energy", "water", "disaster"];
export const VALID_SEVERITIES = ["INFO", "WARNING", "CRITICAL"];

const STRING_LIMITS = {
  zone: 120,
  description: 500,
  aiAdvice: 1000,
};

export function normalizeMode(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function normalizeSeverity(value) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function normalizeRequiredString(body, key, errors) {
  const value = typeof body[key] === "string" ? body[key].trim() : "";
  if (!value) {
    errors.push(`${key} is required`);
    return "";
  }
  if (value.length > STRING_LIMITS[key]) {
    errors.push(`${key} must be ${STRING_LIMITS[key]} characters or fewer`);
    return value.slice(0, STRING_LIMITS[key]);
  }
  return value;
}

export function parseLimit(value, fallback = 50, max = 100) {
  const parsed = Number.parseInt(value ?? `${fallback}`, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

export function validateIncidentPayload(body = {}) {
  const errors = [];
  const mode = normalizeMode(body.mode);
  const severity = normalizeSeverity(body.severity);
  const zone = normalizeRequiredString(body, "zone", errors);
  const description = normalizeRequiredString(body, "description", errors);

  if (!VALID_MODES.includes(mode)) {
    errors.push(`mode must be one of ${VALID_MODES.join(", ")}`);
  }

  if (!VALID_SEVERITIES.includes(severity)) {
    errors.push(`severity must be one of ${VALID_SEVERITIES.join(", ")}`);
  }

  let aiAdvice = null;
  if (body.aiAdvice !== undefined && body.aiAdvice !== null) {
    if (typeof body.aiAdvice !== "string") {
      errors.push("aiAdvice must be a string when provided");
    } else {
      aiAdvice = body.aiAdvice.trim().slice(0, STRING_LIMITS.aiAdvice);
    }
  }

  let load;
  if (body.load !== undefined && body.load !== null && body.load !== "") {
    load = Number(body.load);
    if (!Number.isFinite(load) || load < 0 || load > 100) {
      errors.push("load must be a number between 0 and 100");
    } else {
      load = Math.round(load);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    incident: {
      mode,
      zone,
      severity,
      description,
      aiAdvice,
      ...(load === undefined ? {} : { load }),
    },
  };
}

export function createMemoryRateLimiter({ windowMs, maxRequests }) {
  const buckets = new Map();

  return function checkRateLimit(key, now = Date.now()) {
    const bucket = buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: maxRequests - 1, resetAt: now + windowMs };
    }

    if (bucket.count >= maxRequests) {
      return { allowed: false, remaining: 0, resetAt: bucket.resetAt };
    }

    bucket.count += 1;
    return { allowed: true, remaining: maxRequests - bucket.count, resetAt: bucket.resetAt };
  };
}
