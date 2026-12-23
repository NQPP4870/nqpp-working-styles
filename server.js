// NQPP working styles: serves the pages and saves results.
// No dependencies. Results are stored as JSON files in a private GitHub repository.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const TOKEN = process.env.GITHUB_TOKEN || "";
const REPO = process.env.RESULTS_REPO || "NQPP4870/nqpp-working-styles-results";
const ADMIN = process.env.ADMIN_KEY || "";
const API = process.env.GITHUB_API || "https://api.github.com";

const FILES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/disc.html": ["disc.html", "text/html; charset=utf-8"],
  "/four-letter.html": ["four-letter.html", "text/html; charset=utf-8"],
  "/results.html": ["results.html", "text/html; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/common.js": ["common.js", "text/javascript; charset=utf-8"],
};

function send(res, code, body, type) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, {
    "Content-Type": type || "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": type && !type.startsWith("text/html") ? "public, max-age=300" : "no-store",
  });
  res.end(data);
}

// At most 30 saves an hour from one address.
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 30;
}

const int = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null);
const text = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

// Builds the stored record field by field, so nothing unexpected is kept.
function clean(b) {
  if (!b || b.consent !== true) return null;
  if (b.test !== "disc" && b.test !== "four-letter") return null;
  const name = text(b.name, 80);
  if (!name) return null;
  const keys = b.test === "disc" ? ["D", "I", "S", "C"] : ["E", "S", "T", "J"];
  const scores = {};
  for (const k of keys) { const v = int(b.scores && b.scores[k], 0, 100); if (v === null) return null; scores[k] = v; }
  const rec = {
    test: b.test, version: int(b.version, 1, 99) || 1, name,
    group: ["staff", "candidate", "sample"].includes(b.group) ? b.group : "",
    team: text(b.team, 40),
    type: /^[A-Za-z]{1,4}$/.test(b.type || "") ? b.type : "",
    scores, consent: true,
    takenAt: text(b.at, 30), receivedAt: new Date().toISOString(),
  };
  const f = b.flags || {};
  rec.flags = { check: f.check === "check" ? "check" : "ok", seconds: int(f.seconds, 0, 86400) || 0 };
  if (b.test === "disc") {
    const tally = (o) => { const out = {}; for (const k of keys) out[k] = int(o && o[k], 0, 48) || 0; return out; };
    const picks = (a) => (Array.isArray(a) ? a.slice(0, 48).map((x) => (keys.includes(x) ? x : "")) : []);
    rec.most = tally(b.most); rec.least = tally(b.least);
    rec.shows = keys.includes(b.shows) ? b.shows : ""; rec.instinct = keys.includes(b.instinct) ? b.instinct : "";
    rec.flags.overlap = Number.isFinite(f.overlap) ? Math.round(f.overlap * 100) / 100 : 0;
    rec.answers = { most: picks(b.answers && b.answers.most), least: picks(b.answers && b.answers.least) };
  } else {
    rec.flags.contradictions = int(f.contradictions, 0, 20) || 0;
    rec.flags.sameAnswerShare = Number.isFinite(f.sameAnswerShare) ? Math.round(f.sameAnswerShare * 100) / 100 : 0;
    rec.answers = Array.isArray(b.answers) ? b.answers.slice(0, 96).map((x) => int(x, 1, 5) || 0) : [];
  }
  return rec;
}

function gh(pathname, init = {}) {
  return fetch(API + "/repos/" + REPO + pathname, {
    ...init,
    headers: { Authorization: "Bearer " + TOKEN, "User-Agent": "nqpp-working-styles", Accept: init.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "Content-Type": "application/json" },
  });
}

async function store(rec) {
  const file = rec.receivedAt.replace(/[:.]/g, "-") + "-" + rec.test + "-" + crypto.randomBytes(3).toString("hex") + ".json";
  const r = await gh("/contents/results/" + file, {
    method: "PUT",
    body: JSON.stringify({ message: "Add " + rec.test + " result", content: Buffer.from(JSON.stringify(rec, null, 2)).toString("base64") }),
  });
  if (!r.ok) throw new Error("storage answered " + r.status);
}

let cache = { at: 0, rows: [] };
async function list() {
  if (Date.now() - cache.at < 30000) return cache.rows;
  const r = await gh("/contents/results");
  if (r.status === 404) return [];
  if (!r.ok) throw new Error("storage answered " + r.status);
  const files = (await r.json()).filter((f) => f.type === "file" && f.name.endsWith(".json"));
  const rows = [];
  for (let i = 0; i < files.length; i += 8) {
    const part = await Promise.all(files.slice(i, i + 8).map(async (f) => {
      const x = await gh("/contents/results/" + f.name, { raw: true });
      try { return x.ok ? JSON.parse(await x.text()) : null; } catch (e) { return null; }
    }));
    rows.push(...part.filter(Boolean));
  }
  rows.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));
  cache = { at: Date.now(), rows };
  return rows;
}

function body(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > max) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function isAdmin(req) {
  const given = Buffer.from(String(req.headers["x-admin-key"] || "")), want = Buffer.from(ADMIN);
  return ADMIN.length >= 8 && given.length === want.length && crypto.timingSafeEqual(given, want);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/api/health") return send(res, 200, { ok: true, storage: Boolean(TOKEN), admin: ADMIN.length >= 8 });
    if (url.pathname === "/api/results" && req.method === "POST") {
      const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
      if (limited(ip)) return send(res, 429, { saved: false, reason: "too many" });
      let parsed; try { parsed = JSON.parse(await body(req, 30000)); } catch (e) { return send(res, 400, { saved: false, reason: "bad request" }); }
      const rec = clean(parsed);
      if (!rec) return send(res, 400, { saved: false, reason: "not valid or no consent" });
      if (!TOKEN) return send(res, 503, { saved: false, reason: "storage not set up" });
      await store(rec); cache.at = 0;
      return send(res, 201, { saved: true });
    }
    if (url.pathname === "/api/results" && req.method === "GET") {
      if (!isAdmin(req)) return send(res, 401, { error: "passcode needed" });
      if (!TOKEN) return send(res, 503, { error: "storage not set up" });
      return send(res, 200, { results: await list() });
    }
    const f = FILES[url.pathname];
    if (f && (req.method === "GET" || req.method === "HEAD")) return send(res, 200, fs.readFileSync(path.join(__dirname, f[0])), f[1]);
    return send(res, 404, "Not found", "text/plain; charset=utf-8");
  } catch (e) {
    console.error(e.message);
    return send(res, 500, { saved: false, error: "server error" });
  }
}).listen(PORT, () => console.log("listening on " + PORT));
