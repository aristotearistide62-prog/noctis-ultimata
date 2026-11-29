const express = require("express");
const path = require("path");
const fs = require("fs");
const PDFDocument = require("pdfkit");
require("dotenv").config();

const app = express();
const PORT = 4000;

const QWEN_URL = "http://127.0.0.1:8080/v1/chat/completions";
const SEARCH_URL = "http://127.0.0.1:3000/api/search";


app.use((req, res, next) => {
  console.log("[CONNEXION]", req.method, req.url, "Origin:", req.headers.origin);
  next();
});

app.use(express.json({ limit: "10mb" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});


app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

app.get("/api/status", async (req, res) => {
  let qwen = false;
  let search = false;

  try {
    const r = await fetch("http://127.0.0.1:8080/health");
    qwen = r.ok;
  } catch {}

  try {
    const r = await fetch("http://127.0.0.1:3000/health");
    search = r.ok;
  } catch {}

  res.json({ noctis: true, qwen, search });
});

app.post("/api/chat", async (req, res) => {
  try {
    const messages = req.body.messages;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Messages manquants." });
    }

    const response = await fetch(QWEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen",
        messages,
        temperature: 0.7,
        max_tokens: 1200
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(502).json({ error: "Erreur du moteur Qwen." });
    }

    res.json({
      reply: data.choices?.[0]?.message?.content || "Aucune réponse."
    });
  } catch (error) {
    res.status(503).json({
      error: "Qwen est indisponible. Vérifie son serveur."
    });
  }
});

app.get("/api/search", async (req, res) => {
  try {
    const q = (req.query.q || "").trim();

    if (!q) {
      return res.status(400).json({ error: "Question manquante." });
    }

    const response = await fetch(
      SEARCH_URL + "?q=" + encodeURIComponent(q)
    );

    const data = await response.json();
    res.status(response.status).json(data);
  } catch {
    res.status(503).json({ error: "Recherche indisponible." });
  }
});

app.post("/api/website", async (req, res) => {
  try {
    const prompt = String(req.body.prompt || "").slice(0, 5000);

    const response = await fetch(QWEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen",
        messages: [
          {
            role: "system",
            content: "Tu es développeur web. Produis un document HTML complet et autonome. Réponds uniquement avec le code HTML."
          },
          { role: "user", content: prompt }
        ],
        temperature: 0.5,
        max_tokens: 3000
      })
    });

    const data = await response.json();
    const html = data.choices?.[0]?.message?.content || "";

    res.json({ html });
  } catch {
    res.status(503).json({ error: "Création du site impossible." });
  }
});

app.post("/api/pdf", (req, res) => {
  try {
    const text = String(req.body.text || "").slice(0, 50000);

    if (!text.trim()) {
      return res.status(400).json({ error: "Document vide." });
    }

    const folder = path.join(__dirname, "generated");
    fs.mkdirSync(folder, { recursive: true });

    const filename = "noctis-" + Date.now() + ".pdf";
    const filePath = path.join(folder, filename);

    const doc = new PDFDocument();
    const stream = fs.createWriteStream(filePath);

    doc.pipe(stream);
    doc.fontSize(12).text(text, {
      align: "left",
      lineGap: 5
    });
    doc.end();

    stream.on("finish", () => {
      res.json({ url: "/generated/" + filename });
    });

    stream.on("error", () => {
      res.status(500).json({ error: "Erreur de création PDF." });
    });
  } catch {
    res.status(500).json({ error: "Erreur PDF." });
  }
});

app.use("/generated", express.static(path.join(__dirname, "generated")));
app.use(express.static(path.join(__dirname, "public")));

app.listen(PORT, "0.0.0.0", () => {
  console.log("NOCTIS ULTIMATE actif sur http://127.0.0.1:" + PORT);
});
