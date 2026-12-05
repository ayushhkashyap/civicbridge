// CivicBridge AI - frontend (citizen + admin screens)
// Put this in: client/src/App.jsx
import { useEffect, useState } from "react";
import "./App.css";

const API = "http://localhost:5000";

export default function App() {
  const [page, setPage] = useState("report");

  return (
    <div className="app">
      <header className="topbar">
        <h1>CivicBridge AI</h1>
        <nav>
          <button className={page === "report" ? "active" : ""} onClick={() => setPage("report")}>Report</button>
          <button className={page === "track" ? "active" : ""} onClick={() => setPage("track")}>Track</button>
          <button className={page === "admin" ? "active" : ""} onClick={() => setPage("admin")}>Admin</button>
        </nav>
      </header>
      <main>
        {page === "report" && <ReportPage />}
        {page === "track" && <TrackPage />}
        {page === "admin" && <AdminPage />}
      </main>
    </div>
  );
}

/* ---------------- 1. Citizen: report a complaint ---------------- */
function ReportPage() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("");
  const [lang, setLang] = useState("kn-IN");
  const [photo, setPhoto] = useState(null);
  const [location, setLocation] = useState(null);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  // Get the citizen's location once when the page opens
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setLocation(null)
    );
  }, []);

  // Voice input using the browser's built-in speech recognition (Chrome / Edge)
  function startVoice() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input works in Chrome or Edge. Please type instead.");
      return;
    }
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
      setError("Please describe the problem or add a photo.");
      return;
    }
    setLoading(true);
    try {
      const form = new FormData();
      form.append("name", name);
      form.append("phone", phone);
      form.append("text", text);
      if (location) {
        form.append("lat", location.lat);
        form.append("lng", location.lng);
      }
      if (photo) form.append("photo", photo);

      const res = await fetch(`${API}/api/complaints`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit");
      setResult(data);
      setText("");
      setPhoto(null);
    } catch (err) {
      setError(err.message + ". Is the server running?");
    }
    setLoading(false);
  }

  return (
    <section className="card">
      <h2>Report a problem</h2>
      <p className="muted">Speak or type in Kannada, Hindi or English. You can add a photo.</p>

      <form onSubmit={submit}>
        <div className="row">
          <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name"/></label>
          <label>Phone<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Enter phone number" /></label>
        </div>

        <label>Describe the problem
          <textarea rows="4" value={text} onChange={(e) => setText(e.target.value)} placeholder="ಸಮಸ್ಯೆ ಏನು, ಎಲ್ಲಿ? / What is the problem and where? e.g. pothole, street light not working, garbage, water leakage…" />
        </label>

        <div className="row">
          <label>Voice language
            <select value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="kn-IN">Kannada</option>
              <option value="hi-IN">Hindi</option>
              <option value="en-IN">English</option>
            </select>
          </label>
          <button type="button" className="secondary" onClick={startVoice}>
            {listening ? "Listening… speak now" : "🎤 Speak"}
          </button>
        </div>

        <label>Photo (optional)
          <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files[0] || null)} />
        </label>

        <p className="muted">
          {location ? `📍 Location captured (${location.lat.toFixed(4)}, ${location.lng.toFixed(4)})` : "📍 Location not available. Allow location in the browser."}
        </p>

        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={loading}>{loading ? "AI is reading your complaint…" : "Submit complaint"}</button>
      </form>

      {result && (
        <div className="result">
          <h3>Complaint registered ✅</h3>
          <p><b>Complaint ID:</b> {result.complaintId} (save this to track it)</p>
          <p><b>Issue:</b> {result.summary}</p>
          <p><b>Category:</b> {result.category} · <b>Urgency:</b> {result.urgency}</p>
          <p><b>Sent to:</b> {result.department}</p>
        </div>
      )}
    </section>
  );
}

/* ---------------- 2. Citizen: track a complaint ---------------- */
function TrackPage() {
  const [id, setId] = useState("");
  const [complaint, setComplaint] = useState(null);
  const [error, setError] = useState("");
  const steps = ["Submitted", "In Progress", "Resolved"];

  async function track(e) {
    e.preventDefault();
    setError("");
    setComplaint(null);
    if (!id.trim()) {
      setError("Enter your complaint ID, for example CB1001.");
      return;
    }
    const res = await fetch(`${API}/api/complaints/${id.trim().toUpperCase()}`);
    const data = await res.json();
    if (!res.ok) setError(data.error || "Not found");
    else setComplaint(data);
  }

  return (
    <section className="card">
      <h2>Track your complaint</h2>
      <form onSubmit={track} className="row">
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="CB1001" />
        <button type="submit">Track</button>
      </form>
      {error && <p className="error">{error}</p>}

      {complaint && (
        <div className="result">
          <h3>{complaint.complaintId}: {complaint.summary}</h3>
          <p><b>Department:</b> {complaint.department}</p>
          <div className="steps">
            {steps.map((s, i) => (
              <div key={s} className={i <= steps.indexOf(complaint.status) ? "step done" : "step"}>
                {i + 1}. {s}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- 3. Admin dashboard ---------------- */
function AdminPage() {
  const [complaints, setComplaints] = useState([]);
  const [error, setError] = useState("");

  async function load() {
    try {
      const res = await fetch(`${API}/api/complaints`);
      setComplaints(await res.json());
      setError("");
    } catch {
      setError("Could not load complaints. Is the server running?");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function changeStatus(complaintId, status) {
    await fetch(`${API}/api/complaints/${complaintId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    load();
  }

  const open = complaints.filter((c) => c.status !== "Resolved").length;

  return (
    <section className="card wide">
      <div className="row between">
        <h2>Admin dashboard</h2>
        <button className="secondary" onClick={load}>Refresh</button>
      </div>
      <div className="stats">
        <div><b>{complaints.length}</b><span>Total</span></div>
        <div><b>{open}</b><span>Open</span></div>
        <div><b>{complaints.length - open}</b><span>Resolved</span></div>
      </div>
      {error && <p className="error">{error}</p>}

      <table>
        <thead>
          <tr><th>ID</th><th>Issue</th><th>Category</th><th>Urgency</th><th>Department</th><th>Status</th></tr>
        </thead>
        <tbody>
          {complaints.map((c) => (
            <tr key={c._id}>
              <td>{c.complaintId}{c.needsReview && <span className="badge">Review</span>}</td>
              <td>{c.summary}</td>
              <td>{c.category}</td>
              <td className={"urg-" + c.urgency}>{c.urgency}</td>
              <td>{c.department}</td>
              <td>
                <select value={c.status} onChange={(e) => changeStatus(c.complaintId, e.target.value)}>
                  <option>Submitted</option>
                  <option>In Progress</option>
                  <option>Resolved</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
