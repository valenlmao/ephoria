const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3001;

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const UPLOADS_DIR = path.join(ROOT, "uploads");
const PUBLIC_DIR = path.join(ROOT, "public");
const DB_PATH = path.join(DATA_DIR, "projects.json");

for (const dir of [DATA_DIR, UPLOADS_DIR, PUBLIC_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

app.use(express.json({ limit: "2mb" }));

// Real Account & Session Engine (Node built-in crypto: scrypt + SHA-256 hashed session tokens)
const ACCOUNTS_PATH = path.join(DATA_DIR, "accounts.json");
const SESSIONS_PATH = path.join(DATA_DIR, "sessions.json");
const SESSION_COOKIE = "ephoria_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const HANDLE_RE = /^[a-zA-Z0-9._-]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHashHex) {
  if (!password || !salt || !expectedHashHex) return false;
  try {
    const derived = crypto.scryptSync(String(password), String(salt), 64);
    const expected = Buffer.from(String(expectedHashHex), "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

function getSeedAccounts() {
  const now = Date.now();
  const day = 86400 * 1000;
  const demoPw = hashPassword("ephoria-local");
  const reserved = () => hashPassword(crypto.randomBytes(24).toString("hex"));
  return {
    accounts: [
      { id: "ac_nina", handle: "nina.wav", email: "nina.wav@ephoria.local", ...reserved(), role: "member", createdAt: new Date(now - 42 * day).toISOString() },
      { id: "ac_kaito", handle: "kaito", email: "kaito@ephoria.local", ...reserved(), role: "member", createdAt: new Date(now - 38 * day).toISOString() },
      { id: "ac_ravi", handle: "ravi", email: "ravi@ephoria.local", ...reserved(), role: "member", createdAt: new Date(now - 24 * day).toISOString() },
      { id: "ac_sora", handle: "sora", email: "sora@ephoria.local", ...reserved(), role: "member", createdAt: new Date(now - 19 * day).toISOString() },
      { id: "ac_you", handle: "you", email: "you@ephoria.local", ...demoPw, role: "member", createdAt: new Date(now - 1 * day).toISOString() },
    ],
  };
}

function readAccounts() {
  if (!fs.existsSync(ACCOUNTS_PATH)) {
    const seed = getSeedAccounts();
    writeJsonAtomic(ACCOUNTS_PATH, seed);
    return seed;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(ACCOUNTS_PATH, "utf8"));
    if (!parsed || !Array.isArray(parsed.accounts)) throw new Error("Invalid shape");
    return parsed;
  } catch {
    const seed = getSeedAccounts();
    writeJsonAtomic(ACCOUNTS_PATH, seed);
    return seed;
  }
}

function writeAccounts(data) {
  writeJsonAtomic(ACCOUNTS_PATH, data);
}

function readSessions() {
  if (!fs.existsSync(SESSIONS_PATH)) return { sessions: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(SESSIONS_PATH, "utf8"));
    if (!parsed || !Array.isArray(parsed.sessions)) return { sessions: [] };
    return parsed;
  } catch {
    return { sessions: [] };
  }
}

function writeSessions(data) {
  writeJsonAtomic(SESSIONS_PATH, data);
}

function sanitizeAccount(acc) {
  if (!acc) return null;
  return {
    id: acc.id,
    handle: acc.handle,
    email: acc.email,
    role: acc.role || "member",
    createdAt: acc.createdAt,
  };
}

function parseCookies(header) {
  const out = {};
  if (!header || typeof header !== "string") return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    try { out[key] = decodeURIComponent(val); } catch { out[key] = val; }
  }
  return out;
}

function setSessionCookie(res, token) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`);
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function parseUserAgentLabel(ua) {
  const s = String(ua || "");
  if (!s) return "Unknown device";
  if (/curl|httpie|node-fetch|undici|postman/i.test(s)) return "API client";
  let browser = "Browser";
  if (/Edg\//i.test(s)) browser = "Edge";
  else if (/Chrome\//i.test(s) && !/Chromium/i.test(s)) browser = "Chrome";
  else if (/Firefox\//i.test(s)) browser = "Firefox";
  else if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) browser = "Safari";

  let os = "";
  if (/iPhone|iPad/i.test(s)) os = "iOS";
  else if (/Android/i.test(s)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(s)) os = "macOS";
  else if (/Windows/i.test(s)) os = "Windows";
  else if (/Linux/i.test(s)) os = "Linux";

  return os ? `${browser} on ${os}` : browser;
}

function getSessionId(sess) {
  return sess.id || `se_${String(sess.tokenHash || "").slice(0, 12)}`;
}

function createSession(account, res, req = null) {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const sdb = readSessions();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  sdb.sessions = sdb.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
  sdb.sessions.push({
    id: `se_${now.toString(36)}_${crypto.randomBytes(4).toString("hex")}`,
    tokenHash: hashToken(rawToken),
    userId: account.id,
    handle: account.handle,
    userAgent: sanitizeText(req?.headers?.["user-agent"] || "", 240),
    createdAt: nowIso,
    lastSeenAt: nowIso,
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  });
  writeSessions(sdb);
  setSessionCookie(res, rawToken);
}

function revokeCurrentSession(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE];
  if (rawToken) {
    const th = hashToken(rawToken);
    const sdb = readSessions();
    sdb.sessions = sdb.sessions.filter((s) => s.tokenHash !== th);
    writeSessions(sdb);
  }
  clearSessionCookie(res);
}

function revokeAllUserSessions(userId) {
  const sdb = readSessions();
  sdb.sessions = sdb.sessions.filter((s) => s.userId !== userId);
  writeSessions(sdb);
}

const authRateBuckets = new Map();
function checkAuthRateLimit(req, res) {
  const ip = req.ip || req.socket?.remoteAddress || "local";
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxAttempts = 20;
  const prev = (authRateBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxAttempts) {
    res.status(429).json({ error: "Too many attempts. Please wait a minute and try again." });
    return false;
  }
  prev.push(now);
  authRateBuckets.set(ip, prev);
  return true;
}

// Attach authenticated user from HttpOnly session cookie
app.use((req, res, next) => {
  req.authUser = null;
  req.authSessionId = null;
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return next();
  const th = hashToken(rawToken);
  const sdb = readSessions();
  const now = Date.now();
  const sess = sdb.sessions.find((s) => s.tokenHash === th && new Date(s.expiresAt).getTime() > now);
  if (!sess) return next();
  const adb = readAccounts();
  const acc = adb.accounts.find((a) => a.id === sess.userId);
  if (acc) {
    req.authUser = sanitizeAccount(acc);
    req.authSessionId = getSessionId(sess);
    if (req.path.startsWith("/api/")) {
      const lastSeenMs = sess.lastSeenAt ? new Date(sess.lastSeenAt).getTime() : 0;
      if (now - lastSeenMs > 5 * 60 * 1000) {
        sess.lastSeenAt = new Date(now).toISOString();
        if (!sess.id) sess.id = req.authSessionId;
        writeSessions(sdb);
      }
    }
  }
  next();
});

function requireAuth(req, res, next) {
  if (!req.authUser) {
    return res.status(401).json({ error: "Sign in required." });
  }
  next();
}

// Strict direct upload policy: .mp3 audio and standard raster images only.
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);
const AUDIO_EXTENSIONS = new Set([".mp3"]);
const AUDIO_MIMES = new Set(["audio/mpeg", "audio/mp3", "audio/x-mpeg", "audio/x-mp3"]);
const VALID_VISIBILITY = new Set(["public", "unlisted", "private"]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

function sanitizeText(val, maxLen = 4000) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function sanitizeHandle(raw, fallback = "you") {
  const cleaned = sanitizeText(raw, 32).replace(/[^a-zA-Z0-9._-]/g, "");
  return cleaned || fallback;
}

function isValidUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function detectPlatform(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./, "").toLowerCase();
    if (host.includes("drive.google.com")) return "Google Drive";
    if (host.includes("dropbox.com")) return "Dropbox";
    if (host.includes("mega.nz") || host.includes("mega.io")) return "MEGA";
    if (host.includes("soundcloud.com")) return "SoundCloud";
    if (host.includes("github.com")) return "GitHub";
    if (host.includes("bandcamp.com")) return "Bandcamp";
    if (host.includes("gumroad.com")) return "Gumroad";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "YouTube";
    return host;
  } catch {
    return "Link";
  }
}

function isSafeUploadedFile(filename) {
  if (typeof filename !== "string" || !filename) return false;
  const base = path.basename(filename);
  if (base !== filename || base.includes("..")) return false;
  const ext = path.extname(base).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext) && !AUDIO_EXTENSIONS.has(ext)) return false;
  return fs.existsSync(path.join(UPLOADS_DIR, base));
}

const CATBOX_API_URL = process.env.CATBOX_API_URL || "https://catbox.moe/user/api.php";
const CATBOX_USERHASH = process.env.CATBOX_USERHASH || "";

function isValidCatboxUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && (u.hostname === "files.catbox.moe" || u.hostname.endsWith(".catbox.moe"));
  } catch {
    return false;
  }
}

function resolveUploadedMedia(obj, allowedExts) {
  if (!obj || typeof obj !== "object") return null;
  const clamp = (v, min, max, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const extra = {};
  if (obj.scale !== undefined || obj.posX !== undefined || obj.posY !== undefined) {
    extra.scale = Number(clamp(obj.scale, 1, 2.5, 1).toFixed(2));
    extra.posX = Math.round(clamp(obj.posX, 0, 100, 50));
    extra.posY = Math.round(clamp(obj.posY, 0, 100, 50));
  }
  if (typeof obj.url === "string" && isValidCatboxUrl(obj.url)) {
    const u = new URL(obj.url.trim());
    const fn = path.basename(u.pathname);
    if (!fn || !allowedExts.has(path.extname(fn).toLowerCase())) return null;
    return {
      filename: fn,
      originalName: sanitizeText(obj.originalName || fn, 120),
      url: u.toString(),
      size: Number(obj.size) || 0,
      host: "catbox",
      ...extra,
    };
  }
  if (typeof obj.filename === "string") {
    const fn = path.basename(obj.filename);
    if (isSafeUploadedFile(fn) && allowedExts.has(path.extname(fn).toLowerCase())) {
      return {
        filename: fn,
        originalName: sanitizeText(obj.originalName || fn, 120),
        url: `/uploads/${fn}`,
        size: Number(obj.size) || 0,
        ...extra,
      };
    }
  }
  return null;
}

async function uploadToCatbox(buffer, filename, mimeType) {
  const form = new FormData();
  form.append("reqtype", "fileupload");
  if (CATBOX_USERHASH) form.append("userhash", CATBOX_USERHASH);
  form.append("fileToUpload", new Blob([buffer], { type: mimeType || "application/octet-stream" }), filename);

  const resp = await fetch(CATBOX_API_URL, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60000),
  });
  const text = (await resp.text()).trim();
  if (!resp.ok || !isValidCatboxUrl(text)) {
    throw new Error(text || `Catbox HTTP ${resp.status}`);
  }
  return text;
}

function matchesImageMagic(buf) {
  if (!buf || buf.length < 12) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) return true;
  const ascii6 = buf.subarray(0, 6).toString("ascii");
  if (ascii6 === "GIF87a" || ascii6 === "GIF89a") return true;
  return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
}

function matchesMp3Magic(buf) {
  if (!buf || buf.length < 4) return false;
  const scanLimit = Math.min(buf.length - 4, 2048);
  for (let i = 0; i <= scanLimit; i++) {
    if (buf[i] === 0x49 && buf[i + 1] === 0x44 && buf[i + 2] === 0x33) return true;
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
      const versionBits = (buf[i + 1] >> 3) & 0x03;
      const layerBits = (buf[i + 1] >> 1) & 0x03;
      if (versionBits !== 0x01 && layerBits !== 0x00) return true;
    }
  }
  return false;
}

function generatePeaks(seedStr, bars = 72) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const peaks = [];
  for (let i = 0; i < bars; i++) {
    h = Math.imul(h ^ (i * 41), 1664525) + 1013904223;
    const r = ((h >>> 0) % 1000) / 1000;
    const t = i / (bars - 1);
    const env = 0.4 + 0.6 * Math.sin(t * Math.PI);
    peaks.push(Number(Math.max(0.14, Math.min(1, env * (0.3 + 0.7 * r))).toFixed(3)));
  }
  return peaks;
}

function makeShareKey() {
  return crypto.randomBytes(6).toString("hex");
}

function getSeedData() {
  const now = Date.now();
  const hr = 3600 * 1000;
  return {
    projects: [
      {
        id: "pr_late_transit",
        title: "Late Transit — Tape Sketches",
        artist: "nina.wav",
        owner: "nina.wav",
        description: "Work-in-progress EP sketches. Switch between v1 and v2 on track 01 to compare the kick low-end carve.",
        visibility: "public",
        shareKey: "lt94ab2c",
        allowDownload: true,
        cover: {
          filename: "seed-cover-demo.png",
          originalName: "late-transit-cover.png",
          url: "/uploads/seed-cover-demo.png",
          size: 353556,
        },
        links: [
          { label: "Full Stems (Google Drive)", url: "https://drive.google.com/", platform: "Google Drive" },
        ],
        tracks: [
          {
            id: "tr_lt_01",
            title: "Late Transit (Rough Mix)",
            bpm: "84",
            key: "F min",
            notes: "Verse progression: Fm9 → EbMaj9 → DbMaj9 → Cm11\nCheck low-mid buildup around 280 Hz between the Rhodes and kick.",
            activeVersionId: "v_lt_02",
            versions: [
              {
                id: "v_lt_01",
                label: "v1 · Raw sketch",
                filename: "seed-rainy-demo.mp3",
                originalName: "late-transit-v1.mp3",
                url: "/uploads/seed-rainy-demo.mp3",
                size: 183484,
                duration: 11.4,
                peaks: generatePeaks("late-transit-v1"),
                createdAt: new Date(now - 26 * hr).toISOString(),
              },
              {
                id: "v_lt_02",
                label: "v2 · Softer kick & tilt",
                filename: "seed-rainy-demo.mp3",
                originalName: "late-transit-v2.mp3",
                url: "/uploads/seed-rainy-demo.mp3",
                size: 183484,
                duration: 11.4,
                peaks: generatePeaks("late-transit-v2-warm"),
                createdAt: new Date(now - 6 * hr).toISOString(),
              },
            ],
            comments: [
              {
                id: "tc_101",
                author: "ravi",
                body: "Chord turnaround here sits way cleaner in v2.",
                timestamp: 3,
                createdAt: new Date(now - 4 * hr).toISOString(),
              },
              {
                id: "tc_102",
                author: "kaito",
                body: "Try a touch of room hiss fading out at the bar line.",
                timestamp: 8,
                createdAt: new Date(now - 2 * hr).toISOString(),
              },
            ],
          },
          {
            id: "tr_lt_02",
            title: "Glass Rhodes Idea",
            bpm: "76",
            key: "C maj",
            notes: "Arpeggiated electric piano bed — thinking of closing the EP with this.",
            activeVersionId: "v_gr_01",
            versions: [
              {
                id: "v_gr_01",
                label: "v1 · Dry + ping delay",
                filename: "seed-tape-keys.mp3",
                originalName: "glass-rhodes-v1.mp3",
                url: "/uploads/seed-tape-keys.mp3",
                size: 226533,
                duration: 14.1,
                peaks: generatePeaks("glass-rhodes-idea-v1"),
                createdAt: new Date(now - 14 * hr).toISOString(),
              },
            ],
            comments: [
              {
                id: "tc_201",
                author: "sora",
                body: "Keep this sparse, the bell overtone carries the whole loop.",
                timestamp: 2,
                createdAt: new Date(now - 9 * hr).toISOString(),
              },
            ],
          },
        ],
        createdAt: new Date(now - 28 * hr).toISOString(),
        updatedAt: new Date(now - 2 * hr).toISOString(),
      },
      {
        id: "pr_dust_drums",
        title: "Dust & Tape Drums Vol. 1",
        artist: "kaito",
        owner: "kaito",
        description: "Preview tape for the 24-bit WAV pack. Grab full stems & one-shots via external links.",
        visibility: "public",
        shareKey: "dt44ef91",
        allowDownload: true,
        cover: {
          filename: "seed-cover-drums.png",
          originalName: "dust-tape-drums-cover.png",
          url: "/uploads/seed-cover-drums.png",
          size: 208163,
        },
        links: [
          { label: "Full Pack (WAV · 248 MB)", url: "https://drive.google.com/", platform: "Google Drive" },
          { label: "Mirror (Dropbox)", url: "https://www.dropbox.com/", platform: "Dropbox" },
        ],
        tracks: [
          {
            id: "tr_dd_01",
            title: "Dry Rim Break 92",
            bpm: "92",
            key: "F min",
            notes: "Recorded through a cassette four-track. Zero bus compression.",
            activeVersionId: "v_dd_01",
            versions: [
              {
                id: "v_dd_01",
                label: "v1 · Tape bounce",
                filename: "seed-analog-drums.mp3",
                originalName: "dry-rim-break-92.mp3",
                url: "/uploads/seed-analog-drums.mp3",
                size: 167601,
                duration: 10.4,
                peaks: generatePeaks("dry-rim-break-92"),
                createdAt: new Date(now - 18 * hr).toISOString(),
              },
            ],
            comments: [
              {
                id: "tc_301",
                author: "nina.wav",
                body: "Rim click pocket hits right on the grid swing.",
                timestamp: 4,
                createdAt: new Date(now - 10 * hr).toISOString(),
              },
            ],
          },
          {
            id: "tr_dd_02",
            title: "Subline Bass Test",
            bpm: "124",
            key: "C min",
            notes: "Monosynth sub check layered against a dry hat.",
            activeVersionId: "v_dd_02",
            versions: [
              {
                id: "v_dd_02",
                label: "v1 · Mono sub",
                filename: "seed-sub-pulse.mp3",
                originalName: "subline-bass-test.mp3",
                url: "/uploads/seed-sub-pulse.mp3",
                size: 124551,
                duration: 7.7,
                peaks: generatePeaks("subline-bass-test-124"),
                createdAt: new Date(now - 12 * hr).toISOString(),
              },
            ],
            comments: [],
          },
        ],
        createdAt: new Date(now - 20 * hr).toISOString(),
        updatedAt: new Date(now - 10 * hr).toISOString(),
      },
      {
        id: "pr_untitled_you",
        title: "untitled sketch",
        artist: "you",
        owner: "you",
        description: "Private listening folder — upload .mp3 demos, compare versions, or switch visibility to share a link.",
        visibility: "private",
        shareKey: "un01ac77",
        allowDownload: true,
        cover: null,
        links: [],
        tracks: [],
        createdAt: new Date(now - 5 * hr).toISOString(),
        updatedAt: new Date(now - 5 * hr).toISOString(),
      },
    ],
  };
}

function readDb() {
  if (!fs.existsSync(DB_PATH)) {
    const seed = getSeedData();
    writeDb(seed);
    return seed;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
    if (!parsed || !Array.isArray(parsed.projects)) throw new Error("Invalid shape");
    return parsed;
  } catch {
    const seed = getSeedData();
    writeDb(seed);
    return seed;
  }
}

function writeDb(data) {
  const tmp = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, DB_PATH);
}

function totalDuration(project) {
  let sum = 0;
  for (const t of project.tracks || []) {
    const active = (t.versions || []).find((v) => v.id === t.activeVersionId) || (t.versions || [])[0];
    if (active && Number.isFinite(active.duration)) sum += active.duration;
  }
  return Number(sum.toFixed(1));
}

function summarize(project) {
  return {
    ...project,
    trackCount: (project.tracks || []).length,
    totalDuration: totalDuration(project),
  };
}

function canView(project, user, key) {
  const u = (user || "").trim().toLowerCase();
  if (project.visibility === "public") return true;
  if (u && (project.owner || "").toLowerCase() === u) return true;
  if (project.visibility === "unlisted" && key && key === project.shareKey) return true;
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 2 },
});

app.post("/api/upload", requireAuth, (req, res) => {
  upload.fields([{ name: "image", maxCount: 1 }, { name: "audio", maxCount: 1 }])(req, res, async (err) => {
    if (err) {
      return res.status(400).json({
        error: err.code === "LIMIT_FILE_SIZE"
          ? "File too large. Max 5 MB for images and 25 MB for .mp3 audio."
          : err.message || "Upload failed.",
      });
    }

    const img = req.files?.image?.[0];
    const aud = req.files?.audio?.[0];
    if (!img && !aud) return res.status(400).json({ error: "No file provided." });

    let imgMeta = null;
    if (img) {
      const ext = path.extname(img.originalname || "").toLowerCase();
      const mime = (img.mimetype || "").toLowerCase();
      if (!IMAGE_EXTENSIONS.has(ext) || !IMAGE_MIMES.has(mime)) {
        return res.status(400).json({
          error: `Images only (.jpg, .jpeg, .png, .webp, .gif). Got ${ext || mime || "unknown"}.`,
        });
      }
      if (img.size > MAX_IMAGE_BYTES) return res.status(400).json({ error: "Image exceeds 5 MB limit." });
      if (!matchesImageMagic(img.buffer)) return res.status(400).json({ error: "Invalid image file header." });
      const safeExt = ext === ".jpeg" ? ".jpg" : ext;
      imgMeta = {
        buffer: img.buffer,
        mime,
        filename: `cov-${Date.now()}-${crypto.randomBytes(5).toString("hex")}${safeExt}`,
        originalName: path.basename(img.originalname).slice(0, 120),
        size: img.size,
      };
    }

    let audMeta = null;
    if (aud) {
      const ext = path.extname(aud.originalname || "").toLowerCase();
      const mime = (aud.mimetype || "").toLowerCase();
      if (!AUDIO_EXTENSIONS.has(ext)) {
        return res.status(400).json({
          error: `Direct audio uploads accept .mp3 only (got ${ext || "unknown"}). Share WAV/FLAC stems via External Links.`,
        });
      }
      if (mime && !AUDIO_MIMES.has(mime) && mime !== "application/octet-stream") {
        return res.status(400).json({ error: `Unsupported audio MIME type (${mime}). .mp3 only.` });
      }
      if (!matchesMp3Magic(aud.buffer)) {
        return res.status(400).json({ error: "File content is not a valid .mp3 audio file." });
      }
      audMeta = {
        buffer: aud.buffer,
        mime: "audio/mpeg",
        filename: `trk-${Date.now()}-${crypto.randomBytes(5).toString("hex")}.mp3`,
        originalName: path.basename(aud.originalname).slice(0, 120),
        size: aud.size,
      };
    }

    const result = { image: null, audio: null };
    const strictCatbox = process.env.CATBOX_STRICT === "1";

    try {
      if (imgMeta) {
        try {
          const catboxUrl = await uploadToCatbox(imgMeta.buffer, imgMeta.filename, imgMeta.mime);
          const catboxFilename = path.basename(new URL(catboxUrl).pathname);
          result.image = {
            filename: catboxFilename,
            originalName: imgMeta.originalName,
            url: catboxUrl,
            size: imgMeta.size,
            host: "catbox",
          };
        } catch (catErr) {
          if (strictCatbox) throw catErr;
          fs.writeFileSync(path.join(UPLOADS_DIR, imgMeta.filename), imgMeta.buffer);
          result.image = {
            filename: imgMeta.filename,
            originalName: imgMeta.originalName,
            url: `/uploads/${imgMeta.filename}`,
            size: imgMeta.size,
            host: "local",
          };
        }
      }
      if (audMeta) {
        try {
          const catboxUrl = await uploadToCatbox(audMeta.buffer, audMeta.filename, audMeta.mime);
          const catboxFilename = path.basename(new URL(catboxUrl).pathname);
          result.audio = {
            filename: catboxFilename,
            originalName: audMeta.originalName,
            url: catboxUrl,
            size: audMeta.size,
            duration: null,
            peaks: generatePeaks(catboxFilename),
            host: "catbox",
          };
        } catch (catErr) {
          if (strictCatbox) throw catErr;
          fs.writeFileSync(path.join(UPLOADS_DIR, audMeta.filename), audMeta.buffer);
          result.audio = {
            filename: audMeta.filename,
            originalName: audMeta.originalName,
            url: `/uploads/${audMeta.filename}`,
            size: audMeta.size,
            duration: null,
            peaks: generatePeaks(audMeta.filename),
            host: "local",
          };
        }
      }
      res.status(201).json(result);
    } catch (uploadErr) {
      res.status(502).json({ error: `Catbox upload failed: ${uploadErr.message || "upstream error"}` });
    }
  });
});

app.get("/api/download/:filename", async (req, res) => {
  const safe = path.basename(req.params.filename || "");
  if (typeof req.query.url === "string" && isValidCatboxUrl(req.query.url)) {
    try {
      const upstream = await fetch(req.query.url.trim(), { signal: AbortSignal.timeout(30000) });
      if (!upstream.ok) return res.status(404).json({ error: "File not found on Catbox." });
      const downloadName = sanitizeText(path.basename(String(req.query.name || safe || "track.mp3")), 120).replace(/"/g, "");
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/mpeg");
      res.setHeader("Content-Disposition", `attachment; filename="${downloadName}"`);
      const buf = Buffer.from(await upstream.arrayBuffer());
      return res.send(buf);
    } catch {
      return res.status(502).json({ error: "Failed to fetch file from Catbox." });
    }
  }
  if (!isSafeUploadedFile(safe)) return res.status(404).json({ error: "File not found." });
  res.download(path.join(UPLOADS_DIR, safe), safe);
});

app.use("/uploads", express.static(UPLOADS_DIR, {
  setHeaders: (res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
  },
}));

app.get("/api/projects", (req, res) => {
  const db = readDb();
  const user = (req.authUser?.handle || "").toLowerCase();
  const view = String(req.query.view || "all");
  const followedHandles = new Set();
  if (user) {
    const pdb = readProfiles();
    for (const p of pdb.profiles) {
      if (Array.isArray(p.followers) && p.followers.some((f) => String(f).toLowerCase() === user)) {
        followedHandles.add((p.handle || "").toLowerCase());
      }
    }
  }

  let list = db.projects.slice();
  if (view === "mine") {
    list = list.filter((p) => user && (p.owner || "").toLowerCase() === user);
  } else if (view === "following") {
    list = list.filter((p) => user && p.visibility === "public" && followedHandles.has((p.owner || "").toLowerCase()));
  } else if (view === "public") {
    list = list.filter((p) => p.visibility === "public");
  } else {
    list = list.filter((p) => p.visibility === "public" || (user && (p.owner || "").toLowerCase() === user));
  }
  list.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));

  res.json({
    projects: list.map(summarize),
    counts: {
      all: db.projects.filter((p) => p.visibility === "public" || (user && (p.owner || "").toLowerCase() === user)).length,
      following: user ? db.projects.filter((p) => p.visibility === "public" && followedHandles.has((p.owner || "").toLowerCase())).length : 0,
      mine: db.projects.filter((p) => user && (p.owner || "").toLowerCase() === user).length,
      public: db.projects.filter((p) => p.visibility === "public").length,
    },
  });
});

app.get("/api/projects/:id", (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  if (!canView(project, req.authUser?.handle || "", req.query.key)) {
    return res.status(403).json({ error: "This project is private or requires a valid share link." });
  }
  res.json({ project: summarize(project) });
});

app.post("/api/projects", requireAuth, (req, res) => {
  const b = req.body || {};
  const title = sanitizeText(b.title || "untitled project", 100) || "untitled project";
  const owner = req.authUser.handle;
  const artist = sanitizeText(b.artist || owner, 60) || owner;
  const description = sanitizeText(b.description || "", 2000);
  const visibility = VALID_VISIBILITY.has(b.visibility) ? b.visibility : "private";
  const allowDownload = b.allowDownload !== false;

  const cover = resolveUploadedMedia(b.cover, IMAGE_EXTENSIONS);

  const nowIso = new Date().toISOString();
  const project = {
    id: `pr_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    title,
    artist,
    owner,
    description,
    visibility,
    shareKey: makeShareKey(),
    allowDownload,
    cover,
    links: [],
    tracks: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const db = readDb();
  db.projects.unshift(project);
  writeDb(db);
  res.status(201).json({ project: summarize(project) });
});

app.patch("/api/projects/:id", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const b = req.body || {};
  const user = req.authUser.handle.toLowerCase();
  if ((project.owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Only the project owner can edit this project." });
  }
  if (typeof b.title === "string") project.title = sanitizeText(b.title, 100) || "untitled project";
  if (typeof b.artist === "string") project.artist = sanitizeText(b.artist, 60) || project.owner;
  if (typeof b.description === "string") project.description = sanitizeText(b.description, 2000);
  if (b.visibility && VALID_VISIBILITY.has(b.visibility)) project.visibility = b.visibility;
  if (typeof b.allowDownload === "boolean") project.allowDownload = b.allowDownload;
  if ("cover" in b) {
    if (b.cover === null) project.cover = null;
    else {
      const resolved = resolveUploadedMedia(b.cover, IMAGE_EXTENSIONS);
      if (resolved) project.cover = resolved;
    }
  }
  if (Array.isArray(b.links)) {
    const links = [];
    for (const item of b.links.slice(0, 8)) {
      const url = sanitizeText(item?.url, 1000);
      if (!url) continue;
      if (!isValidUrl(url)) return res.status(400).json({ error: `Invalid URL: ${url}` });
      const platform = detectPlatform(url);
      links.push({ label: sanitizeText(item?.label, 80) || platform, url, platform });
    }
    project.links = links;
  }
  project.updatedAt = new Date().toISOString();
  writeDb(db);
  res.json({ project: summarize(project) });
});

app.delete("/api/projects/:id", requireAuth, (req, res) => {
  const db = readDb();
  const idx = db.projects.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Project not found." });
  const user = req.authUser.handle.toLowerCase();
  if ((db.projects[idx].owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Only the project owner can delete this project." });
  }
  db.projects.splice(idx, 1);
  writeDb(db);
  res.json({ ok: true });
});

app.post("/api/projects/:id/tracks", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const b = req.body || {};
  const user = req.authUser.handle.toLowerCase();
  if ((project.owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Only the project owner can add tracks." });
  }
  const audio = resolveUploadedMedia(b.audio, AUDIO_EXTENSIONS);
  if (!audio) {
    return res.status(400).json({ error: "Upload a valid .mp3 file first." });
  }
  const fn = audio.filename;
  const vId = `v_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`;
  const track = {
    id: `tr_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    title: sanitizeText(b.title || audio.originalName.replace(/\.mp3$/i, ""), 100) || "Untitled track",
    bpm: sanitizeText(b.bpm || "", 12),
    key: sanitizeText(b.key || "", 16),
    notes: sanitizeText(b.notes || "", 4000),
    activeVersionId: vId,
    versions: [
      {
        id: vId,
        label: sanitizeText(b.versionLabel || "v1 · Initial mix", 60),
        filename: fn,
        originalName: audio.originalName,
        url: audio.url,
        size: audio.size,
        duration: Number(b.audio.duration) > 0 ? Number(b.audio.duration) : null,
        peaks: Array.isArray(b.audio.peaks) && b.audio.peaks.length >= 16 ? b.audio.peaks : generatePeaks(fn),
        createdAt: new Date().toISOString(),
      },
    ],
    comments: [],
  };
  project.tracks.push(track);
  project.updatedAt = new Date().toISOString();
  writeDb(db);
  res.status(201).json({ project: summarize(project), track });
});

// Add mix revision (v2, v3...) onto existing track
app.post("/api/projects/:id/tracks/:trackId/versions", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const track = (project.tracks || []).find((t) => t.id === req.params.trackId);
  if (!track) return res.status(404).json({ error: "Track not found." });
  const b = req.body || {};
  const user = req.authUser.handle.toLowerCase();
  if ((project.owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Only the project owner can add versions." });
  }
  const audio = resolveUploadedMedia(b.audio, AUDIO_EXTENSIONS);
  if (!audio) {
    return res.status(400).json({ error: "Upload a valid .mp3 file first." });
  }
  const fn = audio.filename;
  const nextNum = (track.versions || []).length + 1;
  const v = {
    id: `v_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    label: sanitizeText(b.label || `v${nextNum} · Mix update`, 60),
    filename: fn,
    originalName: audio.originalName,
    url: audio.url,
    size: audio.size,
    duration: Number(b.audio.duration) > 0 ? Number(b.audio.duration) : null,
    peaks: Array.isArray(b.audio.peaks) && b.audio.peaks.length >= 16 ? b.audio.peaks : generatePeaks(fn + nextNum),
    createdAt: new Date().toISOString(),
  };
  track.versions.push(v);
  track.activeVersionId = v.id;
  project.updatedAt = new Date().toISOString();
  writeDb(db);
  res.status(201).json({ project: summarize(project), version: v });
});

app.patch("/api/projects/:id/tracks/:trackId", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const track = (project.tracks || []).find((t) => t.id === req.params.trackId);
  if (!track) return res.status(404).json({ error: "Track not found." });
  const b = req.body || {};
  const user = req.authUser.handle.toLowerCase();
  if ((project.owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Only the project owner can edit this track." });
  }
  if (typeof b.activeVersionId === "string" && track.versions.some((v) => v.id === b.activeVersionId)) {
    track.activeVersionId = b.activeVersionId;
  }
  if (typeof b.title === "string") track.title = sanitizeText(b.title, 100) || track.title;
  if (typeof b.bpm === "string") track.bpm = sanitizeText(b.bpm, 12);
  if (typeof b.key === "string") track.key = sanitizeText(b.key, 16);
  if (typeof b.notes === "string") track.notes = sanitizeText(b.notes, 4000);
  project.updatedAt = new Date().toISOString();
  writeDb(db);
  res.json({ project: summarize(project) });
});

app.delete("/api/projects/:id/tracks/:trackId", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const user = req.authUser.handle.toLowerCase();
  if ((project.owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Only the project owner can delete tracks." });
  }
  project.tracks = (project.tracks || []).filter((t) => t.id !== req.params.trackId);
  project.updatedAt = new Date().toISOString();
  writeDb(db);
  res.json({ project: summarize(project) });
});

app.post("/api/projects/:id/tracks/reorder", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const b = req.body || {};
  const user = req.authUser.handle.toLowerCase();
  if ((project.owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Only the project owner can reorder tracks." });
  }
  if (Array.isArray(b.order)) {
    const map = new Map(project.tracks.map((t) => [t.id, t]));
    const next = b.order.map((id) => map.get(id)).filter(Boolean);
    for (const t of project.tracks) {
      if (!next.includes(t)) next.push(t);
    }
    project.tracks = next;
    project.updatedAt = new Date().toISOString();
    writeDb(db);
  }
  res.json({ project: summarize(project) });
});

app.post("/api/projects/:id/tracks/:trackId/comments", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  if (!canView(project, req.authUser.handle, req.body?.key)) {
    return res.status(403).json({ error: "Not authorized to comment on this project." });
  }
  const track = (project.tracks || []).find((t) => t.id === req.params.trackId);
  if (!track) return res.status(404).json({ error: "Track not found." });
  const text = sanitizeText(req.body?.body, 1000);
  if (!text) return res.status(400).json({ error: "Note cannot be empty." });
  const ts = req.body?.timestamp !== null && req.body?.timestamp !== undefined && req.body?.timestamp !== ""
    ? Math.max(0, Math.min(7200, Math.floor(Number(req.body.timestamp) || 0)))
    : null;
  const comment = {
    id: `tc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    author: req.authUser.handle,
    body: text,
    timestamp: ts,
    createdAt: new Date().toISOString(),
  };
  if (!Array.isArray(track.comments)) track.comments = [];
  track.comments.push(comment);
  writeDb(db);
  res.status(201).json({ project: summarize(project), comment });
});

app.delete("/api/projects/:id/tracks/:trackId/comments/:commentId", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const track = (project.tracks || []).find((t) => t.id === req.params.trackId);
  if (!track) return res.status(404).json({ error: "Track not found." });
  const target = (track.comments || []).find((c) => c.id === req.params.commentId);
  if (!target) return res.status(404).json({ error: "Comment not found." });
  const user = req.authUser.handle.toLowerCase();
  if (target.author.toLowerCase() !== user && (project.owner || "").toLowerCase() !== user) {
    return res.status(403).json({ error: "Cannot delete this note." });
  }
  track.comments = track.comments.filter((c) => c.id !== target.id);
  writeDb(db);
  res.json({ project: summarize(project) });
});

// Producer Profile System (persisted in data/profiles.json)
const PROFILES_PATH = path.join(DATA_DIR, "profiles.json");

function getSeedProfiles() {
  const now = Date.now();
  const day = 86400 * 1000;
  return {
    profiles: [
      {
        handle: "nina.wav",
        displayName: "Nina",
        bio: "Late-night Rhodes sketches, tape loops, and soft percussion. Sharing rough bounces for mix notes.",
        gear: "Ableton Live 12 · Rhodes Mk I · cassette 4-track",
        location: "Tokyo",
        avatar: null,
        links: [
          { label: "SoundCloud", url: "https://soundcloud.com/", platform: "SoundCloud" },
          { label: "Bandcamp", url: "https://bandcamp.com/", platform: "Bandcamp" },
        ],
        featuredProjectId: "pr_late_transit",
        followers: ["kaito", "ravi", "sora"],
        joinedAt: new Date(now - 42 * day).toISOString(),
      },
      {
        handle: "kaito",
        displayName: "Kaito",
        bio: "Recording dry drums, dusty breaks, and analog one-shots. Keep transients honest.",
        gear: "SP-404MKII · Logic Pro · Tascam 424",
        location: "Osaka",
        avatar: null,
        links: [
          { label: "Sample Packs (Drive)", url: "https://drive.google.com/", platform: "Google Drive" },
        ],
        featuredProjectId: "pr_dust_drums",
        followers: ["nina.wav", "you"],
        joinedAt: new Date(now - 38 * day).toISOString(),
      },
      {
        handle: "ravi",
        displayName: "Ravi",
        bio: "Minimal house & UKG sound design. Obsessed with mono sub balance and clean macro mappings.",
        gear: "Bitwig Studio · Vital · Serum",
        location: "Jakarta",
        avatar: null,
        links: [
          { label: "GitHub", url: "https://github.com/", platform: "GitHub" },
          { label: "Gumroad", url: "https://gumroad.com/", platform: "Gumroad" },
        ],
        featuredProjectId: null,
        followers: ["nina.wav"],
        joinedAt: new Date(now - 24 * day).toISOString(),
      },
      {
        handle: "sora",
        displayName: "Sora",
        bio: "Ambient textures, field recordings, and glass-like electric piano loops.",
        gear: "FL Studio · Zoom H5 · Valhalla",
        location: "",
        avatar: null,
        links: [],
        featuredProjectId: null,
        followers: ["kaito"],
        joinedAt: new Date(now - 19 * day).toISOString(),
      },
      {
        handle: "you",
        displayName: "you",
        bio: "Local producer profile — edit your name, bio, DAW/gear, avatar, and links anytime.",
        gear: "",
        location: "",
        avatar: null,
        links: [],
        featuredProjectId: "pr_untitled_you",
        followers: [],
        joinedAt: new Date(now - 1 * day).toISOString(),
      },
    ],
  };
}

function readProfiles() {
  if (!fs.existsSync(PROFILES_PATH)) {
    const seed = getSeedProfiles();
    writeProfiles(seed);
    return seed;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(PROFILES_PATH, "utf8"));
    if (!parsed || !Array.isArray(parsed.profiles)) throw new Error("Invalid shape");
    return parsed;
  } catch {
    const seed = getSeedProfiles();
    writeProfiles(seed);
    return seed;
  }
}

function writeProfiles(data) {
  const tmp = `${PROFILES_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, PROFILES_PATH);
}

function ensureProfile(pdb, rawHandle) {
  const handle = sanitizeHandle(rawHandle, "you");
  const key = handle.toLowerCase();
  let p = pdb.profiles.find((x) => (x.handle || "").toLowerCase() === key);
  if (!p) {
    p = {
      handle,
      displayName: handle,
      bio: "",
      gear: "",
      location: "",
      avatar: null,
      links: [],
      featuredProjectId: null,
      followers: [],
      joinedAt: new Date().toISOString(),
    };
    pdb.profiles.push(p);
  }
  if (!Array.isArray(p.followers)) p.followers = [];
  if (!Array.isArray(p.links)) p.links = [];
  return p;
}

function buildProfileSummary(profile, allProfiles, allProjects, viewerRaw) {
  const key = (profile.handle || "").toLowerCase();
  const viewer = String(viewerRaw || "").trim().toLowerCase();
  const owned = allProjects.filter((pr) => (pr.owner || "").toLowerCase() === key);
  const publicOwned = owned.filter((pr) => pr.visibility === "public");
  const visibleOwned = viewer === key ? owned : publicOwned;
  const trackCount = visibleOwned.reduce((acc, pr) => acc + (pr.tracks || []).length, 0);
  const followingHandles = allProfiles
    .filter((other) => (other.handle || "").toLowerCase() !== key && Array.isArray(other.followers) && other.followers.includes(key))
    .map((other) => other.handle);

  return {
    handle: profile.handle,
    displayName: profile.displayName || profile.handle,
    bio: profile.bio || "",
    gear: profile.gear || "",
    location: profile.location || "",
    avatar: profile.avatar || null,
    links: profile.links || [],
    featuredProjectId: profile.featuredProjectId || null,
    joinedAt: profile.joinedAt,
    followerCount: (profile.followers || []).length,
    followingCount: followingHandles.length,
    projectCount: visibleOwned.length,
    publicProjectCount: publicOwned.length,
    trackCount,
    isFollowing: viewer ? (profile.followers || []).includes(viewer) : false,
    isSelf: viewer === key,
  };
}

app.get("/api/profiles", (req, res) => {
  const pdb = readProfiles();
  const db = readDb();
  const viewer = req.authUser?.handle || "";
  const q = String(req.query.q || "").trim().toLowerCase();

  let list = pdb.profiles.map((p) => buildProfileSummary(p, pdb.profiles, db.projects, viewer));
  if (q) {
    list = list.filter((p) =>
      `${p.handle} ${p.displayName} ${p.bio} ${p.gear} ${p.location}`.toLowerCase().includes(q)
    );
  }
  list.sort((a, b) => b.followerCount - a.followerCount || b.publicProjectCount - a.publicProjectCount || a.handle.localeCompare(b.handle));
  res.json({ profiles: list });
});

app.get("/api/profiles/:handle", (req, res) => {
  const pdb = readProfiles();
  const db = readDb();
  const viewer = req.authUser?.handle || "";
  const viewerKey = viewer.toLowerCase();
  const targetHandle = sanitizeHandle(req.params.handle, "you");
  const targetKey = targetHandle.toLowerCase();

  const existing = pdb.profiles.find((p) => (p.handle || "").toLowerCase() === targetKey);
  const profile = existing || {
    handle: targetHandle,
    displayName: targetHandle,
    bio: "",
    gear: "",
    location: "",
    avatar: null,
    links: [],
    featuredProjectId: null,
    followers: [],
    joinedAt: new Date().toISOString(),
  };

  const isSelf = Boolean(viewerKey) && viewerKey === targetKey;
  const projects = db.projects
    .filter((pr) => (pr.owner || "").toLowerCase() === targetKey && (isSelf || pr.visibility === "public"))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .map(summarize);

  const featuredProject = profile.featuredProjectId
    ? projects.find((pr) => pr.id === profile.featuredProjectId) || null
    : null;

  const followingList = pdb.profiles
    .filter((other) => (other.handle || "").toLowerCase() !== targetKey && Array.isArray(other.followers) && other.followers.includes(targetKey))
    .map((other) => buildProfileSummary(other, pdb.profiles, db.projects, viewer));

  res.json({
    profile: buildProfileSummary(profile, pdb.profiles, db.projects, viewer),
    projects,
    featuredProject,
    followingList,
  });
});

app.patch("/api/profiles/:handle", requireAuth, (req, res) => {
  const b = req.body || {};
  const targetHandle = sanitizeHandle(req.params.handle, "you");
  const targetKey = targetHandle.toLowerCase();
  const viewer = req.authUser.handle.toLowerCase();
  if (viewer !== targetKey) {
    return res.status(403).json({ error: "You can only edit your own profile." });
  }

  const pdb = readProfiles();
  const db = readDb();
  const profile = ensureProfile(pdb, req.authUser.handle);

  if (typeof b.displayName === "string") profile.displayName = sanitizeText(b.displayName, 60) || profile.handle;
  if (typeof b.bio === "string") profile.bio = sanitizeText(b.bio, 500);
  if (typeof b.gear === "string") profile.gear = sanitizeText(b.gear, 120);
  if (typeof b.location === "string") profile.location = sanitizeText(b.location, 60);

  if ("avatar" in b) {
    if (b.avatar === null) {
      profile.avatar = null;
    } else {
      const resolved = resolveUploadedMedia(b.avatar, IMAGE_EXTENSIONS);
      if (resolved) profile.avatar = resolved;
    }
  }

  if (Array.isArray(b.links)) {
    const links = [];
    for (const item of b.links.slice(0, 6)) {
      const url = sanitizeText(item?.url, 1000);
      if (!url) continue;
      if (!isValidUrl(url)) return res.status(400).json({ error: `Invalid link URL: ${url}` });
      const platform = detectPlatform(url);
      links.push({ label: sanitizeText(item?.label, 60) || platform, url, platform });
    }
    profile.links = links;
  }

  if ("featuredProjectId" in b) {
    const fp = b.featuredProjectId ? String(b.featuredProjectId) : null;
    if (!fp) {
      profile.featuredProjectId = null;
    } else {
      const owned = db.projects.find((pr) => pr.id === fp && (pr.owner || "").toLowerCase() === targetKey);
      if (owned) profile.featuredProjectId = owned.id;
    }
  }

  writeProfiles(pdb);
  res.json({ profile: buildProfileSummary(profile, pdb.profiles, db.projects, req.authUser.handle) });
});

app.post("/api/profiles/:handle/follow", requireAuth, (req, res) => {
  const viewerRaw = req.authUser.handle;
  const viewer = viewerRaw.toLowerCase();
  const targetHandle = sanitizeHandle(req.params.handle, "");
  const targetKey = targetHandle.toLowerCase();
  if (!targetKey) return res.status(400).json({ error: "Invalid producer handle." });
  if (viewer === targetKey) return res.status(400).json({ error: "You cannot follow yourself." });

  const pdb = readProfiles();
  ensureProfile(pdb, viewerRaw);
  const target = ensureProfile(pdb, targetHandle);

  const idx = target.followers.indexOf(viewer);
  let isFollowing = false;
  if (idx >= 0) {
    target.followers.splice(idx, 1);
  } else {
    target.followers.push(viewer);
    isFollowing = true;
  }
  writeProfiles(pdb);
  res.json({ isFollowing, followerCount: target.followers.length });
});

// Authentication & Account Management Routes
app.get("/api/auth/me", (req, res) => {
  if (!req.authUser) return res.json({ user: null, profile: null });
  const pdb = readProfiles();
  const db = readDb();
  const p = ensureProfile(pdb, req.authUser.handle);
  return res.json({
    user: req.authUser,
    profile: buildProfileSummary(p, pdb.profiles, db.projects, req.authUser.handle),
  });
});

app.post("/api/auth/register", (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;
  const b = req.body || {};
  const handle = sanitizeText(b.handle, 24);
  const email = sanitizeText(b.email, 160).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  const displayName = sanitizeText(b.displayName || handle, 60) || handle;

  if (!HANDLE_RE.test(handle)) {
    return res.status(400).json({ error: "Handle must be 3–24 characters using letters, numbers, dots, underscores, or hyphens." });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }

  const adb = readAccounts();
  if (adb.accounts.some((a) => a.handle.toLowerCase() === handle.toLowerCase())) {
    return res.status(409).json({ error: "That handle is already taken." });
  }
  if (adb.accounts.some((a) => a.email.toLowerCase() === email)) {
    return res.status(409).json({ error: "An account with that email already exists." });
  }

  const { salt, hash } = hashPassword(password);
  const nowIso = new Date().toISOString();
  const account = {
    id: `ac_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    handle,
    email,
    salt,
    hash,
    role: "member",
    createdAt: nowIso,
  };
  adb.accounts.push(account);
  writeAccounts(adb);

  const pdb = readProfiles();
  const profile = ensureProfile(pdb, handle);
  profile.displayName = displayName;
  profile.joinedAt = nowIso;
  writeProfiles(pdb);

  const db = readDb();
  createSession(account, res, req);
  res.status(201).json({
    user: sanitizeAccount(account),
    profile: buildProfileSummary(profile, pdb.profiles, db.projects, handle),
  });
});

app.post("/api/auth/login", (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;
  const b = req.body || {};
  const identifier = sanitizeText(b.identifier, 160).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  if (!identifier || !password) {
    return res.status(400).json({ error: "Enter your handle or email and password." });
  }

  const adb = readAccounts();
  const account = adb.accounts.find(
    (a) => a.handle.toLowerCase() === identifier || a.email.toLowerCase() === identifier
  );
  if (!account || !verifyPassword(password, account.salt, account.hash)) {
    return res.status(401).json({ error: "Invalid handle/email or password." });
  }

  const pdb = readProfiles();
  const profile = ensureProfile(pdb, account.handle);
  writeProfiles(pdb);
  const db = readDb();
  createSession(account, res, req);
  res.json({
    user: sanitizeAccount(account),
    profile: buildProfileSummary(profile, pdb.profiles, db.projects, account.handle),
  });
});

app.post("/api/auth/logout", (req, res) => {
  revokeCurrentSession(req, res);
  res.json({ ok: true });
});

app.get("/api/auth/sessions", requireAuth, (req, res) => {
  const sdb = readSessions();
  const now = Date.now();
  const active = sdb.sessions.filter(
    (s) => s.userId === req.authUser.id && new Date(s.expiresAt).getTime() > now
  );
  const items = active.map((s) => {
    const id = getSessionId(s);
    return {
      id,
      device: parseUserAgentLabel(s.userAgent),
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt || s.createdAt,
      expiresAt: s.expiresAt,
      isCurrent: id === req.authSessionId,
    };
  });
  items.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return new Date(b.lastSeenAt || b.createdAt) - new Date(a.lastSeenAt || a.createdAt);
  });
  res.json({ sessions: items });
});

app.delete("/api/auth/sessions/:id", requireAuth, (req, res) => {
  const targetId = String(req.params.id || "");
  const sdb = readSessions();
  const idx = sdb.sessions.findIndex(
    (s) => s.userId === req.authUser.id && getSessionId(s) === targetId
  );
  if (idx === -1) return res.status(404).json({ error: "Session not found." });
  const isCurrent = targetId === req.authSessionId;
  sdb.sessions.splice(idx, 1);
  writeSessions(sdb);
  if (isCurrent) clearSessionCookie(res);
  res.json({ ok: true, revokedCurrent: isCurrent });
});

app.delete("/api/auth/sessions", requireAuth, (req, res) => {
  const keepCurrent = req.query.keepCurrent === "true" || req.body?.keepCurrent === true;
  if (keepCurrent && req.authSessionId) {
    const sdb = readSessions();
    sdb.sessions = sdb.sessions.filter(
      (s) => s.userId !== req.authUser.id || getSessionId(s) === req.authSessionId
    );
    writeSessions(sdb);
    return res.json({ ok: true, keptCurrent: true });
  }
  revokeAllUserSessions(req.authUser.id);
  clearSessionCookie(res);
  res.json({ ok: true, keptCurrent: false });
});

app.patch("/api/auth/account", requireAuth, (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;
  const b = req.body || {};
  const adb = readAccounts();
  const account = adb.accounts.find((a) => a.id === req.authUser.id);
  if (!account) return res.status(404).json({ error: "Account not found." });

  let changedPassword = false;

  if (typeof b.email === "string") {
    const email = sanitizeText(b.email, 160).toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (adb.accounts.some((a) => a.id !== account.id && a.email.toLowerCase() === email)) {
      return res.status(409).json({ error: "That email is already used by another account." });
    }
    account.email = email;
  }

  if (b.newPassword) {
    const current = typeof b.currentPassword === "string" ? b.currentPassword : "";
    const next = typeof b.newPassword === "string" ? b.newPassword : "";
    if (!verifyPassword(current, account.salt, account.hash)) {
      return res.status(403).json({ error: "Current password is incorrect." });
    }
    if (next.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters." });
    }
    const { salt, hash } = hashPassword(next);
    account.salt = salt;
    account.hash = hash;
    changedPassword = true;
  }

  writeAccounts(adb);
  if (changedPassword) {
    revokeAllUserSessions(account.id);
    createSession(account, res, req);
  }
  res.json({ user: sanitizeAccount(account) });
});

app.delete("/api/auth/account", requireAuth, (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const adb = readAccounts();
  const idx = adb.accounts.findIndex((a) => a.id === req.authUser.id);
  if (idx === -1) return res.status(404).json({ error: "Account not found." });
  const account = adb.accounts[idx];
  if (!verifyPassword(password, account.salt, account.hash)) {
    return res.status(403).json({ error: "Password is incorrect." });
  }

  const handleKey = account.handle.toLowerCase();
  adb.accounts.splice(idx, 1);
  writeAccounts(adb);

  const pdb = readProfiles();
  pdb.profiles = pdb.profiles.filter((p) => (p.handle || "").toLowerCase() !== handleKey);
  for (const p of pdb.profiles) {
    if (Array.isArray(p.followers)) p.followers = p.followers.filter((f) => f !== handleKey);
  }
  writeProfiles(pdb);

  const db = readDb();
  db.projects = db.projects.filter((pr) => (pr.owner || "").toLowerCase() !== handleKey);
  writeDb(db);

  revokeAllUserSessions(account.id);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get("/api/health", (req, res) => res.json({ status: "ok", app: "ephoria-projects" }));
app.get("/favicon.ico", (req, res) => res.status(204).end());
app.use(express.static(PUBLIC_DIR));
app.get("/{*splat}", (req, res) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/uploads/")) {
    return res.status(404).json({ error: "Not found" });
  }
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.listen(PORT, () => console.log(`ephoria projects running at http://localhost:${PORT}`));
