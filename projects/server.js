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
app.use((req, _res, next) => {
  if (req.method === "POST") {
    const ov = String(req.headers["x-http-method-override"] || "").trim().toUpperCase();
    if (ov === "PATCH" || ov === "DELETE") req.method = ov;
  }
  next();
});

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
  return { accounts: [] };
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

function isModRole(role) {
  return role === "admin" || role === "moderator";
}

function isAdminRole(role) {
  return role === "admin";
}

function sanitizeAccount(acc) {
  if (!acc) return null;
  return {
    id: acc.id,
    handle: acc.handle,
    email: acc.email,
    role: acc.role || "member",
    suspended: Boolean(acc.suspended),
    suspendedReason: acc.suspended ? String(acc.suspendedReason || "") : "",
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
  if (acc && !acc.suspended) {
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

function requireMod(req, res, next) {
  if (!req.authUser) return res.status(401).json({ error: "Sign in required." });
  if (!isModRole(req.authUser.role)) return res.status(403).json({ error: "Moderator access required." });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.authUser) return res.status(401).json({ error: "Sign in required." });
  if (!isAdminRole(req.authUser.role)) return res.status(403).json({ error: "Admin access required." });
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

const MODERATION_PATH = path.join(DATA_DIR, "moderation.json");
const ADMIN_CODE_PATH = path.join(DATA_DIR, "admin_code.txt");

const DEFAULT_CENSOR_WORDS = [
  "fuck", "fucker", "fucking", "motherfucker", "shit", "bullshit", "shitty",
  "bitch", "bitches", "asshole", "bastard", "cunt", "dick", "cock", "pussy",
  "whore", "slut", "fag", "faggot", "nigger", "nigga", "retard", "retarded", "kys",
  "anjing", "bangsat", "bajingan", "kontol", "memek", "jembut", "ngentot",
  "pepek", "lonte", "perek", "pelacur", "goblok", "goblog", "tolol",
  "keparat", "jancok", "jancuk", "kimak", "pukimak", "pantek", "asu",
];

let cachedCensorKey = "";
let cachedCensorRe = null;

function defaultModerationData() {
  return {
    reports: [],
    customBlockedWords: [],
    removedDefaultWords: [],
    featuredProjectIds: [],
    potdProjectId: null,
    modCode: "",
    auditLog: [],
  };
}

function normalizeModerationData(raw) {
  const base = defaultModerationData();
  if (!raw || typeof raw !== "object") return base;
  return {
    reports: Array.isArray(raw.reports) ? raw.reports : [],
    customBlockedWords: Array.isArray(raw.customBlockedWords) ? raw.customBlockedWords : [],
    removedDefaultWords: Array.isArray(raw.removedDefaultWords) ? raw.removedDefaultWords : [],
    featuredProjectIds: Array.isArray(raw.featuredProjectIds) ? raw.featuredProjectIds : [],
    potdProjectId: typeof raw.potdProjectId === "string" && raw.potdProjectId ? raw.potdProjectId : null,
    modCode: typeof raw.modCode === "string" ? raw.modCode : "",
    auditLog: Array.isArray(raw.auditLog) ? raw.auditLog : [],
  };
}

function readModeration() {
  if (!fs.existsSync(MODERATION_PATH)) {
    const seed = defaultModerationData();
    writeJsonAtomic(MODERATION_PATH, seed);
    return seed;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(MODERATION_PATH, "utf8"));
    return normalizeModerationData(parsed);
  } catch {
    const seed = defaultModerationData();
    writeJsonAtomic(MODERATION_PATH, seed);
    return seed;
  }
}

function writeModeration(data) {
  cachedCensorKey = "";
  cachedCensorRe = null;
  writeJsonAtomic(MODERATION_PATH, normalizeModerationData(data));
}

function getEffectiveAdminSetupCode() {
  const envCode = String(process.env.EPHORIA_ADMIN_CODE || "").trim();
  if (envCode) return envCode;
  const adb = readAccounts();
  const hasAdmin = (adb.accounts || []).some((a) => a.role === "admin");
  if (fs.existsSync(ADMIN_CODE_PATH)) {
    return fs.readFileSync(ADMIN_CODE_PATH, "utf8").trim();
  }
  if (!hasAdmin) {
    const code = crypto.randomBytes(8).toString("hex").toUpperCase();
    fs.writeFileSync(ADMIN_CODE_PATH, code + "\n", "utf8");
    return code;
  }
  return "";
}

function escapeRegExpStr(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getActiveCensorWords(mdb = null) {
  const mod = mdb || readModeration();
  const removed = new Set((mod.removedDefaultWords || []).map((w) => String(w || "").trim().toLowerCase()).filter(Boolean));
  const out = [];
  const seen = new Set();
  for (const w of DEFAULT_CENSOR_WORDS) {
    const lw = w.toLowerCase();
    if (removed.has(lw) || seen.has(lw)) continue;
    seen.add(lw);
    out.push(lw);
  }
  for (const w of mod.customBlockedWords || []) {
    const lw = String(w || "").trim().toLowerCase();
    if (lw.length < 2 || seen.has(lw)) continue;
    seen.add(lw);
    out.push(lw);
  }
  return out;
}

function getCensorRegex() {
  const words = getActiveCensorWords();
  const key = words.join("|");
  if (cachedCensorRe && cachedCensorKey === key) return cachedCensorRe;
  cachedCensorKey = key;
  if (!words.length) {
    cachedCensorRe = null;
    return null;
  }
  const escaped = words.map(escapeRegExpStr);
  cachedCensorRe = new RegExp(`\\b(${escaped.join("|")})(?:s|es|ed|ing|er|ers|nya|an)?\\b`, "gi");
  return cachedCensorRe;
}

function censorText(text) {
  if (!text) return "";
  const re = getCensorRegex();
  if (!re) return String(text);
  return String(text).replace(re, (w) => (w.length <= 2 ? "*".repeat(w.length) : w[0] + "*".repeat(w.length - 1)));
}

function appendAuditLog(mdb, { actor, action, target = "", details = "" }) {
  if (!Array.isArray(mdb.auditLog)) mdb.auditLog = [];
  mdb.auditLog.unshift({
    id: `au_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    actor: String(actor || "system"),
    action: String(action || ""),
    target: String(target || "").slice(0, 120),
    details: String(details || "").slice(0, 240),
    createdAt: new Date().toISOString(),
  });
  if (mdb.auditLog.length > 200) mdb.auditLog = mdb.auditLog.slice(0, 200);
}

function getSuspendedHandleSet(adb = null) {
  const data = adb || readAccounts();
  const set = new Set();
  for (const a of data.accounts || []) {
    if (a?.suspended && a.handle) set.add(String(a.handle).toLowerCase());
  }
  return set;
}

function sanitizeText(val, maxLen = 4000) {
  if (typeof val !== "string") return "";
  return censorText(val.trim().slice(0, maxLen));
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
  return { projects: [] };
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

const NOTIFICATIONS_PATH = path.join(DATA_DIR, "notifications.json");
const MESSAGES_PATH = path.join(DATA_DIR, "messages.json");

function readNotifications() {
  if (!fs.existsSync(NOTIFICATIONS_PATH)) return { notifications: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(NOTIFICATIONS_PATH, "utf8"));
    return parsed && Array.isArray(parsed.notifications) ? parsed : { notifications: [] };
  } catch {
    return { notifications: [] };
  }
}

function writeNotifications(data) {
  writeJsonAtomic(NOTIFICATIONS_PATH, data);
}

function addNotification({ recipient, actor, type, title, body = "", link = "#/" }) {
  const rec = sanitizeHandle(recipient, "").toLowerCase();
  const act = sanitizeHandle(actor, "");
  if (!rec || !act || rec === act.toLowerCase()) return;
  const ndb = readNotifications();
  ndb.notifications.unshift({
    id: `nt_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    recipient: rec,
    actor: act,
    type,
    title: sanitizeText(title, 160),
    body: sanitizeText(body, 280),
    link: sanitizeText(link, 240) || "#/",
    read: false,
    createdAt: new Date().toISOString(),
  });
  if (ndb.notifications.length > 500) ndb.notifications = ndb.notifications.slice(0, 500);
  writeNotifications(ndb);
}

function notifyMentions({ text, actor, contextTitle, link = "#/", excludeLower = [] }) {
  if (!text) return;
  const matches = [...String(text).matchAll(/(?:^|[^a-zA-Z0-9._-])@([a-zA-Z0-9._-]{3,24})\b/g)];
  if (!matches.length) return;
  const adb = readAccounts();
  const known = new Map();
  for (const acc of adb.accounts || []) {
    if (acc?.handle) known.set(String(acc.handle).toLowerCase(), acc.handle);
  }
  const sent = new Set(excludeLower.map((h) => String(h || "").toLowerCase()));
  sent.add(String(actor || "").toLowerCase());
  for (const m of matches) {
    const key = m[1].toLowerCase();
    if (sent.has(key) || !known.has(key)) continue;
    sent.add(key);
    addNotification({
      recipient: known.get(key),
      actor,
      type: "mention",
      title: `@${actor} mentioned you in ${contextTitle}`,
      body: text,
      link,
    });
    if (sent.size >= 12) break;
  }
}

function notifyModerators({ actor, type = "report", title, body = "", link = "#/mod" }) {
  const adb = readAccounts();
  for (const acc of adb.accounts || []) {
    if (!acc || acc.suspended || !isModRole(acc.role)) continue;
    addNotification({
      recipient: acc.handle,
      actor: actor || acc.handle,
      type,
      title,
      body,
      link,
    });
  }
}

function readMessages() {
  if (!fs.existsSync(MESSAGES_PATH)) return { messages: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(MESSAGES_PATH, "utf8"));
    return parsed && Array.isArray(parsed.messages) ? parsed : { messages: [] };
  } catch {
    return { messages: [] };
  }
}

function writeMessages(data) {
  writeJsonAtomic(MESSAGES_PATH, data);
}

function splitContributorsList(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "string") return [];
  const items = [];
  let cur = "";
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "(") depth += 1;
    else if (ch === ")" && depth > 0) depth -= 1;
    if (depth === 0 && (ch === "," || ch === ";" || ch === "\n")) {
      if (cur.trim()) items.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}

function parseContributorsWithRoles(raw, ownerHandle) {
  const ownerKey = (ownerHandle || "").toLowerCase();
  const arr = splitContributorsList(raw);
  const out = [];
  const roles = {};
  const seen = new Set();
  for (const item of arr) {
    const str = String(item || "").trim();
    if (!str) continue;
    let handlePart = str;
    let role = "";
    const mParen = str.match(/^@?([a-zA-Z0-9._-]{1,32})\s*\(([^)]+)\)\s*$/);
    const mColon = str.match(/^@?([a-zA-Z0-9._-]{1,32})\s*:\s*(.+)$/);
    const mDash = str.match(/^@?([a-zA-Z0-9._-]{1,32})\s+-\s+(.+)$/);
    if (mParen) {
      handlePart = mParen[1];
      role = sanitizeText(mParen[2], 32);
    } else if (mColon) {
      handlePart = mColon[1];
      role = sanitizeText(mColon[2], 32);
    } else if (mDash) {
      handlePart = mDash[1];
      role = sanitizeText(mDash[2], 32);
    }
    const h = sanitizeHandle(handlePart.replace(/^@+/, ""), "");
    const key = h.toLowerCase();
    if (!h || !HANDLE_RE.test(h) || key === ownerKey || seen.has(key)) continue;
    seen.add(key);
    out.push(h);
    if (role) roles[key] = role;
    if (out.length >= 12) break;
  }
  return { contributors: out, roles };
}

function parseContributors(raw, ownerHandle) {
  return parseContributorsWithRoles(raw, ownerHandle).contributors;
}

function isContributor(project, userLower) {
  if (!userLower || !Array.isArray(project?.contributors)) return false;
  return project.contributors.some((c) => String(c).toLowerCase() === userLower);
}

function totalDuration(project) {
  let sum = 0;
  for (const t of project.tracks || []) {
    const active = (t.versions || []).find((v) => v.id === t.activeVersionId) || (t.versions || [])[0];
    if (active && Number.isFinite(active.duration)) sum += active.duration;
  }
  return Number(sum.toFixed(1));
}

function summarize(project, modData = null) {
  const mdb = modData || readModeration();
  const featuredSet = new Set(mdb.featuredProjectIds || []);
  let latestVerLabel = "";
  let latestVerTs = 0;
  let commentCount = 0;
  let latestCommentTs = 0;
  let latestCommentAuthor = "";
  const tracks = Array.isArray(project.tracks)
    ? project.tracks.map((tr) => {
        const versions = Array.isArray(tr.versions)
          ? tr.versions.map((ver) => {
              const ts = ver?.createdAt ? new Date(ver.createdAt).getTime() || 0 : 0;
              if (ts >= latestVerTs && ver?.label) {
                latestVerTs = ts;
                latestVerLabel = censorText(String(ver.label));
              }
              const votes = Array.isArray(ver?.votes)
                ? [...new Set(ver.votes.map((vh) => String(vh || "").trim().toLowerCase()).filter(Boolean))]
                : [];
              return { ...ver, votes };
            })
          : [];
        const comments = Array.isArray(tr.comments)
          ? tr.comments.map((cm) => {
              commentCount++;
              const cts = cm?.createdAt ? new Date(cm.createdAt).getTime() || 0 : 0;
              if (cts >= latestCommentTs && cm?.author) {
                latestCommentTs = cts;
                latestCommentAuthor = String(cm.author);
              }
              return {
                ...cm,
                body: cm.body !== undefined ? censorText(String(cm.body)) : cm.body,
                text: cm.text !== undefined ? censorText(String(cm.text)) : cm.text,
              };
            })
          : cmOrEmpty(tr.comments);
        return {
          ...tr,
          title: censorText(String(tr.title || "")),
          notes: tr.notes !== undefined ? censorText(String(tr.notes)) : tr.notes,
          versions,
          comments,
        };
      })
    : [];
  const cleanRoles = {};
  if (project.contributorRoles && typeof project.contributorRoles === "object") {
    for (const [k, r] of Object.entries(project.contributorRoles)) {
      const cr = censorText(String(r || ""));
      if (cr) cleanRoles[String(k).toLowerCase()] = cr;
    }
  }
  const cleanReposts = Array.isArray(project.reposts)
    ? project.reposts
        .filter((rp) => rp && rp.handle)
        .map((rp) => ({
          handle: String(rp.handle),
          note: censorText(String(rp.note || "")),
          createdAt: String(rp.createdAt || ""),
        }))
    : [];
  const createdTs = project.createdAt ? new Date(project.createdAt).getTime() || 0 : 0;
  let activityText = "created project";
  if (latestCommentTs > latestVerTs && latestCommentAuthor) {
    activityText = `note by @${latestCommentAuthor}`;
  } else if (latestVerLabel && latestVerTs > createdTs + 5000) {
    activityText = `uploaded ${latestVerLabel}`;
  } else if (tracks.length > 0) {
    activityText = `added ${tracks.length} ${tracks.length === 1 ? "track" : "tracks"}`;
  }
  return {
    ...project,
    title: censorText(String(project.title || "")),
    artist: censorText(String(project.artist || "")),
    notes: censorText(String(project.notes || "")),
    genre: censorText(String(project.genre || "")),
    description: censorText(String(project.description || "")),
    tracks,
    contributors: Array.isArray(project.contributors) ? project.contributors : [],
    contributorRoles: cleanRoles,
    reposts: cleanReposts,
    featured: featuredSet.has(project.id),
    isPotd: mdb.potdProjectId === project.id,
    latestVersionLabel: latestVerLabel,
    activityText,
    commentCount,
    trackCount: tracks.length,
    totalDuration: totalDuration(project),
  };
}

function cmOrEmpty(val) {
  return Array.isArray(val) ? val : [];
}

function canView(project, user, key, isMod = false) {
  if (isMod) return true;
  const u = (user || "").trim().toLowerCase();
  if (project.visibility === "public") return true;
  if (u && ((project.owner || "").toLowerCase() === u || isContributor(project, u))) return true;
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
  const adb = readAccounts();
  const mdb = readModeration();
  const suspended = getSuspendedHandleSet(adb);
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

  const isNotSuspended = (p) => !suspended.has((p.owner || "").toLowerCase());
  const canListAll = (p) => isNotSuspended(p) && (p.visibility === "public" || (user && ((p.owner || "").toLowerCase() === user || isContributor(p, user))));
  const isMineOrCollab = (p) => user && ((p.owner || "").toLowerCase() === user || isContributor(p, user));
  const isFollowingProj = (p) => user && isNotSuspended(p) && p.visibility === "public" && (
    followedHandles.has((p.owner || "").toLowerCase()) ||
    (Array.isArray(p.contributors) && p.contributors.some((c) => followedHandles.has(String(c || "").toLowerCase()))) ||
    (Array.isArray(p.reposts) && p.reposts.some((rp) => followedHandles.has(String(rp?.handle || "").toLowerCase())))
  );

  let list = db.projects.slice();
  if (view === "mine") {
    list = list.filter(isMineOrCollab);
  } else if (view === "following") {
    list = list.filter(isFollowingProj).map((p) => {
      const ownHit = followedHandles.has((p.owner || "").toLowerCase());
      const contribHit = Array.isArray(p.contributors) && p.contributors.some((c) => followedHandles.has(String(c || "").toLowerCase()));
      if (!ownHit && !contribHit && Array.isArray(p.reposts)) {
        const rep = [...p.reposts].reverse().find((rp) => followedHandles.has(String(rp?.handle || "").toLowerCase()));
        if (rep) return { ...p, repostedBy: rep };
      }
      return p;
    });
  } else if (view === "public") {
    list = list.filter((p) => isNotSuspended(p) && p.visibility === "public");
  } else {
    list = list.filter(canListAll);
  }
  list.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));

  const publicSet = new Set(db.projects.filter((p) => isNotSuspended(p) && p.visibility === "public").map((p) => p.id));
  const featuredIds = (mdb.featuredProjectIds || []).filter((id) => publicSet.has(id));
  const potdProjectId = mdb.potdProjectId && publicSet.has(mdb.potdProjectId) ? mdb.potdProjectId : null;

  res.json({
    projects: list.map((p) => summarize(p, mdb)),
    moderation: { featuredIds, potdProjectId },
    counts: {
      all: db.projects.filter(canListAll).length,
      following: user ? db.projects.filter(isFollowingProj).length : 0,
      mine: db.projects.filter(isMineOrCollab).length,
      public: publicSet.size,
    },
  });
});

app.get("/api/projects/:id", (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  const isMod = isModRole(req.authUser?.role);
  const suspended = getSuspendedHandleSet();
  if (!isMod && suspended.has((project.owner || "").toLowerCase())) {
    return res.status(403).json({ error: "This project is unavailable." });
  }
  if (!canView(project, req.authUser?.handle || "", req.query.key, isMod)) {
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
  const parsedContrib = parseContributorsWithRoles(b.contributors, owner);
  const contributors = parsedContrib.contributors;
  const contributorRoles = parsedContrib.roles;

  const cover = resolveUploadedMedia(b.cover, IMAGE_EXTENSIONS);

  const nowIso = new Date().toISOString();
  const project = {
    id: `pr_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    title,
    artist,
    owner,
    contributors,
    contributorRoles,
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
  for (const ch of contributors) {
    addNotification({
      recipient: ch,
      actor: owner,
      type: "contributor",
      title: `@${owner} tagged you as a contributor`,
      body: project.title,
      link: `#/p/${project.id}`,
    });
  }
  if (description) {
    notifyMentions({ text: description, actor: owner, contextTitle: project.title, link: `#/p/${project.id}`, excludeLower: contributors });
  }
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
  const newlyTagged = [];
  if ("contributors" in b) {
    const prevSet = new Set((project.contributors || []).map((c) => String(c).toLowerCase()));
    const parsedContrib = parseContributorsWithRoles(b.contributors, project.owner);
    const next = parsedContrib.contributors;
    for (const ch of next) {
      if (!prevSet.has(ch.toLowerCase())) newlyTagged.push(ch);
    }
    project.contributors = next;
    project.contributorRoles = parsedContrib.roles;
  }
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
  for (const ch of newlyTagged) {
    addNotification({
      recipient: ch,
      actor: req.authUser.handle,
      type: "contributor",
      title: `@${req.authUser.handle} tagged you as a contributor`,
      body: project.title,
      link: `#/p/${project.id}`,
    });
  }
  res.json({ project: summarize(project) });
});

app.delete("/api/projects/:id", requireAuth, (req, res) => {
  const db = readDb();
  const idx = db.projects.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Project not found." });
  const proj = db.projects[idx];
  const user = req.authUser.handle.toLowerCase();
  const isOwner = (proj.owner || "").toLowerCase() === user;
  const isMod = isModRole(req.authUser.role);
  if (!isOwner && !isMod) {
    return res.status(403).json({ error: "Only the project owner or a moderator can delete this project." });
  }
  db.projects.splice(idx, 1);
  writeDb(db);

  const mdb = readModeration();
  let modChanged = false;
  if (mdb.featuredProjectIds.includes(proj.id)) {
    mdb.featuredProjectIds = mdb.featuredProjectIds.filter((fid) => fid !== proj.id);
    modChanged = true;
  }
  if (mdb.potdProjectId === proj.id) {
    mdb.potdProjectId = null;
    modChanged = true;
  }
  if (!isOwner && isMod) {
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "delete_project",
      target: `${proj.title} (@${proj.owner})`,
      details: `Removed project ${proj.id}`,
    });
    modChanged = true;
    addNotification({
      recipient: proj.owner,
      actor: req.authUser.handle,
      type: "moderation",
      title: `A moderator removed "${proj.title}"`,
      link: "#/",
    });
  }
  if (modChanged) writeModeration(mdb);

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
        peaks: Array.isArray(b.audio.peaks) && b.audio.peaks.length >= 16
          ? b.audio.peaks.slice(0, 128).map((v) => Number(Math.max(0.08, Math.min(1, Number(v) || 0.12)).toFixed(3)))
          : generatePeaks(fn),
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
    peaks: Array.isArray(b.audio.peaks) && b.audio.peaks.length >= 16
      ? b.audio.peaks.slice(0, 128).map((val) => Number(Math.max(0.08, Math.min(1, Number(val) || 0.12)).toFixed(3)))
      : generatePeaks(fn + nextNum),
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

app.post("/api/projects/:id/repost", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  if (project.visibility !== "public") return res.status(403).json({ error: "Only public projects can be reposted." });
  const note = sanitizeText(req.body?.note || "", 140);
  const meKey = req.authUser.handle.toLowerCase();
  if (!Array.isArray(project.reposts)) project.reposts = [];
  const idx = project.reposts.findIndex((rp) => String(rp?.handle || "").toLowerCase() === meKey);
  let reposted = false;
  if (idx >= 0) {
    project.reposts.splice(idx, 1);
  } else {
    project.reposts.push({ handle: req.authUser.handle, note, createdAt: new Date().toISOString() });
    reposted = true;
  }
  writeDb(db);
  if (reposted) {
    addNotification({
      recipient: project.owner,
      actor: req.authUser.handle,
      type: "repost",
      title: `@${req.authUser.handle} reposted ${project.title}`,
      body: note,
      link: `#/p/${project.id}`,
    });
  }
  res.json({ project: summarize(project), reposted, repostCount: project.reposts.length });
});

app.post("/api/projects/:id/tracks/:trackId/versions/:versionId/vote", requireAuth, (req, res) => {
  const db = readDb();
  const project = db.projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  if (!canView(project, req.authUser.handle, req.body?.key)) {
    return res.status(403).json({ error: "Access denied." });
  }
  const track = (project.tracks || []).find((t) => t.id === req.params.trackId);
  if (!track) return res.status(404).json({ error: "Track not found." });
  const ver = (track.versions || []).find((v) => v.id === req.params.versionId);
  if (!ver) return res.status(404).json({ error: "Version not found." });
  const meKey = req.authUser.handle.toLowerCase();
  const votes = Array.isArray(ver.votes) ? ver.votes.map((v) => String(v).toLowerCase()) : [];
  let voted = false;
  if (votes.includes(meKey)) {
    ver.votes = votes.filter((v) => v !== meKey);
  } else {
    ver.votes = [...votes, meKey];
    voted = true;
  }
  writeDb(db);
  if (voted) {
    addNotification({
      recipient: project.owner,
      actor: req.authUser.handle,
      type: "vote",
      title: `@${req.authUser.handle} voted for ${ver.label} on ${track.title}`,
      link: `#/p/${project.id}`,
    });
  }
  res.json({ project: summarize(project), voted, voteCount: ver.votes.length });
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
  const commentsList = Array.isArray(track.comments) ? track.comments : [];
  const rawParentId = typeof req.body?.parentId === "string" ? req.body.parentId.trim() : "";
  let parentId = null;
  let parentAuthor = "";
  if (rawParentId) {
    const existing = commentsList.find((c) => c.id === rawParentId);
    if (existing) {
      parentId = existing.parentId ? String(existing.parentId) : rawParentId;
      parentAuthor = String(existing.author || "");
    }
  }
  const ts = parentId === null && req.body?.timestamp !== null && req.body?.timestamp !== undefined && req.body?.timestamp !== ""
    ? Math.max(0, Math.min(7200, Math.floor(Number(req.body.timestamp) || 0)))
    : null;
  const comment = {
    id: `tc_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    author: req.authUser.handle,
    body: text,
    timestamp: ts,
    parentId,
    createdAt: new Date().toISOString(),
  };
  if (!Array.isArray(track.comments)) track.comments = [];
  track.comments.push(comment);
  writeDb(db);
  const notified = [project.owner];
  if (parentId && parentAuthor && parentAuthor.toLowerCase() !== String(project.owner || "").toLowerCase()) {
    addNotification({
      recipient: parentAuthor,
      actor: req.authUser.handle,
      type: "reply",
      title: `@${req.authUser.handle} replied to your note on ${track.title}`,
      body: text,
      link: `#/p/${project.id}`,
    });
    notified.push(parentAuthor);
  }
  addNotification({
    recipient: project.owner,
    actor: req.authUser.handle,
    type: "comment",
    title: `@${req.authUser.handle} ${parentId ? "replied on" : "left a note on"} ${track.title}`,
    body: text,
    link: `#/p/${project.id}`,
  });
  notifyMentions({ text, actor: req.authUser.handle, contextTitle: track.title, link: `#/p/${project.id}`, excludeLower: notified });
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
  const isAllowedOwner = target.author.toLowerCase() === user || (project.owner || "").toLowerCase() === user;
  const isMod = isModRole(req.authUser.role);
  if (!isAllowedOwner && !isMod) {
    return res.status(403).json({ error: "Cannot delete this note." });
  }
  track.comments = track.comments.filter((c) => c.id !== target.id && c.parentId !== target.id);
  writeDb(db);
  if (!isAllowedOwner && isMod) {
    const mdb = readModeration();
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "delete_comment",
      target: `@${target.author} on ${project.title}`,
      details: String(target.body || "").slice(0, 120),
    });
    writeModeration(mdb);
  }
  res.json({ project: summarize(project) });
});

// Producer Profile System (persisted in data/profiles.json)
const PROFILES_PATH = path.join(DATA_DIR, "profiles.json");

function getSeedProfiles() {
  return { profiles: [] };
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

  const links = Array.isArray(profile.links)
    ? profile.links.map((lnk) => (lnk && typeof lnk === "object" && lnk.label ? { ...lnk, label: censorText(String(lnk.label)) } : lnk))
    : [];

  return {
    handle: profile.handle,
    displayName: censorText(String(profile.displayName || profile.handle)),
    bio: censorText(String(profile.bio || "")),
    gear: censorText(String(profile.gear || "")),
    location: censorText(String(profile.location || "")),
    avatar: profile.avatar || null,
    links,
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
  const adb = readAccounts();
  const suspended = getSuspendedHandleSet(adb);
  const isMod = isModRole(req.authUser?.role);
  const viewer = req.authUser?.handle || "";
  const q = String(req.query.q || "").trim().toLowerCase();

  let list = pdb.profiles
    .filter((p) => isMod || !suspended.has((p.handle || "").toLowerCase()))
    .map((p) => {
      const summary = buildProfileSummary(p, pdb.profiles, db.projects, viewer);
      const acc = (adb.accounts || []).find((a) => (a.handle || "").toLowerCase() === (p.handle || "").toLowerCase());
      return { ...summary, suspended: Boolean(acc?.suspended), role: acc?.role || "member" };
    });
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
  const adb = readAccounts();
  const viewer = req.authUser?.handle || "";
  const viewerKey = viewer.toLowerCase();
  const isMod = isModRole(req.authUser?.role);
  const targetHandle = sanitizeHandle(req.params.handle, "you");
  const targetKey = targetHandle.toLowerCase();

  const existing = pdb.profiles.find((p) => (p.handle || "").toLowerCase() === targetKey);
  const targetAcc = (adb.accounts || []).find((a) => (a.handle || "").toLowerCase() === targetKey);
  const isTargetSuspended = Boolean(targetAcc?.suspended);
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
  const projects = (isTargetSuspended && !isMod)
    ? []
    : db.projects
        .filter((pr) => (pr.owner || "").toLowerCase() === targetKey && (isSelf || isMod || pr.visibility === "public"))
        .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
        .map((pr) => summarize(pr));

  const featuredProject = (profile.featuredProjectId && (!isTargetSuspended || isMod))
    ? projects.find((pr) => pr.id === profile.featuredProjectId) || null
    : null;

  const suspendedSet = getSuspendedHandleSet(adb);
  const followingList = pdb.profiles
    .filter((other) => !suspendedSet.has((other.handle || "").toLowerCase()) && (other.handle || "").toLowerCase() !== targetKey && Array.isArray(other.followers) && other.followers.includes(targetKey))
    .map((other) => buildProfileSummary(other, pdb.profiles, db.projects, viewer));

  const profByKey = new Map(pdb.profiles.map((p) => [String(p.handle || "").toLowerCase(), p]));
  const followerKeys = [...new Set((profile.followers || []).map((f) => String(f || "").toLowerCase()).filter(Boolean))];
  const followersList = followerKeys
    .filter((fk) => !suspendedSet.has(fk))
    .map((fk) => profByKey.get(fk))
    .filter(Boolean)
    .map((other) => buildProfileSummary(other, pdb.profiles, db.projects, viewer));

  const profSummary = buildProfileSummary(profile, pdb.profiles, db.projects, viewer);
  profSummary.suspended = isTargetSuspended;
  profSummary.suspendedReason = isMod && isTargetSuspended ? String(targetAcc?.suspendedReason || "") : "";
  profSummary.role = targetAcc?.role || "member";
  if (isTargetSuspended && !isMod) {
    profSummary.projectCount = 0;
    profSummary.publicProjectCount = 0;
    profSummary.trackCount = 0;
  }

  res.json({
    profile: profSummary,
    projects,
    featuredProject,
    followingList,
    followersList,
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
  if (isFollowing) {
    addNotification({
      recipient: target.handle,
      actor: viewerRaw,
      type: "follow",
      title: `@${viewerRaw} started following you`,
      link: `#/u/${encodeURIComponent(viewerRaw)}`,
    });
  }
  res.json({ isFollowing, followerCount: target.followers.length });
});

// Authentication & Account Management Routes
app.get("/api/auth/me", (req, res) => {
  getEffectiveAdminSetupCode();
  if (!req.authUser) return res.json({ user: null, profile: null });
  const pdb = readProfiles();
  const db = readDb();
  const p = ensureProfile(pdb, req.authUser.handle);
  let modOpenReports = 0;
  if (isModRole(req.authUser.role)) {
    const mdb = readModeration();
    modOpenReports = (mdb.reports || []).filter((r) => r.status === "open").length;
  }
  return res.json({
    user: req.authUser,
    modOpenReports,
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
  if (account.suspended) {
    const reason = String(account.suspendedReason || "").trim();
    return res.status(403).json({ error: reason ? `Account suspended: ${reason}` : "This account has been suspended." });
  }

  const pdb = readProfiles();
  const profile = ensureProfile(pdb, account.handle);
  writeProfiles(pdb);
  const db = readDb();
  createSession(account, res, req);
  let modOpenReports = 0;
  if (isModRole(account.role)) {
    const mdb = readModeration();
    modOpenReports = (mdb.reports || []).filter((r) => r.status === "open").length;
  }
  res.json({
    user: sanitizeAccount(account),
    modOpenReports,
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

function renameHandleAcrossData(oldHandle, newHandle, userId) {
  const oldKey = String(oldHandle || "").toLowerCase();
  const newKey = String(newHandle || "").toLowerCase();
  if (!oldKey || !newKey) return;

  const sdb = readSessions();
  let sChanged = false;
  for (const s of sdb.sessions) {
    if (s.userId === userId || String(s.handle || "").toLowerCase() === oldKey) {
      if (s.handle !== newHandle) {
        s.handle = newHandle;
        sChanged = true;
      }
    }
  }
  if (sChanged) writeSessions(sdb);

  const pdb = readProfiles();
  let pChanged = false;
  for (const p of pdb.profiles) {
    if (String(p.handle || "").toLowerCase() === oldKey && p.handle !== newHandle) {
      p.handle = newHandle;
      pChanged = true;
    }
    if (Array.isArray(p.followers)) {
      const nextFollowers = [];
      const seen = new Set();
      let fMod = false;
      for (const f of p.followers) {
        const fk = String(f || "").toLowerCase();
        const mapped = fk === oldKey ? newKey : fk;
        if (fk === oldKey) fMod = true;
        if (mapped && !seen.has(mapped)) {
          seen.add(mapped);
          nextFollowers.push(mapped);
        }
      }
      if (fMod || nextFollowers.length !== p.followers.length) {
        p.followers = nextFollowers;
        pChanged = true;
      }
    }
  }
  if (pChanged) writeProfiles(pdb);

  const db = readDb();
  let dbChanged = false;
  for (const pr of db.projects) {
    if (String(pr.owner || "").toLowerCase() === oldKey && pr.owner !== newHandle) {
      pr.owner = newHandle;
      dbChanged = true;
    }
    if (String(pr.artist || "").toLowerCase() === oldKey && pr.artist !== newHandle) {
      pr.artist = newHandle;
      dbChanged = true;
    }
    if (Array.isArray(pr.contributors)) {
      const nextContrib = [];
      const seen = new Set();
      let cMod = false;
      for (const c of pr.contributors) {
        const ck = String(c || "").toLowerCase();
        const val = ck === oldKey ? newHandle : c;
        if (ck === oldKey && c !== newHandle) cMod = true;
        const vk = String(val || "").toLowerCase();
        if (vk && !seen.has(vk)) {
          seen.add(vk);
          nextContrib.push(val);
        }
      }
      if (cMod || nextContrib.length !== pr.contributors.length) {
        pr.contributors = nextContrib;
        dbChanged = true;
      }
    }
    if (pr.contributorRoles && typeof pr.contributorRoles === "object" && Object.prototype.hasOwnProperty.call(pr.contributorRoles, oldKey)) {
      const roleVal = pr.contributorRoles[oldKey];
      delete pr.contributorRoles[oldKey];
      if (!Object.prototype.hasOwnProperty.call(pr.contributorRoles, newKey)) {
        pr.contributorRoles[newKey] = roleVal;
      }
      dbChanged = true;
    }
    if (Array.isArray(pr.reposts)) {
      for (const r of pr.reposts) {
        if (String(r.handle || "").toLowerCase() === oldKey && r.handle !== newHandle) {
          r.handle = newHandle;
          dbChanged = true;
        }
      }
    }
    for (const tr of pr.tracks || []) {
      for (const v of tr.versions || []) {
        if (Array.isArray(v.votes)) {
          const nextVotes = [];
          const seen = new Set();
          let vMod = false;
          for (const vt of v.votes) {
            const vk = String(vt || "").toLowerCase();
            const mapped = vk === oldKey ? newKey : vk;
            if (vk === oldKey) vMod = true;
            if (mapped && !seen.has(mapped)) {
              seen.add(mapped);
              nextVotes.push(mapped);
            }
          }
          if (vMod || nextVotes.length !== v.votes.length) {
            v.votes = nextVotes;
            dbChanged = true;
          }
        }
      }
      for (const c of tr.comments || []) {
        if (String(c.author || "").toLowerCase() === oldKey && c.author !== newHandle) {
          c.author = newHandle;
          dbChanged = true;
        }
      }
    }
  }
  if (dbChanged) writeDb(db);

  const ndb = readNotifications();
  let nChanged = false;
  const oldUserLink = `#/u/${encodeURIComponent(oldHandle)}`;
  const newUserLink = `#/u/${encodeURIComponent(newHandle)}`;
  const oldDmLink = `#/dm/${encodeURIComponent(oldHandle)}`;
  const newDmLink = `#/dm/${encodeURIComponent(newHandle)}`;
  for (const n of ndb.notifications) {
    if (String(n.recipient || "").toLowerCase() === oldKey && n.recipient !== newKey) {
      n.recipient = newKey;
      nChanged = true;
    }
    if (String(n.actor || "").toLowerCase() === oldKey && n.actor !== newHandle) {
      n.actor = newHandle;
      nChanged = true;
    }
    if (n.link === oldUserLink || n.link === `#/u/${oldHandle}`) {
      n.link = newUserLink;
      nChanged = true;
    } else if (n.link === oldDmLink || n.link === `#/dm/${oldHandle}`) {
      n.link = newDmLink;
      nChanged = true;
    }
  }
  if (nChanged) writeNotifications(ndb);

  const mdb = readMessages();
  let mChanged = false;
  for (const m of mdb.messages) {
    if (String(m.from || "").toLowerCase() === oldKey && m.from !== newHandle) {
      m.from = newHandle;
      mChanged = true;
    }
    if (String(m.to || "").toLowerCase() === oldKey && m.to !== newHandle) {
      m.to = newHandle;
      mChanged = true;
    }
  }
  if (mChanged) writeMessages(mdb);
}

app.patch("/api/auth/account", requireAuth, (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;
  const b = req.body || {};
  const adb = readAccounts();
  const account = adb.accounts.find((a) => a.id === req.authUser.id);
  if (!account) return res.status(404).json({ error: "Account not found." });

  const oldHandle = account.handle;
  let changedHandle = false;
  let changedPassword = false;

  if (typeof b.handle === "string") {
    const nextHandle = sanitizeText(b.handle.trim().replace(/^@+/, ""), 24);
    if (!HANDLE_RE.test(nextHandle)) {
      return res.status(400).json({ error: "Handle must be 3–24 characters using letters, numbers, dots, underscores, or hyphens." });
    }
    const nextKey = nextHandle.toLowerCase();
    if (adb.accounts.some((a) => a.id !== account.id && a.handle.toLowerCase() === nextKey)) {
      return res.status(409).json({ error: "That handle is already taken." });
    }
    if (nextHandle !== account.handle) {
      account.handle = nextHandle;
      changedHandle = true;
    }
  }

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
  if (changedHandle) {
    renameHandleAcrossData(oldHandle, account.handle, account.id);
  }
  if (changedPassword) {
    revokeAllUserSessions(account.id);
    createSession(account, res, req);
  }
  const pdb = readProfiles();
  const profile = ensureProfile(pdb, account.handle);
  const db = readDb();
  res.json({
    user: sanitizeAccount(account),
    profile: buildProfileSummary(profile, pdb.profiles, db.projects, account.handle),
  });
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

// Notifications & Direct Messages
app.get("/api/notifications", requireAuth, (req, res) => {
  const me = req.authUser.handle.toLowerCase();
  const ndb = readNotifications();
  const list = ndb.notifications
    .filter((n) => n.recipient === me)
    .slice(0, 60)
    .map((n) => ({
      ...n,
      title: n.title !== undefined ? censorText(String(n.title)) : n.title,
      body: n.body !== undefined ? censorText(String(n.body)) : n.body,
    }));
  const unreadCount = list.filter((n) => !n.read).length;
  let modOpenReports = 0;
  if (isModRole(req.authUser.role)) {
    const mdb = readModeration();
    modOpenReports = (mdb.reports || []).filter((r) => r.status === "open").length;
  }
  res.json({ notifications: list, unreadCount, modOpenReports });
});

app.post("/api/notifications/read", requireAuth, (req, res) => {
  const me = req.authUser.handle.toLowerCase();
  const id = typeof req.body?.id === "string" ? req.body.id : "";
  const ndb = readNotifications();
  for (const n of ndb.notifications) {
    if (n.recipient !== me) continue;
    if (!id || n.id === id) n.read = true;
  }
  writeNotifications(ndb);
  const unreadCount = ndb.notifications.filter((n) => n.recipient === me && !n.read).length;
  res.json({ ok: true, unreadCount });
});

app.get("/api/dm/threads", requireAuth, (req, res) => {
  const me = req.authUser.handle.toLowerCase();
  const mdb = readMessages();
  const pdb = readProfiles();
  const profByKey = new Map(pdb.profiles.map((p) => [String(p.handle || "").toLowerCase(), p]));
  const threadMap = new Map();
  let totalUnread = 0;

  for (const m of mdb.messages) {
    const fromKey = String(m.from || "").toLowerCase();
    const toKey = String(m.to || "").toLowerCase();
    if (fromKey !== me && toKey !== me) continue;
    const peerKey = fromKey === me ? toKey : fromKey;
    const peerRaw = fromKey === me ? m.to : m.from;
    const isUnread = toKey === me && !m.read;
    if (isUnread) totalUnread++;
    const prev = threadMap.get(peerKey);
    if (!prev || new Date(m.createdAt) > new Date(prev.lastAt)) {
      const p = profByKey.get(peerKey);
      threadMap.set(peerKey, {
        handle: p?.handle || peerRaw,
        displayName: censorText(String(p?.displayName || peerRaw)),
        avatar: p?.avatar || null,
        lastMessage: censorText(String(m.text || "")),
        lastAt: m.createdAt,
        unreadCount: (prev?.unreadCount || 0) + (isUnread ? 1 : 0),
      });
    } else if (isUnread) {
      prev.unreadCount += 1;
    }
  }

  const threads = [...threadMap.values()].sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  res.json({ threads, unreadCount: totalUnread });
});

app.get("/api/dm/messages/:handle", requireAuth, (req, res) => {
  const me = req.authUser.handle.toLowerCase();
  const peerHandle = sanitizeHandle(req.params.handle, "");
  const peerKey = peerHandle.toLowerCase();
  if (!peerKey) return res.status(400).json({ error: "Invalid handle." });
  if (peerKey === me) return res.status(400).json({ error: "Cannot open a DM with yourself." });

  const pdb = readProfiles();
  const db = readDb();
  const peerProf = pdb.profiles.find((p) => String(p.handle || "").toLowerCase() === peerKey);
  const mdb = readMessages();
  let changed = false;
  const messages = [];
  for (const m of mdb.messages) {
    const f = String(m.from || "").toLowerCase();
    const t = String(m.to || "").toLowerCase();
    if ((f === me && t === peerKey) || (f === peerKey && t === me)) {
      if (t === me && !m.read) { m.read = true; changed = true; }
      messages.push({ ...m, text: censorText(String(m.text || "")) });
    }
  }
  if (changed) writeMessages(mdb);

  // Also mark matching DM notifications as read
  const ndb = readNotifications();
  let nChanged = false;
  for (const n of ndb.notifications) {
    if (n.recipient === me && n.type === "dm" && String(n.actor || "").toLowerCase() === peerKey && !n.read) {
      n.read = true;
      nChanged = true;
    }
  }
  if (nChanged) writeNotifications(ndb);

  res.json({
    peer: peerProf
      ? buildProfileSummary(peerProf, pdb.profiles, db.projects, req.authUser.handle)
      : { handle: peerHandle, displayName: peerHandle, avatar: null },
    messages,
  });
});

app.post("/api/dm/messages/:handle", requireAuth, (req, res) => {
  const meRaw = req.authUser.handle;
  const me = meRaw.toLowerCase();
  const peerHandle = sanitizeHandle(req.params.handle, "");
  const peerKey = peerHandle.toLowerCase();
  if (!peerKey) return res.status(400).json({ error: "Invalid handle." });
  if (peerKey === me) return res.status(400).json({ error: "You cannot message yourself." });

  const text = sanitizeText(req.body?.text, 1000);
  if (!text) return res.status(400).json({ error: "Message cannot be empty." });

  const adb = readAccounts();
  const targetAcc = adb.accounts.find((a) => a.handle.toLowerCase() === peerKey);
  if (!targetAcc) return res.status(404).json({ error: `Producer @${peerHandle} not found.` });
  if (targetAcc.suspended) return res.status(403).json({ error: "Cannot message a suspended account." });

  const mdb = readMessages();
  const msg = {
    id: `dm_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    from: meRaw,
    to: targetAcc.handle,
    text,
    read: false,
    createdAt: new Date().toISOString(),
  };
  mdb.messages.push(msg);
  writeMessages(mdb);

  addNotification({
    recipient: targetAcc.handle,
    actor: meRaw,
    type: "dm",
    title: `@${meRaw} sent you a message`,
    body: text,
    link: `#/dm/${encodeURIComponent(meRaw)}`,
  });

  res.status(201).json({ message: msg });
});

// Reporting & Moderation API Routes
app.post("/api/reports", requireAuth, (req, res) => {
  const b = req.body || {};
  const targetType = String(b.targetType || "").trim().toLowerCase();
  if (!["project", "comment", "profile"].includes(targetType)) {
    return res.status(400).json({ error: "Invalid report target type." });
  }
  const targetId = sanitizeText(String(b.targetId || ""), 120);
  const projectId = sanitizeText(String(b.projectId || ""), 120);
  const trackId = sanitizeText(String(b.trackId || ""), 120);
  const reason = sanitizeText(String(b.reason || "other"), 60) || "other";
  const details = sanitizeText(String(b.details || ""), 600);
  const reporter = req.authUser.handle;

  let targetLabel = targetId;
  let targetHandle = "";
  let link = "#/";
  let resolvedProjectId = projectId;
  let resolvedTrackId = trackId;

  const db = readDb();
  if (targetType === "project") {
    const pr = db.projects.find((p) => p.id === (targetId || projectId));
    if (!pr) return res.status(404).json({ error: "Project not found." });
    resolvedProjectId = pr.id;
    targetHandle = pr.owner || "";
    targetLabel = `${pr.title} (@${targetHandle})`;
    link = `#/p/${pr.id}`;
  } else if (targetType === "comment") {
    const pr = db.projects.find((p) => p.id === projectId);
    const tr = pr ? (pr.tracks || []).find((t) => t.id === trackId) : null;
    const cm = tr ? (tr.comments || []).find((c) => c.id === targetId) : null;
    if (!pr || !tr || !cm) return res.status(404).json({ error: "Note not found." });
    resolvedProjectId = pr.id;
    resolvedTrackId = tr.id;
    targetHandle = cm.author || "";
    targetLabel = `Note by @${targetHandle}: "${String(cm.body || "").slice(0, 80)}"`;
    link = `#/p/${pr.id}`;
  } else if (targetType === "profile") {
    const handle = sanitizeHandle(targetId || String(b.targetHandle || ""), "");
    if (!handle) return res.status(400).json({ error: "Invalid producer handle." });
    targetHandle = handle;
    targetLabel = `@${handle}`;
    link = `#/u/${encodeURIComponent(handle)}`;
  }

  if (targetHandle && targetHandle.toLowerCase() === reporter.toLowerCase()) {
    return res.status(400).json({ error: "You cannot report your own content." });
  }

  const mdb = readModeration();
  const duplicate = (mdb.reports || []).find(
    (r) =>
      r.status === "open" &&
      String(r.reporter || "").toLowerCase() === reporter.toLowerCase() &&
      r.targetType === targetType &&
      r.targetId === (targetType === "profile" ? targetHandle : targetId)
  );
  if (duplicate) {
    return res.status(409).json({ error: "You already have an open report for this item." });
  }

  const report = {
    id: `rp_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    targetType,
    targetId: targetType === "profile" ? targetHandle : targetId,
    projectId: resolvedProjectId || "",
    trackId: resolvedTrackId || "",
    targetHandle,
    targetLabel,
    link,
    reason,
    details,
    reporter,
    status: "open",
    resolutionNote: "",
    resolvedBy: "",
    resolvedAt: null,
    createdAt: new Date().toISOString(),
  };
  mdb.reports.unshift(report);
  if (mdb.reports.length > 500) mdb.reports = mdb.reports.slice(0, 500);
  writeModeration(mdb);

  notifyModerators({
    actor: reporter,
    type: "report",
    title: `@${reporter} reported ${targetType}: ${targetLabel}`,
    body: details || reason,
    link: "#/mod",
  });

  res.status(201).json({ report });
});

app.post("/api/mod/claim", requireAuth, (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  if (!code) return res.status(400).json({ error: "Enter a setup or moderator code." });

  const adminSetupCode = getEffectiveAdminSetupCode();
  const mdb = readModeration();
  const adb = readAccounts();
  const acc = adb.accounts.find((a) => a.id === req.authUser.id);
  if (!acc) return res.status(404).json({ error: "Account not found." });

  let nextRole = "";
  if (adminSetupCode && code === adminSetupCode) {
    nextRole = "admin";
    if (!process.env.EPHORIA_ADMIN_CODE && fs.existsSync(ADMIN_CODE_PATH)) {
      try { fs.unlinkSync(ADMIN_CODE_PATH); } catch {}
    }
  } else if (mdb.modCode && code === mdb.modCode) {
    nextRole = acc.role === "admin" ? "admin" : "moderator";
  } else {
    return res.status(403).json({ error: "Invalid setup or moderator code." });
  }

  acc.role = nextRole;
  writeAccounts(adb);
  appendAuditLog(mdb, {
    actor: acc.handle,
    action: "claim_role",
    target: `@${acc.handle}`,
    details: `Claimed ${nextRole} access via code`,
  });
  writeModeration(mdb);

  res.json({ ok: true, user: sanitizeAccount(acc) });
});

app.get("/api/mod/overview", requireMod, (req, res) => {
  const mdb = readModeration();
  const db = readDb();
  const adb = readAccounts();
  const pdb = readProfiles();
  const profMap = new Map(pdb.profiles.map((p) => [String(p.handle || "").toLowerCase(), p]));
  const featuredSet = new Set(mdb.featuredProjectIds || []);

  const projects = (db.projects || [])
    .slice()
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .map((pr) => ({
      id: pr.id,
      title: censorText(String(pr.title || "")),
      owner: pr.owner || "",
      visibility: pr.visibility || "private",
      description: censorText(String(pr.description || "")).slice(0, 160),
      cover: pr.cover || null,
      trackCount: (pr.tracks || []).length,
      commentCount: (pr.tracks || []).reduce((acc, t) => acc + ((t.comments || []).length), 0),
      featured: featuredSet.has(pr.id),
      isPotd: mdb.potdProjectId === pr.id,
      createdAt: pr.createdAt,
      updatedAt: pr.updatedAt,
    }));

  const recentComments = [];
  for (const pr of db.projects || []) {
    for (const tr of pr.tracks || []) {
      for (const cm of tr.comments || []) {
        recentComments.push({
          id: cm.id,
          projectId: pr.id,
          projectTitle: censorText(String(pr.title || "")),
          trackId: tr.id,
          trackTitle: censorText(String(tr.title || "")),
          author: cm.author || "",
          body: censorText(String(cm.body || "")),
          createdAt: cm.createdAt,
        });
      }
    }
  }
  recentComments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const accounts = (adb.accounts || [])
    .map((a) => {
      const key = String(a.handle || "").toLowerCase();
      const prof = profMap.get(key);
      const projCount = (db.projects || []).filter((pr) => String(pr.owner || "").toLowerCase() === key).length;
      return {
        handle: a.handle,
        displayName: censorText(String(prof?.displayName || a.handle)),
        role: a.role || "member",
        suspended: Boolean(a.suspended),
        suspendedReason: a.suspended ? String(a.suspendedReason || "") : "",
        projectCount: projCount,
        createdAt: a.createdAt,
      };
    })
    .sort((a, b) => {
      const rank = { admin: 0, moderator: 1, member: 2 };
      const ra = rank[a.role] ?? 2;
      const rb = rank[b.role] ?? 2;
      return ra - rb || a.handle.localeCompare(b.handle);
    });

  const removedSet = new Set((mdb.removedDefaultWords || []).map((w) => String(w || "").toLowerCase()));
  const defaultWords = DEFAULT_CENSOR_WORDS.map((w) => ({
    word: w,
    enabled: !removedSet.has(w.toLowerCase()),
  }));

  res.json({
    openReportCount: (mdb.reports || []).filter((r) => r.status === "open").length,
    reports: mdb.reports || [],
    projects,
    recentComments: recentComments.slice(0, 80),
    accounts,
    featuredIds: mdb.featuredProjectIds || [],
    potdProjectId: mdb.potdProjectId || null,
    wordFilter: {
      activeCount: getActiveCensorWords(mdb).length,
      customWords: mdb.customBlockedWords || [],
      defaultWords,
    },
    modCode: isAdminRole(req.authUser.role) ? (mdb.modCode || "") : undefined,
    auditLog: (mdb.auditLog || []).slice(0, 100),
  });
});

app.patch("/api/mod/reports/:id", requireMod, (req, res) => {
  const b = req.body || {};
  const status = String(b.status || "").trim().toLowerCase();
  if (!["open", "resolved", "dismissed"].includes(status)) {
    return res.status(400).json({ error: "Invalid report status." });
  }
  const mdb = readModeration();
  const report = (mdb.reports || []).find((r) => r.id === req.params.id);
  if (!report) return res.status(404).json({ error: "Report not found." });

  report.status = status;
  report.resolutionNote = sanitizeText(String(b.note || ""), 240);
  report.resolvedBy = status === "open" ? "" : req.authUser.handle;
  report.resolvedAt = status === "open" ? null : new Date().toISOString();
  appendAuditLog(mdb, {
    actor: req.authUser.handle,
    action: `report_${status}`,
    target: report.targetLabel || report.id,
    details: report.resolutionNote || `Marked report ${status}`,
  });
  writeModeration(mdb);
  res.json({ report });
});

app.post("/api/mod/projects/:id/action", requireMod, (req, res) => {
  const b = req.body || {};
  const action = String(b.action || "").trim().toLowerCase();
  const db = readDb();
  const idx = db.projects.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Project not found." });
  const proj = db.projects[idx];
  const mdb = readModeration();

  if (action === "feature") {
    if (proj.visibility !== "public") {
      return res.status(400).json({ error: "Only public projects can be featured on feeds." });
    }
    if (!mdb.featuredProjectIds.includes(proj.id)) {
      mdb.featuredProjectIds.unshift(proj.id);
    }
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "feature_project",
      target: `${proj.title} (@${proj.owner})`,
      details: "Added to Featured feed shelf",
    });
    writeModeration(mdb);
    addNotification({
      recipient: proj.owner,
      actor: req.authUser.handle,
      type: "featured",
      title: `Your project "${proj.title}" is now Featured`,
      link: `#/p/${proj.id}`,
    });
    return res.json({ ok: true, featured: true, featuredIds: mdb.featuredProjectIds });
  }

  if (action === "unfeature") {
    mdb.featuredProjectIds = mdb.featuredProjectIds.filter((fid) => fid !== proj.id);
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "unfeature_project",
      target: `${proj.title} (@${proj.owner})`,
      details: "Removed from Featured feed shelf",
    });
    writeModeration(mdb);
    return res.json({ ok: true, featured: false, featuredIds: mdb.featuredProjectIds });
  }

  if (action === "set_potd") {
    if (proj.visibility !== "public") {
      return res.status(400).json({ error: "Only public projects can be set as Project of the Day." });
    }
    mdb.potdProjectId = proj.id;
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "set_potd",
      target: `${proj.title} (@${proj.owner})`,
      details: "Pinned as Project of the Day",
    });
    writeModeration(mdb);
    addNotification({
      recipient: proj.owner,
      actor: req.authUser.handle,
      type: "featured",
      title: `"${proj.title}" was picked as Project of the Day`,
      link: `#/p/${proj.id}`,
    });
    return res.json({ ok: true, potdProjectId: mdb.potdProjectId });
  }

  if (action === "clear_potd") {
    mdb.potdProjectId = null;
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "clear_potd",
      target: `${proj.title} (@${proj.owner})`,
      details: "Reverted Project of the Day to automatic pick",
    });
    writeModeration(mdb);
    return res.json({ ok: true, potdProjectId: null });
  }

  if (action === "set_visibility") {
    const vis = String(b.visibility || "").trim().toLowerCase();
    if (!VALID_VISIBILITY.has(vis)) {
      return res.status(400).json({ error: "Invalid visibility." });
    }
    proj.visibility = vis;
    proj.updatedAt = new Date().toISOString();
    writeDb(db);
    if (vis !== "public") {
      mdb.featuredProjectIds = mdb.featuredProjectIds.filter((fid) => fid !== proj.id);
      if (mdb.potdProjectId === proj.id) mdb.potdProjectId = null;
    }
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "set_visibility",
      target: `${proj.title} (@${proj.owner})`,
      details: `Changed visibility to ${vis}`,
    });
    writeModeration(mdb);
    return res.json({ ok: true, visibility: vis });
  }

  if (action === "delete") {
    db.projects.splice(idx, 1);
    writeDb(db);
    mdb.featuredProjectIds = mdb.featuredProjectIds.filter((fid) => fid !== proj.id);
    if (mdb.potdProjectId === proj.id) mdb.potdProjectId = null;
    appendAuditLog(mdb, {
      actor: req.authUser.handle,
      action: "delete_project",
      target: `${proj.title} (@${proj.owner})`,
      details: sanitizeText(String(b.reason || "Removed by moderator"), 180),
    });
    writeModeration(mdb);
    addNotification({
      recipient: proj.owner,
      actor: req.authUser.handle,
      type: "moderation",
      title: `A moderator removed "${proj.title}"`,
      link: "#/",
    });
    return res.json({ ok: true });
  }

  return res.status(400).json({ error: "Unknown moderation action." });
});

app.delete("/api/mod/comments", requireMod, (req, res) => {
  const b = req.body || {};
  const projectId = String(b.projectId || "");
  const trackId = String(b.trackId || "");
  const commentId = String(b.commentId || "");
  const db = readDb();
  const proj = db.projects.find((p) => p.id === projectId);
  if (!proj) return res.status(404).json({ error: "Project not found." });
  const tr = (proj.tracks || []).find((t) => t.id === trackId);
  if (!tr) return res.status(404).json({ error: "Track not found." });
  const target = (tr.comments || []).find((c) => c.id === commentId);
  if (!target) return res.status(404).json({ error: "Note not found." });

  tr.comments = tr.comments.filter((c) => c.id !== target.id && c.parentId !== target.id);
  writeDb(db);

  const mdb = readModeration();
  appendAuditLog(mdb, {
    actor: req.authUser.handle,
    action: "delete_comment",
    target: `@${target.author} on ${proj.title}`,
    details: String(target.body || "").slice(0, 120),
  });
  writeModeration(mdb);
  res.json({ ok: true });
});

app.post("/api/mod/users/:handle/suspend", requireMod, (req, res) => {
  const targetHandle = sanitizeHandle(req.params.handle, "");
  const targetKey = targetHandle.toLowerCase();
  if (!targetKey) return res.status(400).json({ error: "Invalid handle." });
  if (targetKey === req.authUser.handle.toLowerCase()) {
    return res.status(400).json({ error: "You cannot suspend your own account." });
  }

  const adb = readAccounts();
  const acc = adb.accounts.find((a) => a.handle.toLowerCase() === targetKey);
  if (!acc) return res.status(404).json({ error: "Account not found." });
  if (acc.role === "admin" && !isAdminRole(req.authUser.role)) {
    return res.status(403).json({ error: "Only an admin can suspend another admin." });
  }
  if (acc.role === "admin") {
    return res.status(400).json({ error: "Demote this admin before suspending." });
  }

  const suspend = req.body?.suspended !== false;
  const reason = sanitizeText(String(req.body?.reason || ""), 200);
  acc.suspended = suspend;
  acc.suspendedReason = suspend ? reason : "";
  acc.suspendedAt = suspend ? new Date().toISOString() : null;
  acc.suspendedBy = suspend ? req.authUser.handle : "";
  writeAccounts(adb);

  if (suspend) {
    revokeAllUserSessions(acc.id);
  }

  const mdb = readModeration();
  appendAuditLog(mdb, {
    actor: req.authUser.handle,
    action: suspend ? "suspend_user" : "unsuspend_user",
    target: `@${acc.handle}`,
    details: suspend ? (reason || "Account suspended") : "Suspension lifted",
  });
  writeModeration(mdb);

  res.json({ ok: true, suspended: acc.suspended, suspendedReason: acc.suspendedReason });
});

app.post("/api/mod/users/:handle/role", requireAdmin, (req, res) => {
  const targetHandle = sanitizeHandle(req.params.handle, "");
  const targetKey = targetHandle.toLowerCase();
  const role = String(req.body?.role || "").trim().toLowerCase();
  if (!["member", "moderator", "admin"].includes(role)) {
    return res.status(400).json({ error: "Invalid role." });
  }

  const adb = readAccounts();
  const acc = adb.accounts.find((a) => a.handle.toLowerCase() === targetKey);
  if (!acc) return res.status(404).json({ error: "Account not found." });
  if (acc.role === "admin" && role !== "admin") {
    const adminCount = adb.accounts.filter((a) => a.role === "admin").length;
    if (adminCount <= 1) {
      return res.status(400).json({ error: "At least one admin account must remain." });
    }
  }

  const prevRole = acc.role || "member";
  acc.role = role;
  writeAccounts(adb);

  const mdb = readModeration();
  appendAuditLog(mdb, {
    actor: req.authUser.handle,
    action: "change_role",
    target: `@${acc.handle}`,
    details: `${prevRole} -> ${role}`,
  });
  writeModeration(mdb);

  if (role !== "member" && acc.handle.toLowerCase() !== req.authUser.handle.toLowerCase()) {
    addNotification({
      recipient: acc.handle,
      actor: req.authUser.handle,
      type: "moderation",
      title: `@${req.authUser.handle} granted you ${role} access`,
      link: "#/mod",
    });
  }

  res.json({ ok: true, handle: acc.handle, role: acc.role });
});

app.post("/api/mod/words", requireMod, (req, res) => {
  const b = req.body || {};
  const action = String(b.action || "").trim().toLowerCase();
  const word = String(b.word || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (word.length < 2 || word.length > 40) {
    return res.status(400).json({ error: "Word must be 2–40 characters." });
  }

  const mdb = readModeration();
  const isDefault = DEFAULT_CENSOR_WORDS.includes(word);

  if (action === "add") {
    if (isDefault) {
      mdb.removedDefaultWords = (mdb.removedDefaultWords || []).filter((w) => w.toLowerCase() !== word);
    } else if (!mdb.customBlockedWords.some((w) => w.toLowerCase() === word)) {
      mdb.customBlockedWords.push(word);
    }
  } else if (action === "remove") {
    mdb.customBlockedWords = (mdb.customBlockedWords || []).filter((w) => w.toLowerCase() !== word);
    if (isDefault && !mdb.removedDefaultWords.some((w) => w.toLowerCase() === word)) {
      mdb.removedDefaultWords.push(word);
    }
  } else if (action === "restore_default") {
    mdb.removedDefaultWords = (mdb.removedDefaultWords || []).filter((w) => w.toLowerCase() !== word);
  } else {
    return res.status(400).json({ error: "Invalid word action." });
  }

  appendAuditLog(mdb, {
    actor: req.authUser.handle,
    action: `word_${action}`,
    target: word,
    details: `${action} "${word}" in word filter`,
  });
  writeModeration(mdb);

  const removedSet = new Set((mdb.removedDefaultWords || []).map((w) => w.toLowerCase()));
  res.json({
    ok: true,
    wordFilter: {
      activeCount: getActiveCensorWords(mdb).length,
      customWords: mdb.customBlockedWords,
      defaultWords: DEFAULT_CENSOR_WORDS.map((w) => ({ word: w, enabled: !removedSet.has(w) })),
    },
  });
});

app.post("/api/mod/code", requireAdmin, (req, res) => {
  const modCode = typeof req.body?.modCode === "string" ? req.body.modCode.trim().slice(0, 64) : "";
  const mdb = readModeration();
  mdb.modCode = modCode;
  appendAuditLog(mdb, {
    actor: req.authUser.handle,
    action: "update_mod_code",
    target: "Moderator invite code",
    details: modCode ? "Updated moderator invite code" : "Cleared moderator invite code",
  });
  writeModeration(mdb);
  res.json({ ok: true, modCode });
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
