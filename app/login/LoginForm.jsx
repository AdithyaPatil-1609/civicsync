"use client";
import { useState } from "react";
import { ArrowRight, AlertCircle, Radar } from "lucide-react";

export default function LoginForm() {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function call(url, body) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
      window.location.href = "/";
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const submit = (e) => {
    e.preventDefault();
    call(mode === "login" ? "/api/auth/login" : "/api/auth/signup", form);
  };

  return (
    <form className="login-form" onSubmit={submit} noValidate>
      <span className="eyebrow">{mode === "login" ? "Operator sign in" : "Create account"}</span>
      <h2>{mode === "login" ? "Welcome back." : "Join the control room."}</h2>
      <p className="sub">{mode === "login" ? "Sign in to open the live city map." : "Takes ten seconds. No credit card, no catch."}</p>

      {mode === "signup" && (
        <div className="field">
          <input id="name" placeholder=" " value={form.name} onChange={set("name")} autoComplete="name" />
          <label htmlFor="name">Full name</label>
        </div>
      )}
      <div className="field">
        <input id="email" type="email" placeholder=" " value={form.email} onChange={set("email")} autoComplete="email" required />
        <label htmlFor="email">Email</label>
      </div>
      <div className="field">
        <input id="password" type="password" placeholder=" " value={form.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} required />
        <label htmlFor="password">{mode === "login" ? "Password" : "Password (8+ characters)"}</label>
      </div>

      {error && <p className="form-error" role="alert"><AlertCircle size={16} /> {error}</p>}

      <button className="btn-primary" disabled={busy}>
        <span>{busy ? "Opening map…" : mode === "login" ? "Sign in" : "Create account"}</span>
        <span className="arrow"><ArrowRight size={16} /></span>
      </button>

      <div className="divider">or</div>
      <button type="button" className="btn-ghost" disabled={busy} onClick={() => call("/api/auth/demo")}>
        <Radar size={16} /> Enter as demo operator
      </button>

      <p className="switch">
        {mode === "login" ? "New here? " : "Already have an account? "}
        <button type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>
          {mode === "login" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </form>
  );
}
