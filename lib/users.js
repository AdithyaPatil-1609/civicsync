// Tiny local user store (data/users.json) with scrypt-hashed passwords.
// Swap for a real database (the source projects used MongoDB) when deploying.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const FILE = path.join(process.cwd(), "data", "users.json");

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return [];
  }
}
function save(users) {
  fs.writeFileSync(FILE, JSON.stringify(users, null, 2));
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

export function demoUser() {
  const email = (process.env.DEMO_EMAIL || "operator@civicsync.test").toLowerCase();
  const users = load();
  let u = users.find((x) => x.email === email);
  if (!u) {
    u = { email, name: "City Operator", role: "operator", hash: hash(process.env.DEMO_PASSWORD || crypto.randomUUID()) };
    users.push(u);
    save(users);
  }
  return u;
}

export function authenticate(email, password) {
  demoUser(); // make sure the demo account exists
  const u = load().find((x) => x.email === String(email).trim().toLowerCase());
  return u && verify(String(password), u.hash) ? u : null;
}

export function register({ name, email, password }) {
  email = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
  if (String(password).length < 8) throw new Error("Password must be at least 8 characters.");
  const users = load();
  if (users.some((x) => x.email === email)) throw new Error("An account with this email already exists.");
  const u = { email, name: String(name || email.split("@")[0]).trim().slice(0, 60), role: "viewer", hash: hash(String(password)) };
  users.push(u);
  save(users);
  return u;
}
