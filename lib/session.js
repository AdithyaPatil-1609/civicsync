// Signed session cookies using Web Crypto (works in proxy + route handlers).
export const SESSION_COOKIE = "cs_session";
const WEEK = 7 * 24 * 3600 * 1000;
const enc = new TextEncoder();

function secret() {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  // Never run a public deployment on a known secret: anyone could forge a login cookie.
  if (process.env.VERCEL_ENV === "production") throw new Error("AUTH_SECRET is not set. Add it in Vercel → Settings → Environment Variables, then redeploy.");
  return "civicsync-dev-secret-change-me";
}
function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(str) {
  const s = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
async function hmacKey() {
  return crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createSession(user) {
  const body = b64url(enc.encode(JSON.stringify({ email: user.email, name: user.name, exp: Date.now() + WEEK })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

export async function readSession(token) {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.NODE_ENV === "production",
  maxAge: WEEK / 1000,
};
