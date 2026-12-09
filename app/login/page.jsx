import fs from "node:fs";
import path from "node:path";
import Logo from "@/components/Logo";
import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in · CivicSync" };

function manifest() {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/processed/manifest.json"), "utf8")).counts;
  } catch {
    return null;
  }
}

function CityArt() {
  const route = "M80 690 C 180 640, 210 560, 300 540 S 430 470, 470 380 S 560 250, 690 230 S 820 150, 860 90";
  const water = "M-20 300 C 120 320, 200 260, 320 300 S 520 420, 640 400 S 820 330, 940 360";
  const power = "M120 120 L 260 210 L 360 160 L 500 250 L 610 180 L 760 300 L 900 260";
  return (
    <svg className="city" viewBox="0 0 900 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="blocks" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)">
          <path d="M0 0 H60 M0 0 V60" stroke="rgba(15,23,41,0.07)" strokeWidth="1" />
        </pattern>
        <radialGradient id="flood" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#1c7ed6" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#1c7ed6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="900" height="800" fill="url(#blocks)" />
      {/* secondary streets */}
      {["M0 460 C 200 430, 380 520, 900 470", "M0 610 C 260 560, 520 640, 900 600", "M210 0 C 230 260, 160 520, 250 800", "M600 0 C 560 240, 690 520, 620 800", "M0 200 C 300 160, 520 120, 900 150"].map((d) => (
        <path key={d} d={d} fill="none" stroke="rgba(15,23,41,0.12)" strokeWidth="6" strokeLinecap="round" />
      ))}
      {/* flood */}
      <circle cx="470" cy="380" r="120" fill="url(#flood)" />
      {[0, 1, 2].map((i) => (
        <circle key={i} cx="470" cy="380" r="40" fill="none" stroke="#1c7ed6" strokeOpacity="0.5" strokeWidth="1.5"
          style={{ transformOrigin: "470px 380px", animation: `pulse-ring 3.6s ${i * 1.2}s infinite ease-out` }} />
      ))}
      {/* water main */}
      <path d={water} fill="none" stroke="#0b9e8e" strokeWidth="5" strokeLinecap="round" opacity="0.35" />
      <path d={water} fill="none" stroke="#0b9e8e" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 16" style={{ animation: "dash 6s linear infinite" }} />
      {/* power */}
      <path d={power} fill="none" stroke="#f08c00" strokeWidth="2.5" strokeDasharray="10 8" style={{ animation: "dash 10s linear infinite" }} />
      {[[120, 120], [360, 160], [610, 180], [900, 260]].map(([x, y]) => (
        <rect key={x} x={x - 7} y={y - 7} width="14" height="14" rx="3" fill="#fff" stroke="#f08c00" strokeWidth="2.5" />
      ))}
      <circle cx="500" cy="250" r="34" fill="#f08c00" opacity="0.12" style={{ animation: "blink 2.4s infinite" }} />
      {/* route */}
      <path d={route} fill="none" stroke="#3b28cc" strokeOpacity="0.18" strokeWidth="18" strokeLinecap="round" />
      <path d={route} fill="none" stroke="#3b28cc" strokeWidth="6" strokeLinecap="round" strokeDasharray="1200" style={{ "--len": 1200, animation: "draw 3.2s 0.3s both cubic-bezier(.6,0,.2,1)" }} />
      <circle r="9" fill="#fff" stroke="#3b28cc" strokeWidth="4">
        <animateMotion dur="7s" repeatCount="indefinite" path={route} />
      </circle>
      <circle cx="80" cy="690" r="10" fill="#3b28cc" />
      <circle cx="860" cy="90" r="10" fill="#fff" stroke="#3b28cc" strokeWidth="4" />
      {/* pipe burst */}
      <g transform="translate(640 400)">
        <circle r="14" fill="#e5383b" opacity="0.25" style={{ animation: "pulse-ring 1.8s infinite ease-out", transformOrigin: "0 0" }} />
        <circle r="8" fill="#e5383b" />
      </g>
      {/* callouts */}
      <g fontFamily="var(--font-body)" fontSize="13" fill="#0f1729">
        <g transform="translate(662 396)"><text x="10" y="4" fontWeight="600">Pipe burst</text><text x="10" y="21" fill="#6b7385">Koramangala main · 2 min ago</text></g>
        <g transform="translate(486 448)"><text x="0" y="4" fontWeight="600" fill="#1c7ed6">Water-logged</text><text x="0" y="21" fill="#6b7385">Silk Board Jn · rerouting</text></g>
        <g transform="translate(520 270)"><text x="0" y="4" fontWeight="600" fill="#b35f00">Low current</text><text x="0" y="21" fill="#6b7385">Hebbal feeder at 71%</text></g>
      </g>
    </svg>
  );
}

export default function LoginPage() {
  const c = manifest();
  return (
    <main className="login">
      <section className="login-art">
        <CityArt />
        <a className="brand" href="/login"><Logo /> CivicSync</a>
        <div className="login-copy">
          <span className="eyebrow">Bengaluru · city twin</span>
          <h1>Every road, pipe and wire. <em>One living map.</em></h1>
          <p>Find the fastest safe route, spot pipe bursts and low-current areas the moment they happen, and see what today&apos;s weather will hit next.</p>
          {c && (
            <div className="login-stats">
              <div><b>{c.road_km} km</b><span>real streets mapped</span></div>
              <div><b>{c.ward_hourly_rows.toLocaleString("en-IN")}</b><span>hourly water readings</span></div>
              <div><b>{c.feeders}</b><span>power feeders</span></div>
            </div>
          )}
        </div>
      </section>
      <section className="login-form-wrap">
        <LoginForm />
      </section>
    </main>
  );
}
