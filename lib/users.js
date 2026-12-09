// Tiny local user store (data/users.json) with scrypt-hashed passwords.
// On Vercel the project folder is read-only, so accounts go to /tmp instead. That works,
// but /tmp is wiped whenever the server restarts: sign-ups there are temporary.
// For permanent accounts, swap this file for a real database (e.g. MongoDB Atlas, Vercel Postgres).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import os from "node:os";

const FILE = process.env.VERCEL ? path.join(os.tmpdir(), "civicsync-users.json") : path.join(process.cwd(), "data", "users.json");

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return [];
  }
}
function save(users) {
  try {
    fs.writeFileSync(FILE, JSON.stringify(users, null, 2));
  } catch (e) {
    throw new Error("Sign-up is not available on this server right now. Use the demo operator instead.", { cause: e });
  }
}
function hash(password, salt = crypto.randomBytes(16).toString("hex")) {
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}
function verify(password, stored) {
  const [salt, h] = stored.split(":");
  const a = Buffer.from(h, "hex");
  const b = crypto.scryptSync(password, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const demoEmail = () => (process.env.DEMO_EMAIL || "operator@civicsync.test").toLowerCase();

// The demo operator comes from env vars and is never written to disk.
export function demoUser() {
  return { email: demoEmail(), name: "City Operator", role: "operator" };
}

function safeEqual(a, b) {
  const x = crypto.createHash("sha256").update(a).digest(), y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

export function authenticate(email, password) {
  email = String(email).trim().toLowerCase();
  if (email === demoEmail()) {
    const pw = process.env.DEMO_PASSWORD;
    return pw && safeEqual(String(password), pw) ? demoUser() : null;
  }
  const u = load().find((x) => x.email === email);
  return u && verify(String(password), u.hash) ? u : null;
}

export function register({ name, email, password }) {
  email = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
  if (String(password).length < 8) throw new Error("Password must be at least 8 characters.");
  const users = load();
  if (email === demoEmail() || users.some((x) => x.email === email)) throw new Error("An account with this email already exists.");
  const u = { email, name: String(name || email.split("@")[0]).trim().slice(0, 60), role: "viewer", hash: hash(String(password)) };
  users.push(u);
  save(users);
  return u;
}
