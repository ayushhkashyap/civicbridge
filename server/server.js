// CivicBridge AI - backend server (v5: secure citizen login)
// New in v3: officer login + department view, before/after photo proof,
// auto-escalation, messages in the citizen's language, keypad-phone SMS channel.
// Run with:  node server.js   (from inside the server folder)

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const mongoose = require("mongoose");
const multer = require("multer");
const { GoogleGenerativeAI } = require("@google/generative-ai");

const app = express();
app.use(cors());
app.use(express.json());

// Photos are kept in memory, then stored in the database (max 3 MB each)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024 } });

// ---------- 1. Database ----------
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.log("MongoDB error:", err.message));

const complaintSchema = new mongoose.Schema(
  {
    complaintId: String,                                   // e.g. CB1042
    userId: String,                                        // account that filed it
    name: String,
    phone: String,
    text: String,                                          // what the citizen typed or said
    summary: String,                                       // short English summary from AI
    category: String,                                      // garbage, road, streetlight, ...
    urgency: String,                                       // low, medium, high
    department: String,                                    // where it was routed
    needsReview: Boolean,                                  // true if the AI was unsure
    language: { type: String, default: "en" },             // kn, hi, ta, te or en
    channel: { type: String, default: "app" },             // app, operator or sms
    location: { lat: Number, lng: Number },
    status: { type: String, default: "Submitted" },
    reportCount: { type: Number, default: 1 },
    reporters: [{ name: String, phone: String, text: String, at: Date }],
    feedback: { type: String, default: null },             // "confirmed" or "reopened"
    reopenCount: { type: Number, default: 0 },
    photoBefore: String,                                   // citizen's photo (data URL)
    photoAfter: String,                                    // officer's proof photo (data URL)
    dueAt: Date,                                           // fix-by time (for escalation)
    escalated: { type: Boolean, default: false },
    history: [{ status: String, note: String, at: Date }],
    messages: [{ text: String, lang: String, channel: String, at: Date }],
  },
  { timestamps: true }
);
const Complaint = mongoose.model("Complaint", complaintSchema);

// ---------- 2. Routing table: category -> department ----------
const DEPARTMENTS = {
  garbage: "Municipal Sanitation Department",
  road: "Public Works Department (PWD)",
  streetlight: "MESCOM (Electricity)",
  water: "Water Supply Board",
  drainage: "Municipal Drainage Department",
  other: "General Grievance Cell",
};
const CATEGORIES = Object.keys(DEPARTMENTS);
const DEPARTMENT_LIST = Object.values(DEPARTMENTS);

const DUPLICATE_RADIUS_METERS = 200;

function distanceMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Fix-by time. For a demo, set ESCALATE_AFTER_MINUTES=2 in .env
function computeDueAt(urgency) {
  const minutes = Number(process.env.ESCALATE_AFTER_MINUTES);
  if (minutes > 0) return new Date(Date.now() + minutes * 60 * 1000);
  const hours = { high: 24, medium: 72, low: 168 }[urgency] || 72;
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

function toDataUrl(file) {
  return file ? `data:${file.mimetype};base64,${file.buffer.toString("base64")}` : undefined;
}

// ---------- 3. Messages in the citizen's language ----------
// (Ask native speakers to check the Kannada, Hindi, Tamil and Telugu wording.)
const MESSAGES = {
  en: {
    submitted: "Your complaint {id} is registered and sent to {dept}.",
    inprogress: "Work has started on your complaint {id}.",
    resolved: "Your complaint {id} is marked resolved. Is it really fixed? Reply YES or NO.",
    reopened: "Your complaint {id} has been reopened and sent back to the department.",
    escalated: "Your complaint {id} was not fixed in time, so it has been escalated to a senior officer.",
    confirmed: "Thank you! Complaint {id} is closed as fixed.",
    merged: "This problem was already reported nearby. Your report is added to complaint {id}.",
    status: "Complaint {id} status: {status}.",
  },
  kn: {
    submitted: "ನಿಮ್ಮ ದೂರು {id} ದಾಖಲಾಗಿದೆ ಮತ್ತು {dept} ಗೆ ಕಳುಹಿಸಲಾಗಿದೆ.",
    inprogress: "ನಿಮ್ಮ ದೂರು {id} ಮೇಲೆ ಕೆಲಸ ಆರಂಭವಾಗಿದೆ.",
    resolved: "ನಿಮ್ಮ ದೂರು {id} ಪರಿಹರಿಸಲಾಗಿದೆ. ನಿಜವಾಗಿಯೂ ಸರಿಯಾಗಿದೆಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಉತ್ತರಿಸಿ.",
    reopened: "ನಿಮ್ಮ ದೂರು {id} ಮತ್ತೆ ತೆರೆಯಲಾಗಿದೆ ಮತ್ತು ಇಲಾಖೆಗೆ ಹಿಂದಿರುಗಿಸಲಾಗಿದೆ.",
    escalated: "ನಿಮ್ಮ ದೂರು {id} ಸಮಯಕ್ಕೆ ಪರಿಹಾರವಾಗದ ಕಾರಣ ಹಿರಿಯ ಅಧಿಕಾರಿಗೆ ಕಳುಹಿಸಲಾಗಿದೆ.",
    confirmed: "ಧನ್ಯವಾದಗಳು! ದೂರು {id} ಪರಿಹಾರವಾಗಿದೆ ಎಂದು ಮುಚ್ಚಲಾಗಿದೆ.",
    merged: "ಈ ಸಮಸ್ಯೆ ಹತ್ತಿರದಲ್ಲೇ ಈಗಾಗಲೇ ದಾಖಲಾಗಿದೆ. ನಿಮ್ಮ ದೂರನ್ನು {id} ಗೆ ಸೇರಿಸಲಾಗಿದೆ.",
    status: "ದೂರು {id} ಸ್ಥಿತಿ: {status}.",
  },
  hi: {
    submitted: "आपकी शिकायत {id} दर्ज कर ली गई है और {dept} को भेज दी गई है।",
    inprogress: "आपकी शिकायत {id} पर काम शुरू हो गया है।",
    resolved: "आपकी शिकायत {id} हल कर दी गई है। क्या यह सच में ठीक हो गया? हाँ या नहीं में जवाब दें।",
    reopened: "आपकी शिकायत {id} फिर से खोली गई है और विभाग को वापस भेजी गई है।",
    escalated: "आपकी शिकायत {id} समय पर हल नहीं हुई, इसलिए वरिष्ठ अधिकारी को भेजी गई है।",
    confirmed: "धन्यवाद! शिकायत {id} ठीक होने के रूप में बंद कर दी गई है।",
    merged: "यह समस्या पास में पहले ही दर्ज है। आपकी शिकायत {id} में जोड़ दी गई है।",
    status: "शिकायत {id} की स्थिति: {status}।",
  },
  ta: {
    submitted: "உங்கள் புகார் {id} பதிவு செய்யப்பட்டு {dept} க்கு அனுப்பப்பட்டது.",
    inprogress: "உங்கள் புகார் {id} மீது பணி தொடங்கியுள்ளது.",
    resolved: "உங்கள் புகார் {id} தீர்க்கப்பட்டதாக குறிக்கப்பட்டுள்ளது. உண்மையில் சரி செய்யப்பட்டதா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.",
    reopened: "உங்கள் புகார் {id} மீண்டும் திறக்கப்பட்டு துறைக்கு திருப்பி அனுப்பப்பட்டது.",
    escalated: "உங்கள் புகார் {id} உரிய நேரத்தில் தீர்க்கப்படாததால் மூத்த அதிகாரிக்கு அனுப்பப்பட்டது.",
    confirmed: "நன்றி! புகார் {id} சரி செய்யப்பட்டதாக மூடப்பட்டது.",
    merged: "இந்த பிரச்சனை அருகில் ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது. உங்கள் புகார் {id} உடன் சேர்க்கப்பட்டது.",
    status: "புகார் {id} நிலை: {status}.",
  },
  te: {
    submitted: "మీ ఫిర్యాదు {id} నమోదు చేయబడింది మరియు {dept} కు పంపబడింది.",
    inprogress: "మీ ఫిర్యాదు {id} పై పని ప్రారంభమైంది.",
    resolved: "మీ ఫిర్యాదు {id} పరిష్కరించబడినట్లు గుర్తించబడింది. నిజంగా సరిచేయబడిందా? అవును లేదా కాదు అని జవాబు ఇవ్వండి.",
    reopened: "మీ ఫిర్యాదు {id} మళ్లీ తెరవబడి శాఖకు తిరిగి పంపబడింది.",
    escalated: "మీ ఫిర్యాదు {id} సమయానికి పరిష్కరించబడనందున సీనియర్ అధికారికి పంపబడింది.",
    confirmed: "ధన్యవాదాలు! ఫిర్యాదు {id} పరిష్కరించబడినట్లు ముగించబడింది.",
    merged: "ఈ సమస్య దగ్గర్లో ఇప్పటికే నమోదైంది. మీ ఫిర్యాదు {id} కు జోడించబడింది.",
    status: "ఫిర్యాదు {id} స్థితి: {status}.",
  },
};
const STATUS_WORDS = {
  en: { Submitted: "Submitted", "In Progress": "In Progress", Resolved: "Resolved" },
  kn: { Submitted: "ದಾಖಲಾಗಿದೆ", "In Progress": "ಕೆಲಸ ನಡೆಯುತ್ತಿದೆ", Resolved: "ಪರಿಹರಿಸಲಾಗಿದೆ" },
  hi: { Submitted: "दर्ज", "In Progress": "काम जारी है", Resolved: "हल हो गई" },
  ta: { Submitted: "பதிவு செய்யப்பட்டது", "In Progress": "பணி நடைபெறுகிறது", Resolved: "தீர்க்கப்பட்டது" },
  te: { Submitted: "నమోదైంది", "In Progress": "పని జరుగుతోంది", Resolved: "పరిష్కరించబడింది" },
};

function messageFor(c, key) {
  const lang = MESSAGES[c.language] ? c.language : "en";
  return MESSAGES[lang][key]
    .replace("{id}", c.complaintId)
    .replace("{dept}", c.department)
    .replace("{status}", STATUS_WORDS[lang][c.status] || c.status);
}

// Save a message for the citizen. A real SMS gateway (Twilio / Exotel) would send it here.
function notify(c, key) {
  const text = messageFor(c, key);
  const channel = c.channel === "sms" ? "sms" : "app";
  c.messages.push({ text, lang: c.language, channel, at: new Date() });
  console.log(`[${channel.toUpperCase()} to ${c.phone || "citizen"}] ${text}`);
  return text;
}

function addHistory(c, status, note) {
  c.history.push({ status, note, at: new Date() });
}

// ---------- 4. Gemini AI ----------
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

// Call Gemini and get JSON back. Retries when Gemini is busy (503) or rate-limited (429).
async function geminiJSON(parts) {
  const model = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: { responseMimeType: "application/json" },
  });
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await model.generateContent(parts);
      return JSON.parse(result.response.text());
    } catch (err) {
      const busy = /503|429|overloaded|high demand/i.test(err.message);
      if (!busy || attempt === 3) throw err;
      console.log(`Gemini busy, retrying (${attempt}/3)…`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
    }
  }
}

function fileToPart(file) {
  return { inlineData: { data: file.buffer.toString("base64"), mimeType: file.mimetype } };
}

async function classifyComplaint(text, photo) {
  const prompt = `You are an assistant for a civic complaint system in Karnataka, India.
The complaint may be in Kannada, Hindi, Tamil, Telugu or English (also typed in English letters). A photo may be attached.
Classify it into exactly ONE category from this list:
garbage, road, streetlight, water, drainage, other.
Also detect the language the citizen used: "kn" (Kannada), "hi" (Hindi), "ta" (Tamil), "te" (Telugu) or "en" (English).
Reply ONLY with JSON in this format:
{"category": "...", "urgency": "low|medium|high", "summary": "one short English sentence", "language": "kn|hi|ta|te|en", "confidence": 0.0-1.0}

Complaint: """${text || "(no text, see photo)"}"""`;

  const parts = [{ text: prompt }];
  if (photo) parts.push(fileToPart(photo));
  return geminiJSON(parts);
}

// Backup when the AI is unavailable: simple keywords in English, Kannada and Hindi
const KEYWORDS = {
  garbage: ["garbage", "waste", "trash", "dustbin", "dump", "kasa", "ಕಸ", "ತ್ಯಾಜ್ಯ", "कचरा", "कूड़ा", "குப்பை", "చెత్త"],
  water: ["water", "tap", "pipe", "leak", "neeru", "ನೀರು", "ನಲ್ಲಿ", "पानी", "नल", "தண்ணீர்", "குழாய்", "నీరు", "నీళ్లు", "కుళాయి"],
  road: ["road", "pothole", "potholes", "street damage", "raste", "ರಸ್ತೆ", "ಗುಂಡಿ", "सड़क", "गड्ढा", "சாலை", "குழி", "రోడ్డు", "గుంత"],
  streetlight: ["street light", "streetlight", "light", "lamp", "deepa", "ದೀಪ", "बत्ती", "लाइट", "விளக்கு", "లైట్", "దీపం"],
  drainage: ["drain", "drainage", "sewage", "gutter", "charandi", "ಚರಂಡಿ", "नाली", "सीवर", "வடிகால்", "சாக்கடை", "డ్రైనేజీ", "మురుగు"],
};

function backupClassify(text = "") {
  const lower = text.toLowerCase();
  let category = "other";
  for (const [cat, words] of Object.entries(KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) { category = cat; break; }
  }
  // Language from the script used: Kannada letters, Devanagari letters, else English
  const language =
    /[ಀ-೿]/.test(text) ? "kn" :
    /[ఀ-౿]/.test(text) ? "te" :
    /[஀-௿]/.test(text) ? "ta" :
    /[ऀ-ॿ]/.test(text) ? "hi" : "en";
  return { category, urgency: "medium", summary: text || "Complaint with photo", language, confidence: 0.5 };
}

// Shared by the app, the operator mode and the SMS channel
async function createComplaint({ name, phone, text, lat, lng, file, channel, userId }) {
  let ai;
  try {
    ai = await classifyComplaint(text, file);
  } catch (err) {
    console.log("Gemini error, using backup keywords:", err.message);
    ai = backupClassify(text); // still routed, but marked for review
  }

  const category = DEPARTMENTS[ai.category] ? ai.category : "other";
  const language = MESSAGES[ai.language] ? ai.language : "en";
  const location = { lat: Number(lat) || null, lng: Number(lng) || null };

  // Duplicate merging: same category + still open + within 200 m
  if (location.lat && location.lng && category !== "other") {
    const openSameCategory = await Complaint.find({
      category,
      status: { $ne: "Resolved" },
      "location.lat": { $ne: null },
    });
    const existing = openSameCategory.find(
      (c) => distanceMeters(location, c.location) <= DUPLICATE_RADIUS_METERS
    );
    if (existing) {
      existing.reportCount = (existing.reportCount || 1) + 1;
      existing.reporters.push({ name, phone, text, at: new Date() });
      if (existing.reportCount >= 3) existing.urgency = "high";
      addHistory(existing, existing.status, `Another citizen reported it (${existing.reportCount} reports)`);
      await existing.save();
      const reply = messageFor({ ...existing.toObject(), language }, "merged");
      return { duplicate: true, complaint: existing, reply };
    }
  }

  const count = await Complaint.countDocuments();
  const complaint = new Complaint({
    complaintId: "CB" + (1001 + count),
    userId,
    name,
    phone,
    text,
    summary: ai.summary,
    category,
    urgency: ai.urgency,
    department: DEPARTMENTS[category],
    needsReview: (ai.confidence || 0) < 0.7,
    language,
    channel: channel || "app",
    location,
    photoBefore: toDataUrl(file),
    dueAt: computeDueAt(ai.urgency),
    reporters: [{ name, phone, text, at: new Date() }],
  });
  addHistory(complaint, "Submitted", `Routed to ${complaint.department}`);
  const reply = notify(complaint, "submitted");
  await complaint.save();
  return { duplicate: false, complaint, reply };
}

// Hide private details on public routes
function publicView(c) {
  const o = c.toObject ? c.toObject() : c;
  delete o.phone;
  delete o.reporters;
  delete o.name;
  return o;
}

// ---------- 5a. Citizen accounts: secure login ----------
// Passwords are never stored. We store a scrypt hash with a random salt (Node's built-in crypto).
const userSchema = new mongoose.Schema(
  {
    name: String,
    phone: { type: String, unique: true },
    passwordHash: String,
    salt: String,
  },
  { timestamps: true }
);
const User = mongoose.model("User", userSchema);

// Secret used to sign login tokens. Put a long random AUTH_SECRET in .env
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.AUTH_SECRET) console.log("Tip: add AUTH_SECRET to .env so logins survive a server restart.");
const TOKEN_DAYS = 7;

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  return { hash: crypto.scryptSync(password, salt, 64).toString("hex"), salt };
}

function passwordMatches(password, user) {
  const { hash } = hashPassword(password, user.salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(user.passwordHash || "", "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sign(data) {
  return crypto.createHmac("sha256", AUTH_SECRET).update(data).digest("base64url");
}

// Token = payload.signature  (payload holds id, name, phone and expiry; the signature stops tampering)
function makeToken(user) {
  const payload = Buffer.from(JSON.stringify({
    uid: String(user._id),
    name: user.name,
    phone: user.phone,
    exp: Date.now() + TOKEN_DAYS * 24 * 60 * 60 * 1000,
  })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readToken(token) {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

function requireCitizen(req, res, next) {
  const user = readToken((req.headers.authorization || "").replace("Bearer ", ""));
  if (!user) return res.status(401).json({ error: "Please log in to continue." });
  req.user = user;
  next();
}

// Lockout: 5 wrong passwords locks that account (or officer login from that device) for 10 minutes
const failedLogins = new Map();
const MAX_TRIES = 5;
const LOCK_MINUTES = 10;

function minutesLocked(key) {
  const f = failedLogins.get(key);
  return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60000) : 0;
}
function recordFailure(key) {
  const f = failedLogins.get(key) || { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= MAX_TRIES) {
    f.until = Date.now() + LOCK_MINUTES * 60 * 1000;
    f.count = 0;
  }
  failedLogins.set(key, f);
}

const PHONE_RE = /^[6-9]\d{9}$/; // Indian 10-digit mobile number
function cleanPhone(p) {
  return String(p || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
}

app.post("/api/auth/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const phone = cleanPhone(req.body.phone);
    const password = String(req.body.password || "");
    if (name.length < 2) return res.status(400).json({ error: "Enter your name." });
    if (!PHONE_RE.test(phone)) return res.status(400).json({ error: "Enter a valid 10-digit mobile number." });
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return res.status(400).json({ error: "Use at least 8 characters, with letters and numbers." });
    }
    if (await User.findOne({ phone })) {
      return res.status(409).json({ error: "An account with this number already exists. Log in instead." });
    }
    const { hash, salt } = hashPassword(password);
    const user = await User.create({ name, phone, passwordHash: hash, salt });
    res.status(201).json({ token: makeToken(user), name: user.name, phone: user.phone });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Could not create the account. Try again." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const phone = cleanPhone(req.body.phone);
    const password = String(req.body.password || "");
    const key = "citizen:" + phone;
    const locked = minutesLocked(key);
    if (locked) return res.status(429).json({ error: `Too many wrong attempts. Try again in ${locked} min.` });
    const user = await User.findOne({ phone });
    if (!user || !passwordMatches(password, user)) {
      recordFailure(key);
      return res.status(401).json({ error: "Wrong phone number or password." }); // same message either way
    }
    failedLogins.delete(key);
    res.json({ token: makeToken(user), name: user.name, phone: user.phone });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Could not log in. Try again." });
  }
});

// The logged-in citizen's own complaints
app.get("/api/my/complaints", requireCitizen, async (req, res) => {
  const complaints = await Complaint.find({ userId: req.user.uid }).sort({ createdAt: -1 });
  res.json(complaints.map(publicView));
});

// ---------- 5. Officer login (simple, for the prototype) ----------
const sessions = new Map(); // token -> department ("All" = senior officer)

function requireOfficer(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  const department = sessions.get(token);
  if (!department) return res.status(401).json({ error: "Please log in again." });
  req.department = department;
  next();
}

function canManage(req, complaint) {
  return req.department === "All" || req.department === complaint.department;
}

app.get("/api/departments", (req, res) => res.json(["All", ...DEPARTMENT_LIST]));

app.post("/api/login", (req, res) => {
  const { department, password } = req.body;
  const key = "officer:" + req.ip;
  const locked = minutesLocked(key);
  if (locked) return res.status(429).json({ error: `Too many wrong attempts. Try again in ${locked} min.` });
  if (password !== (process.env.ADMIN_PASSWORD || "admin123")) {
    recordFailure(key);
    return res.status(401).json({ error: "Wrong password." });
  }
  failedLogins.delete(key);
  if (department !== "All" && !DEPARTMENT_LIST.includes(department)) {
    return res.status(400).json({ error: "Choose a department." });
  }
  const token = crypto.randomBytes(16).toString("hex");
  sessions.set(token, department);
  res.json({ token, department });
});

// ---------- 6. Citizen routes ----------
app.get("/", (req, res) => res.send("CivicBridge AI server is running"));

// App and CSC/panchayat operator submissions
// Logged-in citizens (and CSC/panchayat operators) submit complaints
app.post("/api/complaints", requireCitizen, upload.single("photo"), async (req, res) => {
  try {
    const { text, lat, lng, channel } = req.body;
    if (!text && !req.file) {
      return res.status(400).json({ error: "Please describe the problem or add a photo." });
    }
    const operator = channel === "operator";
    // Normal citizens: name and phone come from their account, not from the form
    const name = operator ? req.body.name : req.user.name;
    const phone = operator ? cleanPhone(req.body.phone) : req.user.phone;
    if (operator && !PHONE_RE.test(phone)) {
      return res.status(400).json({ error: "Enter the citizen's valid 10-digit mobile number." });
    }
    const result = await createComplaint({
      name, phone, text, lat, lng, file: req.file,
      channel: operator ? "operator" : "app",
      userId: req.user.uid,
    });
    res.status(result.duplicate ? 200 : 201).json({
      duplicate: result.duplicate,
      reply: result.reply,
      ...publicView(result.complaint),
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  }
});

// Track one complaint (login needed; no names or phone numbers shown)
app.get("/api/complaints/:id", requireCitizen, async (req, res) => {
  const complaint = await Complaint.findOne({ complaintId: req.params.id });
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  res.json(publicView(complaint));
});

// Citizen feedback after "Resolved"
async function applyFeedback(complaint, fixed) {
  if (fixed) {
    complaint.feedback = "confirmed";
    addHistory(complaint, "Resolved", "Citizen confirmed the fix");
    return notify(complaint, "confirmed");
  }
  complaint.feedback = "reopened";
  complaint.status = "In Progress";
  complaint.reopenCount = (complaint.reopenCount || 0) + 1;
  complaint.escalated = false;
  complaint.dueAt = computeDueAt(complaint.urgency);
  addHistory(complaint, "In Progress", "Citizen said it is NOT fixed, reopened");
  return notify(complaint, "reopened");
}

// Only the citizen (or operator) who filed the complaint can confirm or reopen it
app.post("/api/complaints/:id/feedback", requireCitizen, async (req, res) => {
  const complaint = await Complaint.findOne({ complaintId: req.params.id });
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  if (complaint.userId !== req.user.uid) {
    return res.status(403).json({ error: "Only the person who reported this complaint can give feedback." });
  }
  if (complaint.status !== "Resolved" || complaint.feedback) {
    return res.status(400).json({ error: "Feedback can be given only once, after the complaint is resolved." });
  }
  await applyFeedback(complaint, req.body.fixed === true);
  await complaint.save();
  res.json(publicView(complaint));
});

// ---------- 7. Keypad phone channel (SMS) ----------
// A real SMS gateway (Twilio / Exotel) would call this URL when an SMS arrives.
// Body: { from: "9876543210", body: "text of the SMS" }  -> returns { reply }
const YES_WORDS = ["YES", "Y", "HAAN", "HAN", "HOUDU", "AAM", "AVUNU", "हाँ", "हां", "ಹೌದು", "ஆம்", "అవును"];
const NO_WORDS = ["NO", "N", "NAHI", "ILLA", "ILLAI", "KADU", "नहीं", "ಇಲ್ಲ", "இல்லை", "కాదు"];

app.post("/api/sms", async (req, res) => {
  try {
    const from = String(req.body.from || "").trim();
    const body = String(req.body.body || "").trim();
    if (!from || !body) {
      return res.json({ reply: "CivicBridge: send your problem in any language. Send STATUS <ID> to check a complaint." });
    }
    const word = body.toUpperCase();

    // YES / NO after a complaint was resolved
    if (YES_WORDS.includes(word) || NO_WORDS.includes(word)) {
      const complaint = await Complaint.findOne({ phone: from, status: "Resolved", feedback: null }).sort({ updatedAt: -1 });
      if (!complaint) return res.json({ reply: "No resolved complaint is waiting for your reply." });
      const reply = await applyFeedback(complaint, YES_WORDS.includes(word));
      await complaint.save();
      return res.json({ reply });
    }

    // STATUS CB1003
    if (word.startsWith("STATUS")) {
      const id = word.replace("STATUS", "").trim();
      const complaint = await Complaint.findOne({ complaintId: id });
      if (!complaint) return res.json({ reply: `Complaint ${id || "?"} not found. Example: STATUS CB1001` });
      return res.json({ reply: messageFor(complaint, "status") });
    }

    // Anything else = a new complaint
    const result = await createComplaint({ name: "SMS user", phone: from, text: body, channel: "sms" });
    res.json({ reply: result.reply, complaintId: result.complaint.complaintId });
  } catch (err) {
    console.log(err);
    res.status(500).json({ reply: "Sorry, something went wrong. Please try again." });
  }
});

// ---------- 8. Officer routes (login needed) ----------
app.get("/api/admin/complaints", requireOfficer, async (req, res) => {
  const filter = req.department === "All" ? {} : { department: req.department };
  const complaints = await Complaint.find(filter).sort({ createdAt: -1 });
  res.json(complaints);
});

// Move to In Progress (or back to Submitted)
app.patch("/api/complaints/:id/status", requireOfficer, async (req, res) => {
  if (!["Submitted", "In Progress"].includes(req.body.status)) {
    return res.status(400).json({ error: "Use the Resolve button with a photo to resolve." });
  }
  const complaint = await Complaint.findOne({ complaintId: req.params.id });
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  if (!canManage(req, complaint)) return res.status(403).json({ error: "This complaint belongs to another department." });
  complaint.status = req.body.status;
  addHistory(complaint, req.body.status, `Updated by ${req.department}`);
  if (req.body.status === "In Progress") notify(complaint, "inprogress");
  await complaint.save();
  res.json(complaint);
});

// Resolve with an "after" photo as proof
app.post("/api/complaints/:id/resolve", requireOfficer, upload.single("photo"), async (req, res) => {
  const complaint = await Complaint.findOne({ complaintId: req.params.id });
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  if (!canManage(req, complaint)) return res.status(403).json({ error: "This complaint belongs to another department." });
  if (!req.file) return res.status(400).json({ error: "Upload an 'after' photo as proof of the fix." });
  complaint.status = "Resolved";
  complaint.photoAfter = toDataUrl(req.file);
  complaint.feedback = null;
  addHistory(complaint, "Resolved", `Fixed by ${complaint.department}, photo proof added`);
  notify(complaint, "resolved");
  await complaint.save();
  res.json(complaint);
});

// Fix a wrong AI decision: change the category (and so the department)
app.patch("/api/complaints/:id/category", requireOfficer, async (req, res) => {
  const category = req.body.category;
  if (!CATEGORIES.includes(category)) return res.status(400).json({ error: "Unknown category" });
  const complaint = await Complaint.findOne({ complaintId: req.params.id });
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  if (!canManage(req, complaint)) return res.status(403).json({ error: "This complaint belongs to another department." });
  complaint.category = category;
  complaint.department = DEPARTMENTS[category];
  complaint.needsReview = false;
  addHistory(complaint, complaint.status, `Officer re-routed it to ${complaint.department}`);
  await complaint.save();
  res.json(complaint);
});

// ---------- 9. Auto-escalation: checks every 30 seconds ----------
setInterval(async () => {
  try {
    const overdue = await Complaint.find({
      status: { $ne: "Resolved" },
      escalated: false,
      dueAt: { $lte: new Date() },
    });
    for (const c of overdue) {
      c.escalated = true;
      c.urgency = "high";
      addHistory(c, c.status, "Not fixed in time, escalated to senior officer");
      notify(c, "escalated");
      await c.save();
    }
  } catch (err) {
    console.log("Escalation check error:", err.message);
  }
}, 30 * 1000);

// ---------- 10. Start the server ----------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
