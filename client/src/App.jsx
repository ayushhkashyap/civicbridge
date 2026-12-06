// CivicBridge AI - frontend (v5: secure citizen login)
// Officer login, department view, photo proof, escalation, citizen's language,
// CSC/panchayat operator mode, analytics.
// Put this in: client/src/App.jsx
import { useEffect, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";

// Server address: from VITE_API_URL when online, localhost while developing
const API = import.meta.env.VITE_API_URL || "http://localhost:5000";
const URGENCY_SCORE = { high: 3, medium: 2, low: 1 };
const URGENCY_COLOR = { high: "#D9342B", medium: "#E08A00", low: "#2E8B3E" };
const CATEGORIES = ["garbage", "road", "streetlight", "water", "drainage", "other"];
const CHANNEL_LABEL = { app: "App", operator: "CSC/Panchayat", sms: "SMS" };
const LANGS = [
  { code: "kn-IN", label: "ಕನ್ನಡ" },
  { code: "hi-IN", label: "हिन्दी" },
  { code: "ta-IN", label: "தமிழ்" },
  { code: "te-IN", label: "తెలుగు" },
  { code: "en-IN", label: "English" },
];

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function BridgeLogo() {
  return (
    <svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true" className="logo">
      <circle cx="24" cy="24" r="23" fill="#F4A62A" />
      <path d="M7 31 Q24 9 41 31" fill="none" stroke="#241A4A" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M6 31h36M15 31v-8M24 31v-12M33 31v-8" stroke="#241A4A" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M10 36h28" stroke="#241A4A" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 3" />
    </svg>
  );
}

/* Illustrated town skyline for the hero: temple gopura, buildings, street lights, trees, road */
function Skyline() {
  const windows = [];
  const near = [
    [40, 120, 70, 100], [125, 95, 55, 125], [195, 135, 80, 85], [520, 110, 65, 110],
    [600, 140, 90, 80], [705, 100, 60, 120], [880, 125, 75, 95], [970, 105, 60, 115], [1045, 140, 95, 80],
  ];
  near.forEach(([x, y, w, h], i) => {
    for (let wy = y + 14; wy < y + h - 18; wy += 22) {
      for (let wx = x + 10; wx < x + w - 12; wx += 18) {
        if ((wx + wy + i) % 3 !== 0) windows.push([wx, wy]);
      }
    }
  });
  return (
    <svg className="skyline" viewBox="0 0 1200 240" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <circle cx="1010" cy="140" r="42" fill="#F4A62A" opacity="0.9" />
      <circle cx="1010" cy="140" r="64" fill="#F4A62A" opacity="0.12" />
      {/* far buildings */}
      <g fill="#FFFFFF" opacity="0.08">
        <rect x="0" y="130" width="90" height="110" /><rect x="260" y="105" width="70" height="135" />
        <rect x="430" y="125" width="80" height="115" /><rect x="770" y="115" width="95" height="125" />
        <rect x="1110" y="120" width="90" height="120" />
      </g>
      {/* temple gopura */}
      <g fill="#FFFFFF" opacity="0.16">
        <polygon points="330,220 430,220 418,186 342,186" />
        <polygon points="344,186 416,186 405,154 355,154" />
        <polygon points="357,154 403,154 394,124 366,124" />
        <polygon points="368,124 392,124 386,98 374,98" />
        <rect x="376" y="84" width="8" height="14" rx="3" />
      </g>
      {/* near buildings */}
      <g fill="#1A1242">
        {near.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx="3" />)}
      </g>
      <g fill="#F4A62A" opacity="0.85">
        {windows.map(([x, y], i) => <rect key={i} x={x} y={y} width="7" height="9" rx="1" />)}
      </g>
      {/* trees */}
      <g fill="#2FA36B">
        <circle cx="295" cy="200" r="20" /><circle cx="470" cy="196" r="24" /><circle cx="830" cy="200" r="20" /><circle cx="1180" cy="198" r="22" />
      </g>
      <g fill="#1F7A4F">
        <rect x="292" y="205" width="6" height="18" /><rect x="467" y="205" width="6" height="18" /><rect x="827" y="205" width="6" height="18" /><rect x="1177" y="205" width="6" height="18" />
      </g>
      {/* street lights */}
      <g stroke="#CFC8E6" strokeWidth="3" fill="none" strokeLinecap="round">
        <path d="M110 222 V168 Q110 160 120 160 H128" /><path d="M660 222 V168 Q660 160 670 160 H678" /><path d="M940 222 V168 Q940 160 950 160 H958" />
      </g>
      <g fill="#FFD27A">
        <circle cx="130" cy="163" r="5" /><circle cx="680" cy="163" r="5" /><circle cx="960" cy="163" r="5" />
      </g>
      <g fill="#FFD27A" opacity="0.18">
        <circle cx="130" cy="163" r="16" /><circle cx="680" cy="163" r="16" /><circle cx="960" cy="163" r="16" />
      </g>
      {/* road */}
      <rect x="0" y="220" width="1200" height="20" fill="#120C33" />
      <line x1="0" y1="230" x2="1200" y2="230" stroke="#F4A62A" strokeWidth="3" strokeDasharray="22 18" />
    </svg>
  );
}

/* Small line icons for the "how it works" strip */
function StepIcon({ kind }) {
  const paths = {
    speak: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M6 11a6 6 0 0 0 12 0M12 17v4" /></>,
    route: <><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H14a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h5.5" /></>,
    track: <><path d="M4 12.5l5 5L20 6.5" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[kind]}
    </svg>
  );
}

// Remember the logged-in citizen in this browser (token expires after 7 days on the server)
function loadUser() {
  try {
    return JSON.parse(localStorage.getItem("cb_user")) || null;
  } catch {
    return null;
  }
}
function saveUser(user) {
  try {
    if (user) localStorage.setItem("cb_user", JSON.stringify(user));
    else localStorage.removeItem("cb_user");
  } catch {
    /* private mode: stay logged in for this visit only */
  }
}

export default function App() {
  const [page, setPage] = useState("report");
  const [user, setUser] = useState(loadUser);
  const tabs = [
    ["report", "Report a problem"],
    ["track", "Track"],
    ["help", "Help"],
    ["admin", "Officer"],
  ];

  function login(u) {
    saveUser(u);
    setUser(u);
    setPage("report");
  }
  function logout() {
    saveUser(null);
    setUser(null);
    setPage("report");
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <BridgeLogo />
          <div>
            <h1>CivicBridge AI</h1>
            <p>Report. Route. Resolve.</p>
          </div>
        </div>
        <div className="topright">
          {user ? (
            <>
              <nav aria-label="Main">
                {tabs.map(([key, label]) => (
                  <button key={key} className={page === key ? "active" : ""} onClick={() => setPage(key)}>{label}</button>
                ))}
              </nav>
              <div className="account">
                <span className="avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
                <span className="account-name">{user.name.split(" ")[0]}</span>
                <button className="linkbtn" onClick={logout}>Log out</button>
              </div>
            </>
          ) : page === "admin" ? (
            <button className="loginbtn" onClick={() => setPage("login")}>Citizen login</button>
          ) : (
            <button className="loginbtn" onClick={() => setPage("admin")}>Officer login</button>
          )}
        </div>
      </header>
      <main>
        {!user && page !== "admin" ? (
          // Nothing works without an account: show only login / sign up
          <AuthPage onDone={login} />
        ) : (
          <>
            {page === "report" && <ReportPage user={user} onLogin={() => setPage("login")} onExpired={logout} />}
            {page === "track" && <TrackPage user={user} onExpired={logout} />}
            {page === "help" && <HelpPage onGo={setPage} />}
            {page === "admin" && <OfficerPage />}
          </>
        )}
      </main>
      <footer className="foot">
        Built by Team 404 Not Founders, Moodlakatte Institute of Technology
      </footer>
    </div>
  );
}

/* ---------------- Login / create account ---------------- */
function AuthPage({ onDone }) {
  const [mode, setMode] = useState("login"); // "login" or "register"
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const strong = password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);

  function switchMode(m) {
    setMode(m);
    setError("");
    setPassword("");
    setConfirm("");
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    const digits = phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    if (mode === "register" && name.trim().length < 2) return setError("Enter your name.");
    if (!/^[6-9]\d{9}$/.test(digits)) return setError("Enter a valid 10-digit mobile number.");
    if (!password) return setError("Enter your password.");
    if (mode === "register") {
      if (!strong) return setError("Use at least 8 characters, with letters and numbers.");
      if (password !== confirm) return setError("The two passwords don’t match.");
    }
    setBusy(true);
    try {
      const res = await fetch(`${API}/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone: digits, password }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Something went wrong.");
      else onDone(data);
    } catch {
      setError("Could not connect. Check that the server is running.");
    }
    setBusy(false);
  }

  return (
    <section className="auth">
      <div className="auth-side">
        <BridgeLogo />
        <h2>Welcome to CivicBridge AI</h2>
        <p className="auth-intro">Log in or create a free account to report and track civic problems.</p>
        <ul>
          <li>Report problems in your own language</li>
          <li>See all your complaints in one place</li>
          <li>Only officials can see your phone number</li>
        </ul>
        <p className="auth-lock">🔒 Passwords are securely hashed, never stored as plain text.</p>
      </div>

      <div className="auth-form">
        <div className="seg" role="tablist" aria-label="Log in or create account">
          <button role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => switchMode("login")}>Log in</button>
          <button role="tab" aria-selected={mode === "register"} className={mode === "register" ? "on" : ""} onClick={() => switchMode("register")}>Create account</button>
        </div>

        <form onSubmit={submit}>
          {mode === "register" && (
            <label>Full name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name" autoComplete="name" />
            </label>
          )}
          <label>Mobile number
            <div className="phonebox">
              <span>+91</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" inputMode="tel" autoComplete="tel" maxLength={14} />
            </div>
          </label>
          <label>Password
            <div className="pwbox">
              <input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "At least 8 characters" : "Your password"}
                autoComplete={mode === "register" ? "new-password" : "current-password"} />
              <button type="button" className="linkbtn" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button>
            </div>
          </label>
          {mode === "register" && (
            <>
              <p className={strong ? "pwhint good" : "pwhint"}>{strong ? "✓ Strong enough" : "Use 8+ characters with letters and numbers"}</p>
              <label>Confirm password
                <input type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type it again" autoComplete="new-password" />
              </label>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="send" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>

        <p className="muted switch-line">
          {mode === "login" ? "New here? " : "Already have an account? "}
          <button className="linkbtn" onClick={() => switchMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "Create an account" : "Log in"}
          </button>
        </p>
      </div>
    </section>
  );
}

/* ---------------- 1. Citizen / operator: report a complaint ---------------- */
function ReportPage({ user, onLogin, onExpired }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("");
  const [lang, setLang] = useState("kn-IN");
  const [photo, setPhoto] = useState(null);
  const [operator, setOperator] = useState(false);
  const [location, setLocation] = useState(null);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setLocation(null)
    );
  }, []);

  function startVoice() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input works in Chrome or Edge. Type your complaint instead.");
      return;
    }
    setError("");
    const rec = new SpeechRecognition();
    rec.lang = lang;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (e) => {
      const spoken = e.results[0][0].transcript;
      setText((prev) => (prev ? prev + " " : "") + spoken);
    };
    rec.start();
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    setResult(null);
    if (!text.trim() && !photo) {
      setError("Describe the problem or add a photo, then send.");
      return;
    }
    if (operator && !phone.trim()) {
      setError("Enter the citizen's phone number so they get updates.");
      return;
    }
    setLoading(true);
    try {
      const form = new FormData();
      form.append("name", name);
      form.append("phone", phone);
      form.append("text", text);
      form.append("channel", operator ? "operator" : "app");
      if (location) {
        form.append("lat", location.lat);
        form.append("lng", location.lng);
      }
      if (photo) form.append("photo", photo);

      const res = await fetch(`${API}/api/complaints`, {
        method: "POST",
        headers: { Authorization: `Bearer ${user.token}` },
        body: form,
      });
      const data = await res.json();
      if (res.status === 401) {
        onExpired();
        throw new Error("Your login has expired. Log in again");
      }
      if (!res.ok) throw new Error(data.error || "Could not send the complaint");
      setResult(data);
      setText("");
      setPhoto(null);
    } catch (err) {
      setError(err.message + ". Check that the server is running.");
    }
    setLoading(false);
  }

  return (
    <>
      <div className="hero-band">
        <div className="hero">
          <h2>What needs fixing near you?</h2>
          <p>Tell us in your own language. We send it to the right department and keep you updated.</p>

          <div className="langs" role="group" aria-label="Language you will speak">
            {LANGS.map((l) => (
              <button key={l.code} type="button" className={lang === l.code ? "chip on" : "chip"} aria-pressed={lang === l.code} onClick={() => setLang(l.code)}>
                {l.label}
              </button>
            ))}
          </div>

          <button type="button" className={listening ? "mic live" : "mic"} onClick={startVoice} aria-label="Speak your complaint">
            <MicIcon />
          </button>
          <p className="mic-hint" aria-live="polite">{listening ? "Listening… speak now" : "Tap to speak"}</p>
        </div>
        <Skyline />
      </div>

      <ol className="how">
        <li><span className="how-icon"><StepIcon kind="speak" /></span><b>Speak or type</b><span>In Kannada, Hindi, Tamil, Telugu or English, with a photo if you like.</span></li>
        <li><span className="how-icon"><StepIcon kind="route" /></span><b>AI routes it</b><span>It finds the problem and the department responsible.</span></li>
        <li><span className="how-icon"><StepIcon kind="track" /></span><b>Track until fixed</b><span>Get updates in your language and confirm the fix.</span></li>
      </ol>

    <section className="report">
      {!user ? (
        <div className="sheet locked">
          <h3>Log in to send your complaint</h3>
          <p className="muted">A free account keeps your complaints private and lets you see them all in one place.</p>
          <button className="send" onClick={onLogin}>Log in or create an account</button>
        </div>
      ) : (
      <form className="sheet" onSubmit={submit}>
        <label>Your complaint
          <textarea rows="4" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type it here: what is the problem and where? e.g. Pothole on the main road near the bus stand" />
        </label>

        <div className="row">
          <label className="drop">
            <span>{photo ? `📷 ${photo.name}` : "📷 Add a photo (optional)"}</span>
            <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files[0] || null)} />
          </label>
          <span className={location ? "pill ok-pill" : "pill"}>
            {location ? "📍 Location added" : "📍 Allow location in the browser"}
          </span>
        </div>

        {operator ? (
          <div className="row">
            <label>Citizen's name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter name" />
            </label>
            <label>Citizen's phone (for updates)
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile number" inputMode="tel" />
            </label>
          </div>
        ) : (
          <p className="whoami">Reporting as <b>{user.name}</b> · updates go to +91 {user.phone.slice(0, 2)}••••••{user.phone.slice(-2)}</p>
        )}

        <label className="switch">
          <input type="checkbox" checked={operator} onChange={(e) => setOperator(e.target.checked)} />
          <span>I am a CSC or panchayat operator reporting for a citizen without a smartphone</span>
        </label>

        {error && <p className="error">{error}</p>}
        <button type="submit" className="send" disabled={loading}>{loading ? "Reading your complaint…" : "Send complaint"}</button>
      </form>
      )}

      {result && (
        <div className={result.duplicate ? "ticket dup" : "ticket"}>
          <div className="ticket-main">
            <p className="ticket-title">{result.duplicate ? "Already reported nearby. Your report was added to it." : "Complaint registered"}</p>
            <p className="ticket-summary">{result.summary}</p>
            <dl>
              <div><dt>Category</dt><dd>{result.category}</dd></div>
              <div><dt>Urgency</dt><dd className={"urg-" + result.urgency}>{result.urgency}</dd></div>
              <div><dt>Sent to</dt><dd>{result.department}</dd></div>
              {result.duplicate && <div><dt>Reports</dt><dd>{result.reportCount} citizens</dd></div>}
            </dl>
            {result.reply && <p className="localmsg">💬 {result.reply}</p>}
          </div>
          <div className="ticket-stub">
            <span>Complaint ID</span>
            <b>{result.complaintId}</b>
            <span>Use it in Track</span>
          </div>
        </div>
      )}
    </section>
    </>
  );
}

/* ---------------- 2. Citizen: track a complaint + feedback ---------------- */
function TrackPage({ user, onExpired }) {
  const [id, setId] = useState("");
  const [complaint, setComplaint] = useState(null);
  const [mine, setMine] = useState([]);
  const [error, setError] = useState("");
  const steps = ["Submitted", "In Progress", "Resolved"];

  // Logged-in citizens see their own complaints
  useEffect(() => {
    if (!user) return;
    fetch(`${API}/api/my/complaints`, { headers: { Authorization: `Bearer ${user.token}` } })
      .then((r) => {
        if (r.status === 401) onExpired();
        return r.ok ? r.json() : [];
      })
      .then(setMine)
      .catch(() => setMine([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function track(e, picked) {
    e?.preventDefault();
    setError("");
    setComplaint(null);
    const wanted = (picked || id).trim().toUpperCase();
    if (picked) setId(picked);
    if (!wanted) {
      setError("Enter your complaint ID, for example CB1001.");
      return;
    }
    try {
      const res = await fetch(`${API}/api/complaints/${wanted}`, { headers: { Authorization: `Bearer ${user.token}` } });
      if (res.status === 401) return onExpired();
      const data = await res.json();
      if (!res.ok) setError(data.error || "No complaint with that ID");
      else setComplaint(data);
    } catch {
      setError("Could not connect. Check that the server is running.");
    }
  }

  async function sendFeedback(fixed) {
    const res = await fetch(`${API}/api/complaints/${complaint.complaintId}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ fixed }),
    });
    if (res.status === 401) return onExpired();
    const data = await res.json();
    if (!res.ok) setError(data.error || "Could not send feedback");
    else setComplaint(data);
  }

  const current = complaint ? steps.indexOf(complaint.status) : -1;

  return (
    <section className="card">
      <h2>Track your complaint</h2>
      <form onSubmit={track} className="row">
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="Complaint ID, e.g. CB1001" aria-label="Complaint ID" />
        <button type="submit">Track</button>
      </form>
      {error && <p className="error">{error}</p>}

      {user && mine.length > 0 && !complaint && (
        <div className="mine">
          <h3>My complaints</h3>
          {mine.map((c) => (
            <button key={c.complaintId} className="mine-row" onClick={() => track(null, c.complaintId)}>
              <b>{c.complaintId}</b>
              <span className="mine-sum">{c.summary}</span>
              <span className={`status-pill s-${c.status.replace(" ", "").toLowerCase()}`}>{c.status}</span>
            </button>
          ))}
        </div>
      )}
      {user && mine.length === 0 && !complaint && <p className="muted">You haven’t reported anything yet.</p>}

      {complaint && (
        <div className="trackbox">
          <p className="track-id">{complaint.complaintId}</p>
          <h3>{complaint.summary}</h3>
          <p className="muted">{complaint.department}
            {(complaint.reportCount || 1) > 1 && `, reported by ${complaint.reportCount} citizens`}</p>
          {complaint.escalated && complaint.status !== "Resolved" && (
            <p className="warn">⚠ Not fixed in time. Escalated to a senior officer.</p>
          )}

          <ol className="timeline">
            {steps.map((s, i) => (
              <li key={s} className={i < current ? "done" : i === current ? "now" : ""}>
                <span className="node" aria-hidden="true" />
                <span>{s}</span>
              </li>
            ))}
          </ol>

          {(complaint.photoBefore || complaint.photoAfter) && (
            <div className="photos">
              {complaint.photoBefore && <figure><img src={complaint.photoBefore} alt="Photo from the citizen" /><figcaption>Before</figcaption></figure>}
              {complaint.photoAfter && <figure><img src={complaint.photoAfter} alt="Photo from the officer after the fix" /><figcaption>After the fix</figcaption></figure>}
            </div>
          )}

          {complaint.status === "Resolved" && !complaint.feedback && (
            <div className="feedback">
              <p><b>The department says this is fixed. Is it really fixed?</b></p>
              <div className="row">
                <button onClick={() => sendFeedback(true)}>Yes, it’s fixed</button>
                <button className="danger" onClick={() => sendFeedback(false)}>No, still a problem</button>
              </div>
            </div>
          )}
          {complaint.feedback === "confirmed" && <p className="ok">✅ The citizen confirmed this is fixed.</p>}

          {complaint.messages?.length > 0 && (
            <div className="messages">
              <h4>Updates sent to the citizen</h4>
              {complaint.messages.slice().reverse().map((m, i) => (
                <p key={i} className="localmsg">💬 {m.text} <span className="muted small">{new Date(m.at).toLocaleString()}</span></p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------------- Help page ---------------- */
const FAQS = [
  ["Which languages can I use?",
   "Kannada, Hindi, Tamil, Telugu and English. You can speak or type. Updates come back in the language you used."],
  ["Do I need an account?",
   "Yes, a free one with your mobile number and a password. It keeps your complaints private and shows them all under Track. Everything on CivicBridge needs a login, so only real, signed-in citizens can report, track or give feedback. After 5 wrong passwords, login is locked for 10 minutes to keep your account safe."],
  ["How long will it take to fix?",
   "Departments get a fix-by time: 1 day for urgent problems, 3 days for medium and 7 days for low. If it is not fixed in time, it goes to a senior officer automatically."],
  ["Someone already reported the same problem. Should I report it again?",
   "Yes. If it is the same type of problem within 200 metres, we add your report to the existing complaint. More reports make it a higher priority."],
  ["It was marked fixed, but it is not fixed. What do I do?",
   "Log in, open Track, pick the complaint and choose “No, still a problem”. Only the person who reported it can do this. The complaint reopens and goes back to the department."],
  ["Why do you need my location?",
   "To send the complaint to the right local office and to find duplicate reports nearby. If you cannot share it, describe the place in your complaint."],
  ["Is my information safe?",
   "Your password is securely hashed, and only officials can see your name and phone number. Other signed-in users who track a complaint see only the problem, the department and the status."],
  ["The microphone is not working.",
   "Use Chrome or Edge, allow microphone access when the browser asks, pick your language first, then tap the mic and speak clearly. You can always type instead."],
  ["I lost my complaint ID.",
   "Your ID is in the first update sent to your phone. You can also report the problem again: if it is nearby and still open, it joins the same complaint."],
];

function HelpPage({ onGo }) {
  return (
    <section className="help">
      <div className="help-head">
        <h2>How can we help?</h2>
        <p>Everything you need to report a problem and follow it until it is fixed.</p>
      </div>

      <div className="emergency" role="note">
        <b>In an emergency, call 112.</b> CivicBridge is for civic problems such as garbage, roads, street lights, water and drainage. It is not for emergencies.
      </div>

      <div className="help-grid">
        <div className="card help-card">
          <h3>Report a problem</h3>
          <ol className="help-steps">
            <li>Choose your language and tap the microphone, or type the problem.</li>
            <li>Say what is wrong and where, for example “street light not working near the bus stand”.</li>
            <li>Add a photo if you can, and allow location.</li>
            <li>Log in, tap <b>Send complaint</b> and keep your complaint ID.</li>
          </ol>
          <button onClick={() => onGo("report")}>Report a problem</button>
        </div>

        <div className="card help-card">
          <h3>Track your complaint</h3>
          <ol className="help-steps">
            <li>Open <b>Track</b> and enter your complaint ID, for example CB1004.</li>
            <li>See where it is: Submitted, In Progress or Resolved.</li>
            <li>When it is resolved, check the photo of the fix and tell us if it is really fixed.</li>
          </ol>
          <button className="secondary" onClick={() => onGo("track")}>Track a complaint</button>
        </div>

        <div className="card help-card">
          <h3>No smartphone?</h3>
          <p>Visit your nearest <b>Common Service Centre (CSC)</b> or <b>gram panchayat office</b>. The operator files the complaint for you on CivicBridge, and you get updates on your phone.</p>
        </div>

        <div className="card help-card">
          <h3>What happens after you report</h3>
          <ol className="flow">
            <li><b>AI reads it</b><span>finds the type of problem and how urgent it is</span></li>
            <li><b>Sent to the department</b><span>with a fix-by time</span></li>
            <li><b>Officer fixes it</b><span>and uploads a photo as proof</span></li>
            <li><b>You confirm</b><span>or reopen it if it is not fixed</span></li>
          </ol>
        </div>
      </div>

      <div className="card faq">
        <h3>Common questions</h3>
        {FAQS.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/* ---------------- 3. Officer: login + dashboard ---------------- */
function OfficerPage() {
  const [session, setSession] = useState(null); // { token, department }
  if (!session) return <LoginForm onLogin={setSession} />;
  return <Dashboard session={session} onLogout={() => setSession(null)} />;
}

function LoginForm({ onLogin }) {
  const [departments, setDepartments] = useState([]);
  const [department, setDepartment] = useState("All");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${API}/api/departments`)
      .then((r) => r.json())
      .then(setDepartments)
      .catch(() => setError("Could not reach the server. Is it running?"));
  }, []);

  async function login(e) {
    e.preventDefault();
    setError("");
    if (!password) {
      setError("Enter the officer password.");
      return;
    }
    const res = await fetch(`${API}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ department, password }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Login failed");
    else onLogin(data);
  }

  return (
    <section className="card">
      <h2>Officer login</h2>
      <p className="muted">Each department sees only its own complaints. “All” is the senior officer view.</p>
      <form onSubmit={login}>
        <label>Department
          <select value={department} onChange={(e) => setDepartment(e.target.value)}>
            {departments.map((d) => <option key={d} value={d}>{d === "All" ? "All departments (senior officer)" : d}</option>)}
          </select>
        </label>
        <label>Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Officer password" />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit">Log in</button>
      </form>
    </section>
  );
}

function priorityScore(c) {
  if (c.status === "Resolved") return -1;
  return (URGENCY_SCORE[c.urgency] || 1) * 10 + (c.reportCount || 1) * 5 + (c.reopenCount || 0) * 5 + (c.escalated ? 50 : 0);
}

function timeLeft(c) {
  if (c.status === "Resolved") return "Done";
  if (!c.dueAt) return "-";
  const ms = new Date(c.dueAt) - Date.now();
  if (ms <= 0 || c.escalated) return "Overdue";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins} min left`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours} h left` : `${Math.round(hours / 24)} days left`;
}

function Dashboard({ session, onLogout }) {
  const [complaints, setComplaints] = useState([]);
  const [error, setError] = useState("");
  const auth = { Authorization: `Bearer ${session.token}` };

  async function load() {
    try {
      const res = await fetch(`${API}/api/admin/complaints`, { headers: auth });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) onLogout();
        setError(data.error || "Could not load");
        return;
      }
      data.sort((a, b) => priorityScore(b) - priorityScore(a));
      setComplaints(data);
      setError("");
    } catch {
      setError("Could not load complaints. Is the server running?");
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000); // auto refresh every 15 s
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function call(url, options) {
    const res = await fetch(url, options);
    const data = await res.json();
    if (!res.ok) setError(data.error || "Action failed");
    load();
  }

  const setStatus = (id, status) =>
    call(`${API}/api/complaints/${id}/status`, {
      method: "PATCH",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });

  const setCategory = (id, category) =>
    call(`${API}/api/complaints/${id}/category`, {
      method: "PATCH",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ category }),
    });

  function resolve(id, file) {
    if (!file) return;
    const form = new FormData();
    form.append("photo", file);
    call(`${API}/api/complaints/${id}/resolve`, { method: "POST", headers: auth, body: form });
  }

  const open = complaints.filter((c) => c.status !== "Resolved").length;
  const overdue = complaints.filter((c) => c.escalated && c.status !== "Resolved").length;
  const reopened = complaints.filter((c) => c.feedback === "reopened" && c.status !== "Resolved").length;
  const withLocation = complaints.filter((c) => c.location && c.location.lat && c.location.lng);
  const center = withLocation.length ? [withLocation[0].location.lat, withLocation[0].location.lng] : [13.63, 74.69];

  return (
    <section className="card wide">
      <div className="row between">
        <div>
          <h2>{session.department === "All" ? "All departments" : session.department}</h2>
          <p className="muted">Most urgent first · refreshes every 15 seconds</p>
        </div>
        <div className="row">
          <button className="secondary" onClick={load}>Refresh</button>
          <button className="secondary" onClick={onLogout}>Log out</button>
        </div>
      </div>
      <div className="stats">
        <div><b>{complaints.length}</b><span>Total</span></div>
        <div><b>{open}</b><span>Open</span></div>
        <div><b>{overdue}</b><span>Overdue</span></div>
        <div><b>{reopened}</b><span>Reopened</span></div>
        <div><b>{complaints.length - open}</b><span>Resolved</span></div>
      </div>
      {error && <p className="error">{error}</p>}

      <Analytics complaints={complaints} />

      <h3>Complaint map</h3>
      <p className="muted">Red = high, orange = medium, green = low urgency, grey = resolved. Bigger circle = more reports.</p>
      <div className="mapbox">
        <MapContainer key={center.join(",")} center={center} zoom={13} style={{ height: "100%", width: "100%" }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {withLocation.map((c) => (
            <CircleMarker
              key={c._id}
              center={[c.location.lat, c.location.lng]}
              radius={8 + Math.min(c.reportCount || 1, 6) * 3}
              pathOptions={{ color: c.status === "Resolved" ? "#888" : URGENCY_COLOR[c.urgency] || "#6A4BC4", fillOpacity: 0.5 }}
            >
              <Popup>
                <b>{c.complaintId}</b>: {c.summary}<br />
                {c.department}<br />
                Status: {c.status} · Reports: {c.reportCount || 1}
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>

      <h3>Complaints</h3>
      <div className="tablewrap">
        <table>
          <thead>
            <tr><th>ID</th><th>Issue</th><th>Category (fix if AI is wrong)</th><th>Urgency</th><th>Reports</th><th>Time</th><th>Photos</th><th>Action</th></tr>
          </thead>
          <tbody>
            {complaints.map((c) => (
              <tr key={c._id} className={c.escalated && c.status !== "Resolved" ? "overdue-row" : ""}>
                <td>
                  <b>{c.complaintId}</b>
                  <div className="badges">
                    <span className="badge grey">{CHANNEL_LABEL[c.channel] || "App"}</span>
                    {c.needsReview && <span className="badge">Review</span>}
                    {c.escalated && c.status !== "Resolved" && <span className="badge red">Escalated</span>}
                    {c.feedback === "reopened" && c.status !== "Resolved" && <span className="badge red">Reopened</span>}
                    {c.feedback === "confirmed" && <span className="badge green">Confirmed</span>}
                  </div>
                </td>
                <td>{c.summary}<div className="muted small">{c.department}</div></td>
                <td>
                  <select value={c.category} onChange={(e) => setCategory(c.complaintId, e.target.value)} disabled={c.status === "Resolved"}>
                    {CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                </td>
                <td className={"urg-" + c.urgency}>{c.urgency}</td>
                <td>{(c.reportCount || 1) > 1 ? `🔥 ${c.reportCount}` : 1}</td>
                <td className={timeLeft(c) === "Overdue" ? "urg-high" : ""}>{timeLeft(c)}</td>
                <td className="thumbs">
                  {c.photoBefore && <a href={c.photoBefore} target="_blank" rel="noreferrer"><img src={c.photoBefore} alt="Before" title="Before" /></a>}
                  {c.photoAfter && <a href={c.photoAfter} target="_blank" rel="noreferrer"><img src={c.photoAfter} alt="After" title="After (proof)" /></a>}
                </td>
                <td>
                  {c.status === "Resolved" ? (
                    <span className="ok">Resolved</span>
                  ) : (
                    <div className="actions">
                      <select value={c.status} onChange={(e) => setStatus(c.complaintId, e.target.value)}>
                        <option>Submitted</option>
                        <option>In Progress</option>
                      </select>
                      <label className="filebtn">
                        📷 Resolve with photo
                        <input type="file" accept="image/*" hidden onChange={(e) => { resolve(c.complaintId, e.target.files[0]); e.target.value = ""; }} />
                      </label>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------------- 4. Analytics (Stage 2) ---------------- */
function hoursBetween(a, b) {
  return (new Date(b) - new Date(a)) / 3600000;
}

function formatHours(h) {
  if (h == null) return "-";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} days`;
}

function Analytics({ complaints }) {
  if (complaints.length === 0) return null;

  // 1. Complaints by category
  const byCategory = {};
  complaints.forEach((c) => { byCategory[c.category] = (byCategory[c.category] || 0) + 1; });
  const categoryRows = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  const maxCategory = Math.max(...categoryRows.map(([, n]) => n));

  // 2. Open vs resolved per department
  const byDept = {};
  complaints.forEach((c) => {
    byDept[c.department] = byDept[c.department] || { open: 0, resolved: 0 };
    byDept[c.department][c.status === "Resolved" ? "resolved" : "open"] += 1;
  });
  const deptRows = Object.entries(byDept).sort((a, b) => (b[1].open + b[1].resolved) - (a[1].open + a[1].resolved));
  const maxDept = Math.max(...deptRows.map(([, d]) => d.open + d.resolved));

  // 3. Complaints per day, last 7 days
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push(d);
  }
  const perDay = days.map((d) => {
    const next = new Date(d);
    next.setDate(d.getDate() + 1);
    return complaints.filter((c) => new Date(c.createdAt) >= d && new Date(c.createdAt) < next).length;
  });
  const maxDay = Math.max(1, ...perDay);

  // 4. Key numbers
  const resolved = complaints.filter((c) => c.status === "Resolved");
  const fixTimes = resolved
    .map((c) => {
      const done = (c.history || []).filter((h) => h.status === "Resolved").pop();
      return done ? hoursBetween(c.createdAt, done.at) : null;
    })
    .filter((h) => h != null);
  const avgFix = fixTimes.length ? fixTimes.reduce((a, b) => a + b, 0) / fixTimes.length : null;
  const onTime = complaints.length
    ? Math.round((complaints.filter((c) => !c.escalated).length / complaints.length) * 100)
    : 0;
  const withFeedback = complaints.filter((c) => c.feedback);
  const satisfaction = withFeedback.length
    ? Math.round((withFeedback.filter((c) => c.feedback === "confirmed").length / withFeedback.length) * 100)
    : null;
  const hotspot = complaints
    .filter((c) => c.status !== "Resolved")
    .sort((a, b) => (b.reportCount || 1) - (a.reportCount || 1))[0];

  return (
    <div className="analytics">
      <h3>Analytics</h3>
      <div className="kpis">
        <div><b>{formatHours(avgFix)}</b><span>Average fix time</span></div>
        <div><b>{onTime}%</b><span>Handled without escalation</span></div>
        <div><b>{satisfaction == null ? "-" : `${satisfaction}%`}</b><span>Citizens satisfied with fix</span></div>
        <div><b>{hotspot ? `${hotspot.complaintId} · ${hotspot.reportCount || 1}` : "-"}</b><span>Top hotspot (reports)</span></div>
      </div>

      <div className="charts">
        <div className="chart">
          <h4>Complaints by category</h4>
          {categoryRows.map(([cat, n]) => (
            <div key={cat} className="barrow">
              <span className="barlabel">{cat}</span>
              <div className="bartrack"><div className="bar" style={{ width: `${(n / maxCategory) * 100}%` }} /></div>
              <span className="barvalue">{n}</span>
            </div>
          ))}
        </div>

        <div className="chart">
          <h4>Open vs resolved by department</h4>
          {deptRows.map(([dept, d]) => (
            <div key={dept} className="barrow">
              <span className="barlabel" title={dept}>{dept.replace(" Department", "")}</span>
              <div className="bartrack">
                <div className="bar open" style={{ width: `${(d.open / maxDept) * 100}%` }} />
                <div className="bar done" style={{ width: `${(d.resolved / maxDept) * 100}%` }} />
              </div>
              <span className="barvalue">{d.open} open · {d.resolved} done</span>
            </div>
          ))}
          <p className="legend"><span className="dot open" /> Open <span className="dot done" /> Resolved</p>
        </div>

        <div className="chart">
          <h4>New complaints, last 7 days</h4>
          <div className="columns">
            {perDay.map((n, i) => (
              <div key={i} className="col">
                <span className="colvalue">{n}</span>
                <div className="colbar" style={{ height: `${(n / maxDay) * 100}%` }} />
                <span className="collabel">{days[i].toLocaleDateString("en-IN", { weekday: "short" })}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
