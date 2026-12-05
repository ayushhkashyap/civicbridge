// CivicBridge AI - frontend (v2: map, duplicate merging, citizen feedback)
// Put this in: client/src/App.jsx
import { useEffect, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";

const API = "http://localhost:5000";
const URGENCY_SCORE = { high: 3, medium: 2, low: 1 };
const URGENCY_COLOR = { high: "#D9342B", medium: "#E08A00", low: "#2E8B3E" };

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
          <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name" /></label>
          <label>Phone<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Enter phone number" /></label>
        </div>

        <label>Describe the problem
          <textarea rows="4" value={text} onChange={(e) => setText(e.target.value)} placeholder="What is the problem and where? e.g. Pothole on the main road near the bus stand, street light not working, garbage not collected, water leakage…" />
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

      {result && !result.duplicate && (
        <div className="result">
          <h3>Complaint registered ✅</h3>
          <p><b>Complaint ID:</b> {result.complaintId} (save this to track it)</p>
          <p><b>Issue:</b> {result.summary}</p>
          <p><b>Category:</b> {result.category} · <b>Urgency:</b> {result.urgency}</p>
          <p><b>Sent to:</b> {result.department}</p>
        </div>
      )}

      {result && result.duplicate && (
        <div className="result dup">
          <h3>Already reported nearby 🔁</h3>
          <p>This problem was already reported close to your location. We added your report to it, so it gets higher priority.</p>
          <p><b>Complaint ID:</b> {result.complaintId} (track this one)</p>
          <p><b>Issue:</b> {result.summary}</p>
          <p><b>Citizens who reported it:</b> {result.reportCount} · <b>Urgency:</b> {result.urgency}</p>
          <p><b>Handled by:</b> {result.department}</p>
        </div>
      )}
    </section>
  );
}

/* ---------------- 2. Citizen: track a complaint + give feedback ---------------- */
function TrackPage() {
  const [id, setId] = useState("");
  const [complaint, setComplaint] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const steps = ["Submitted", "In Progress", "Resolved"];

  async function load(complaintId) {
    const res = await fetch(`${API}/api/complaints/${complaintId}`);
    const data = await res.json();
    if (!res.ok) setError(data.error || "Not found");
    else setComplaint(data);
  }

  async function track(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    setComplaint(null);
    if (!id.trim()) {
      setError("Enter your complaint ID, for example CB1001.");
      return;
    }
    try {
      await load(id.trim().toUpperCase());
    } catch {
      setError("Could not connect. Is the server running?");
    }
  }

  async function sendFeedback(fixed) {
    const res = await fetch(`${API}/api/complaints/${complaint.complaintId}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fixed }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not send feedback");
      return;
    }
    setComplaint(data);
    setMessage(fixed
      ? "Thank you! You confirmed the problem is fixed."
      : "Sorry it’s not fixed. We reopened your complaint and sent it back to the department.");
  }

  return (
    <section className="card">
      <h2>Track your complaint</h2>
      <form onSubmit={track} className="row">
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="Enter complaint ID, e.g. CB1001" />
        <button type="submit">Track</button>
      </form>
      {error && <p className="error">{error}</p>}

      {complaint && (
        <div className="result">
          <h3>{complaint.complaintId}: {complaint.summary}</h3>
          <p><b>Department:</b> {complaint.department}</p>
          {(complaint.reportCount || 1) > 1 && <p><b>Reported by:</b> {complaint.reportCount} citizens</p>}
          <div className="steps">
            {steps.map((s, i) => (
              <div key={s} className={i <= steps.indexOf(complaint.status) ? "step done" : "step"}>
                {i + 1}. {s}
              </div>
            ))}
          </div>

          {complaint.feedback === "reopened" && complaint.status !== "Resolved" && (
            <p className="muted">🔁 Reopened after citizen feedback ({complaint.reopenCount} time{complaint.reopenCount > 1 ? "s" : ""})</p>
          )}

          {complaint.status === "Resolved" && !complaint.feedback && (
            <div className="feedback">
              <p><b>The department says this is fixed. Is it really fixed?</b></p>
              <div className="row">
                <button onClick={() => sendFeedback(true)}>✅ Yes, it’s fixed</button>
                <button className="danger" onClick={() => sendFeedback(false)}>❌ No, still a problem</button>
              </div>
            </div>
          )}

          {complaint.feedback === "confirmed" && <p className="ok">✅ You confirmed this problem is fixed.</p>}
          {message && <p className="ok">{message}</p>}
        </div>
      )}
    </section>
  );
}

/* ---------------- 3. Admin dashboard with map + priority ---------------- */
function priorityScore(c) {
  if (c.status === "Resolved") return -1; // resolved ones go to the bottom
  return (URGENCY_SCORE[c.urgency] || 1) * 10 + (c.reportCount || 1) * 5 + (c.reopenCount || 0) * 5;
}

function AdminPage() {
  const [complaints, setComplaints] = useState([]);
  const [error, setError] = useState("");

  async function load() {
    try {
      const res = await fetch(`${API}/api/complaints`);
      const data = await res.json();
      data.sort((a, b) => priorityScore(b) - priorityScore(a)); // most urgent first
      setComplaints(data);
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
  const reopened = complaints.filter((c) => c.feedback === "reopened" && c.status !== "Resolved").length;
  const withLocation = complaints.filter((c) => c.location && c.location.lat && c.location.lng);
  const center = withLocation.length
    ? [withLocation[0].location.lat, withLocation[0].location.lng]
    : [13.63, 74.69]; // default: Kundapura area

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
        <div><b>{reopened}</b><span>Reopened</span></div>
      </div>
      {error && <p className="error">{error}</p>}

      <h3>Complaint map</h3>
      <p className="muted">Red = high, orange = medium, green = low urgency. Bigger circle = more citizens reported it.</p>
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
              pathOptions={{
                color: c.status === "Resolved" ? "#888" : URGENCY_COLOR[c.urgency] || "#6A4BC4",
                fillOpacity: 0.5,
              }}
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

      <h3>Complaints (most urgent first)</h3>
      <table>
        <thead>
          <tr><th>ID</th><th>Issue</th><th>Category</th><th>Urgency</th><th>Reports</th><th>Department</th><th>Status</th></tr>
        </thead>
        <tbody>
          {complaints.map((c) => (
            <tr key={c._id}>
              <td>
                {c.complaintId}
                {c.needsReview && <span className="badge">Review</span>}
                {c.feedback === "reopened" && c.status !== "Resolved" && <span className="badge red">Reopened</span>}
                {c.feedback === "confirmed" && <span className="badge green">Confirmed</span>}
              </td>
              <td>{c.summary}</td>
              <td>{c.category}</td>
              <td className={"urg-" + c.urgency}>{c.urgency}</td>
              <td>{(c.reportCount || 1) > 1 ? `🔥 ${c.reportCount}` : 1}</td>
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
