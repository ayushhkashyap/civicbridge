// CivicBridge AI - backend server
// Run with:  node server.js   (from inside the server folder)

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const multer = require("multer");
const { GoogleGenerativeAI } = require("@google/generative-ai");

const app = express();
app.use(cors());
app.use(express.json());

// Photos are kept in memory just long enough to send to Gemini (max 5 MB)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// ---------- 1. Database ----------
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.log("MongoDB error:", err.message));

const complaintSchema = new mongoose.Schema(
  {
    complaintId: String,          // e.g. CB1042
    name: String,
    phone: String,
    text: String,                 // what the citizen typed or said (any language)
    summary: String,              // short English summary from AI
    category: String,             // garbage, road, streetlight, ...
    urgency: String,              // low, medium, high
    department: String,           // where it was routed
    needsReview: Boolean,         // true if the AI was unsure
    location: { lat: Number, lng: Number },
    status: { type: String, default: "Submitted" },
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

// ---------- 3. Gemini AI ----------
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
// If Google renames models, change GEMINI_MODEL in .env (check aistudio.google.com)
const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.5-flash";

async function classifyComplaint(text, photo) {
  const model = genAI.getGenerativeModel({
    model: MODEL_NAME,
    generationConfig: { responseMimeType: "application/json" },
  });

  const prompt = `You are an assistant for a civic complaint system in Karnataka, India.
The complaint may be in Kannada, Hindi or English. A photo may also be attached.
Classify it into exactly ONE category from this list:
garbage, road, streetlight, water, drainage, other.
Reply ONLY with JSON in this format:
{"category": "...", "urgency": "low|medium|high", "summary": "one short English sentence", "confidence": 0.0-1.0}

Complaint: """${text || "(no text, see photo)"}"""`;

  const parts = [{ text: prompt }];
  if (photo) {
    parts.push({
      inlineData: { data: photo.buffer.toString("base64"), mimeType: photo.mimetype },
    });
  }

  const result = await model.generateContent(parts);
  return JSON.parse(result.response.text());
}

// ---------- 4. API routes ----------

// Health check: open http://localhost:5000 in the browser
app.get("/", (req, res) => res.send("CivicBridge AI server is running"));

// Citizen submits a complaint (text + optional photo + location)
app.post("/api/complaints", upload.single("photo"), async (req, res) => {
  try {
    const { name, phone, text, lat, lng } = req.body;
    if (!text && !req.file) {
      return res.status(400).json({ error: "Please describe the problem or add a photo." });
    }

    // Ask the AI; if it fails, still save the complaint for manual review
    let ai = { category: "other", urgency: "medium", summary: text, confidence: 0 };
    try {
      ai = await classifyComplaint(text, req.file);
    } catch (err) {
      console.log("Gemini error:", err.message);
    }

    const category = DEPARTMENTS[ai.category] ? ai.category : "other";
    const count = await Complaint.countDocuments();

    const complaint = await Complaint.create({
      complaintId: "CB" + (1001 + count),
      name,
      phone,
      text,
      summary: ai.summary,
      category,
      urgency: ai.urgency,
      department: DEPARTMENTS[category],
      needsReview: (ai.confidence || 0) < 0.7,
      location: { lat: Number(lat) || null, lng: Number(lng) || null },
    });

    res.status(201).json(complaint);
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  }
});

// Admin dashboard: list all complaints, newest first
app.get("/api/complaints", async (req, res) => {
  const complaints = await Complaint.find().sort({ createdAt: -1 });
  res.json(complaints);
});

// Citizen tracks one complaint by its ID, e.g. /api/complaints/CB1001
app.get("/api/complaints/:id", async (req, res) => {
  const complaint = await Complaint.findOne({ complaintId: req.params.id });
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  res.json(complaint);
});

// Admin updates the status (Submitted -> In Progress -> Resolved)
app.patch("/api/complaints/:id/status", async (req, res) => {
  const allowed = ["Submitted", "In Progress", "Resolved"];
  if (!allowed.includes(req.body.status)) {
    return res.status(400).json({ error: "Status must be one of: " + allowed.join(", ") });
  }
  const complaint = await Complaint.findOneAndUpdate(
    { complaintId: req.params.id },
    { status: req.body.status },
    { new: true }
  );
  if (!complaint) return res.status(404).json({ error: "Complaint not found" });
  res.json(complaint);
});

// ---------- 5. Start the server ----------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
