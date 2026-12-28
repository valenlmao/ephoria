const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const UPLOADS_DIR = path.join(ROOT, "uploads");
const PUBLIC_DIR = path.join(ROOT, "public");
const DB_PATH = path.join(DATA_DIR, "db.json");

for (const dir of [DATA_DIR, UPLOADS_DIR, PUBLIC_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

app.use(express.json({ limit: "2mb" }));

// Strict allowlists for direct uploads: .mp3 audio and standard raster images only.
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const AUDIO_EXTENSIONS = new Set([".mp3"]);
const AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/x-mpeg",
  "audio/x-mp3",
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB

const PRIMARY_TAGS = [
  {
    slug: "sample-pack",
    name: "Sample Packs",
    description: "Drum kits, one-shots, stems, and field recordings with .mp3 previews and external download links.",
  },
  {
    slug: "music-demo",
    name: "Music Demos",
    description: "Work-in-progress sketches, rough mixes, and open feedback threads with clickable audio timestamps.",
  },
  {
    slug: "software",
    name: "Software",
    description: "Plugins, VSTs, DAW scripts, utilities, and synth preset banks.",
  },
];

const VALID_CATEGORIES = new Set(PRIMARY_TAGS.map((t) => t.slug));

function isValidUrl(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function detectPlatform(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./, "").toLowerCase();
    if (host.includes("drive.google.com") || host.includes("docs.google.com")) return "Google Drive";
    if (host.includes("dropbox.com")) return "Dropbox";
    if (host.includes("soundcloud.com")) return "SoundCloud";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "YouTube";
    if (host.includes("github.com")) return "GitHub";
    if (host.includes("mega.nz") || host.includes("mega.io")) return "MEGA";
    if (host.includes("mediafire.com")) return "MediaFire";
    if (host.includes("bandcamp.com")) return "Bandcamp";
    if (host.includes("gumroad.com")) return "Gumroad";
    if (host.includes("splice.com")) return "Splice";
    if (host.includes("spotify.com")) return "Spotify";
    if (host.includes("wetransfer.com")) return "WeTransfer";
    if (host.includes("itch.io")) return "itch.io";
    return host;
  } catch {
    return "Link";
  }
}

function sanitizeText(val, maxLen = 5000) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function sanitizeHandle(raw, fallback = "producer") {
  const cleaned = sanitizeText(raw, 32).replace(/[^a-zA-Z0-9._-]/g, "");
  return cleaned || fallback;
}

function sanitizeTag(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^a-z0-9-_]/g, "")
    .slice(0, 24);
}

function extractMentions(text) {
  if (typeof text !== "string") return [];
  const found = new Set();
  const re = /(?:^|[\s(>])@([a-zA-Z0-9._-]{2,32})/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    found.add(m[1].toLowerCase());
  }
  return [...found];
}

function isSafeUploadedFile(filename) {
  if (typeof filename !== "string" || !filename) return false;
  const base = path.basename(filename);
  if (base !== filename || base.includes("..")) return false;
  const ext = path.extname(base).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext) && !AUDIO_EXTENSIONS.has(ext)) return false;
  return fs.existsSync(path.join(UPLOADS_DIR, base));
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
  const riff = buf.subarray(0, 4).toString("ascii");
  const webp = buf.subarray(8, 12).toString("ascii");
  return riff === "RIFF" && webp === "WEBP";
}

function matchesMp3Magic(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true;
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    const versionBits = (buf[1] >> 3) & 0x03;
    const layerBits = (buf[1] >> 1) & 0x03;
    if (versionBits !== 0x01 && layerBits !== 0x00) return true;
  }
  const scanLimit = Math.min(buf.length - 4, 2048);
  for (let i = 0; i < scanLimit; i++) {
    if (buf[i] === 0x49 && buf[i + 1] === 0x44 && buf[i + 2] === 0x33) return true;
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
      const versionBits = (buf[i + 1] >> 3) & 0x03;
      const layerBits = (buf[i + 1] >> 1) & 0x03;
      if (versionBits !== 0x01 && layerBits !== 0x00) return true;
    }
  }
  return false;
}

function generateWaveformPeaks(seedStr, bars = 56) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const peaks = [];
  for (let i = 0; i < bars; i++) {
    h = Math.imul(h ^ (i * 37), 1664525) + 1013904223;
    const r = ((h >>> 0) % 1000) / 1000;
    const t = i / (bars - 1);
    const env = 0.45 + 0.55 * Math.sin(t * Math.PI);
    const v = Math.max(0.16, Math.min(1, env * (0.35 + 0.65 * r)));
    peaks.push(Number(v.toFixed(3)));
  }
  return peaks;
}

function getLastActivity(post) {
  const comments = Array.isArray(post.comments) ? post.comments : [];
  if (comments.length > 0) {
    const last = comments[comments.length - 1];
    return {
      at: last.createdAt || post.createdAt,
      by: last.author || post.author,
      isReply: true,
    };
  }
  return {
    at: post.createdAt,
    by: post.author,
    isReply: false,
  };
}

function normalizePost(post) {
  const p = { ...post };
  if (typeof p.isSticky !== "boolean") p.isSticky = p.id === "p_thread_06";
  if (typeof p.isLocked !== "boolean") p.isLocked = false;
  if (!Array.isArray(p.upvotedBy)) p.upvotedBy = [];
  if (!Array.isArray(p.bookmarkedBy)) p.bookmarkedBy = [];
  if (!Array.isArray(p.comments)) p.comments = [];
  p.comments = p.comments.map((c) => ({
    ...c,
    likedBy: Array.isArray(c.likedBy) ? c.likedBy : [],
  }));
  if (!p.lastPostedAt) {
    const last = getLastActivity(p);
    p.lastPostedAt = last.at;
    p.lastPostedBy = last.by;
  }
  return p;
}

function getSeedData() {
  const now = Date.now();
  const hr = 3600 * 1000;
  return {
    notifications: [
      {
        id: "n_seed_1",
        recipient: "you",
        type: "sticky",
        actor: "ephoria",
        postId: "p_thread_06",
        postTitle: "Open Feedback Thread — December Sketches",
        excerpt: "Welcome to ephoria. Drop works-in-progress or sample packs anytime.",
        createdAt: new Date(now - 2 * hr).toISOString(),
        read: false,
      },
    ],
    posts: [
      {
        id: "p_drums_01",
        category: "sample-pack",
        title: "Dust & Tape Drums Vol. 1",
        description:
          "Recorded 38 one-shots and 16 dusty breaks straight through an old cassette four-track and a spring-less room mic. Focused on soft transients, dry snares, and warm low-end kicks that sit right behind electric pianos without heavy bus compression.\n\nDirect `.mp3` preview is attached below — grab the full 24-bit WAV folder via Google Drive or Dropbox.",
        author: "kaito",
        createdAt: new Date(now - 3.2 * hr).toISOString(),
        lastPostedAt: new Date(now - 1.1 * hr).toISOString(),
        lastPostedBy: "kaito",
        isSticky: false,
        isLocked: false,
        meta: {
          bpm: "92",
          genre: "Lo-Fi / Boom Bap",
          format: "WAV · 24-bit · 248 MB",
          license: "Free",
        },
        tags: ["drums", "lofi", "analog", "free"],
        cover: {
          filename: "seed-cover-drums.png",
          originalName: "dust-tape-drums-cover.png",
          url: "/uploads/seed-cover-drums.png?v=2",
          size: 208163,
        },
        audio: {
          filename: "seed-analog-drums.mp3",
          originalName: "dust-tape-drums-preview.mp3",
          url: "/uploads/seed-analog-drums.mp3",
          size: 167601,
          duration: 10.4,
          peaks: generateWaveformPeaks("dust-tape-drums-vol1"),
        },
        links: [
          { label: "Full Pack (WAV · 248 MB)", url: "https://drive.google.com/", platform: "Google Drive" },
          { label: "Mirror Download", url: "https://www.dropbox.com/", platform: "Dropbox" },
        ],
        upvotes: 42,
        upvotedBy: ["nina.wav", "milo.dsp", "sora"],
        bookmarkedBy: [],
        comments: [
          {
            id: "c_101",
            author: "nina.wav",
            body: "The rim click pocket around 0:04 feels so natural. Dropping this straight into my sampler tonight.",
            timestamp: 4,
            parentId: null,
            likedBy: ["kaito", "sora"],
            createdAt: new Date(now - 2.4 * hr).toISOString(),
          },
          {
            id: "c_102",
            author: "sora",
            body: "Thank you for keeping the snares dry and unprocessed! Way easier to layer with foley textures.",
            timestamp: null,
            parentId: null,
            likedBy: ["kaito"],
            createdAt: new Date(now - 1.5 * hr).toISOString(),
          },
          {
            id: "c_103",
            author: "kaito",
            body: "@sora Appreciate it! Vol. 2 will be all brushed rides and perc loops.",
            timestamp: null,
            parentId: "c_102",
            likedBy: ["sora"],
            createdAt: new Date(now - 1.1 * hr).toISOString(),
          },
        ],
      },
      {
        id: "p_demo_02",
        category: "music-demo",
        title: "Late Transit (Rough Mix)",
        description:
          "Sketched this chord progression on a rainy commute back home. Four-bar Fm9 loop with gentle tremolo and a muffled kick.\n\nLooking for honest mix notes on the low-mid balance before I arrange a B-section or add guitar swells.",
        author: "nina.wav",
        createdAt: new Date(now - 9 * hr).toISOString(),
        lastPostedAt: new Date(now - 5 * hr).toISOString(),
        lastPostedBy: "milo.dsp",
        isSticky: false,
        isLocked: false,
        meta: {
          bpm: "84",
          key: "F min",
          genre: "Chillhop / Downtempo",
          stage: "Feedback",
        },
        tags: ["demo", "wip", "rhodes", "feedback"],
        cover: {
          filename: "seed-cover-demo.png",
          originalName: "late-transit-cover.png",
          url: "/uploads/seed-cover-demo.png?v=2",
          size: 353556,
        },
        audio: {
          filename: "seed-rainy-demo.mp3",
          originalName: "late-transit-rough.mp3",
          url: "/uploads/seed-rainy-demo.mp3",
          size: 183484,
          duration: 11.4,
          peaks: generateWaveformPeaks("late-transit-rough-mix"),
        },
        links: [
          { label: "Full Private Stream", url: "https://soundcloud.com/", platform: "SoundCloud" },
        ],
        upvotes: 29,
        upvotedBy: ["kaito", "ravi"],
        bookmarkedBy: [],
        comments: [
          {
            id: "c_201",
            author: "ravi",
            body: "That chord voicing change around 0:03 hits really nice. Maybe carve 1.5 dB around 280 Hz on the keys so the kick breathes more.",
            timestamp: 3,
            parentId: null,
            likedBy: ["nina.wav"],
            createdAt: new Date(now - 6.5 * hr).toISOString(),
          },
          {
            id: "c_202",
            author: "milo.dsp",
            body: "Love the restraint here. At 0:08 a subtle tape hiss fade or quiet field recording would tie the turnaround together.",
            timestamp: 8,
            parentId: null,
            likedBy: ["nina.wav", "ravi"],
            createdAt: new Date(now - 5 * hr).toISOString(),
          },
        ],
      },
      {
        id: "p_soft_03",
        category: "software",
        title: "Kala Tilt EQ v1.4",
        description:
          "Open-source zero-latency tilt & shelving EQ written in C++/JUCE. Designed for fast tonal balancing on drum buses and Rhodes stems without staring at a cluttered analyzer.\n\n**New in v1.4:**\n- Subtle mid/side tilt toggle\n- Smooth 12 dB/oct high-pass option\n- Apple Silicon native universal binary & Windows VST3",
        author: "milo.dsp",
        createdAt: new Date(now - 19 * hr).toISOString(),
        lastPostedAt: new Date(now - 12 * hr).toISOString(),
        lastPostedBy: "milo.dsp",
        isSticky: false,
        isLocked: false,
        meta: {
          type: "Plugin / VST",
          version: "v1.4.0",
          platform: "macOS · Win (VST3, AU)",
          license: "Open Source",
        },
        tags: ["vst", "eq", "opensource", "free"],
        cover: {
          filename: "seed-cover-software.png",
          originalName: "kala-tilt-eq.png",
          url: "/uploads/seed-cover-software.png?v=2",
          size: 180418,
        },
        audio: null,
        links: [
          { label: "Source & Releases (v1.4)", url: "https://github.com/", platform: "GitHub" },
          { label: "Installer Mirror", url: "https://drive.google.com/", platform: "Google Drive" },
        ],
        upvotes: 64,
        upvotedBy: ["kaito", "nina.wav", "sora", "ravi"],
        bookmarkedBy: [],
        comments: [
          {
            id: "c_301",
            author: "kaito",
            body: "CPU usage is basically invisible on Ableton 12. Tested on 14 tracks with zero hiccups.",
            timestamp: null,
            parentId: null,
            likedBy: ["milo.dsp"],
            createdAt: new Date(now - 14 * hr).toISOString(),
          },
          {
            id: "c_302",
            author: "milo.dsp",
            body: "@kaito Glad it runs smooth! Let me know if anyone wants a CLAP build next release.",
            timestamp: null,
            parentId: "c_301",
            likedBy: [],
            createdAt: new Date(now - 12 * hr).toISOString(),
          },
        ],
      },
      {
        id: "p_keys_04",
        category: "sample-pack",
        title: "Glass Rhodes Loops",
        description:
          "42 clean arpeggiated electric piano phrases and sustained ambient beds captured dry + light dotted-eighth ping delay. Key- and tempo-labeled so you can drag them right into any chill, UKG, or ambient sketch.",
        author: "sora",
        createdAt: new Date(now - 31 * hr).toISOString(),
        lastPostedAt: new Date(now - 22 * hr).toISOString(),
        lastPostedBy: "nina.wav",
        isSticky: false,
        isLocked: false,
        meta: {
          bpm: "76",
          genre: "Ambient / Electronic",
          format: "WAV · 42 stems · 410 MB",
          license: "Royalty-Free",
        },
        tags: ["keys", "rhodes", "ambient", "free"],
        cover: {
          filename: "seed-cover-keys.png",
          originalName: "glass-rhodes-cover.png",
          url: "/uploads/seed-cover-keys.png?v=2",
          size: 196647,
        },
        audio: {
          filename: "seed-tape-keys.mp3",
          originalName: "glass-rhodes-preview.mp3",
          url: "/uploads/seed-tape-keys.mp3",
          size: 226533,
          duration: 14.1,
          peaks: generateWaveformPeaks("glass-rhodes-loops"),
        },
        links: [
          { label: "Download Zip (410 MB)", url: "https://mega.nz/", platform: "MEGA" },
          { label: "Google Drive Mirror", url: "https://drive.google.com/", platform: "Google Drive" },
        ],
        upvotes: 38,
        upvotedBy: ["nina.wav", "ravi"],
        bookmarkedBy: [],
        comments: [
          {
            id: "c_401",
            author: "nina.wav",
            body: "That delicate bell transient on top is pure gold. Appreciate the dry stems too!",
            timestamp: 2,
            parentId: null,
            likedBy: ["sora"],
            createdAt: new Date(now - 22 * hr).toISOString(),
          },
        ],
      },
      {
        id: "p_sub_05",
        category: "software",
        title: "Subline — 64 Minimal Bass Patches",
        description:
          "Clean mono bass, rubbery plucks, and sub-first stabs designed for minimal house, garage, and breaks. All 4 macros are mapped identically across every patch (**Cutoff**, **Drive**, **Decay**, **Width**).",
        author: "ravi",
        createdAt: new Date(now - 46 * hr).toISOString(),
        lastPostedAt: new Date(now - 35 * hr).toISOString(),
        lastPostedBy: "kaito",
        isSticky: false,
        isLocked: false,
        meta: {
          type: "Preset Bank",
          version: "v2.1",
          platform: "Serum & Vital",
          license: "Free",
        },
        tags: ["presets", "vital", "bass", "free"],
        cover: {
          filename: "seed-cover-sub.png",
          originalName: "subline-bank-cover.png",
          url: "/uploads/seed-cover-sub.png?v=2",
          size: 211735,
        },
        audio: {
          filename: "seed-sub-pulse.mp3",
          originalName: "subline-demo-loop.mp3",
          url: "/uploads/seed-sub-pulse.mp3",
          size: 124551,
          duration: 7.7,
          peaks: generateWaveformPeaks("subline-preset-bank"),
        },
        links: [
          { label: "Vital Bank (.vitalbank)", url: "https://www.dropbox.com/", platform: "Dropbox" },
          { label: "Gumroad (Pay What You Want)", url: "https://gumroad.com/", platform: "Gumroad" },
        ],
        upvotes: 23,
        upvotedBy: ["milo.dsp"],
        bookmarkedBy: [],
        comments: [
          {
            id: "c_501",
            author: "kaito",
            body: "Consistent macro mapping across all 64 patches is seriously underrated. Huge time saver.",
            timestamp: null,
            parentId: null,
            likedBy: ["ravi"],
            createdAt: new Date(now - 35 * hr).toISOString(),
          },
        ],
      },
      {
        id: "p_thread_06",
        category: "music-demo",
        title: "Open Feedback Thread — December Sketches",
        description:
          "Drop works-in-progress, half-finished beats, or SoundCloud/YouTube private links in the replies below. Try to leave one specific note for someone else's track (mix, arrangement, or vibe) when you share yours.\n\n> Reminder: direct uploads on ephoria accept `.mp3` previews and cover images only — use external links for full WAVs, stems, or sample packs.",
        author: "ephoria",
        createdAt: new Date(now - 68 * hr).toISOString(),
        lastPostedAt: new Date(now - 48 * hr).toISOString(),
        lastPostedBy: "sora",
        isSticky: true,
        isLocked: false,
        meta: {
          bpm: "Any",
          stage: "Feedback",
          genre: "All Genres",
        },
        tags: ["community", "feedback", "wip"],
        cover: null,
        audio: null,
        links: [
          { label: "Community Playlist", url: "https://soundcloud.com/", platform: "SoundCloud" },
          { label: "Reference Mix Notes", url: "https://www.youtube.com/", platform: "YouTube" },
        ],
        upvotes: 18,
        upvotedBy: ["kaito", "nina.wav"],
        bookmarkedBy: [],
        comments: [
          {
            id: "c_601",
            author: "sora",
            body: "Love how calm and focused this forum feels already. Will drop a 2-minute ambient sketch this weekend.",
            timestamp: null,
            parentId: null,
            likedBy: ["ephoria", "kaito"],
            createdAt: new Date(now - 48 * hr).toISOString(),
          },
        ],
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
    const raw = fs.readFileSync(DB_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.posts)) {
      throw new Error("Invalid DB shape");
    }
    parsed.posts = parsed.posts.map(normalizePost);
    if (!Array.isArray(parsed.notifications)) parsed.notifications = [];
    return parsed;
  } catch (err) {
    console.error("Failed reading db.json, re-seeding:", err.message);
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

function pushNotification(db, { recipient, type, actor, postId, postTitle, excerpt }) {
  const rec = String(recipient || "").trim().toLowerCase();
  const act = String(actor || "").trim().toLowerCase();
  if (!rec || rec === act) return;
  if (!Array.isArray(db.notifications)) db.notifications = [];
  db.notifications.unshift({
    id: `n_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    recipient: rec,
    type, // "reply" | "mention" | "like" | "sticky"
    actor,
    postId,
    postTitle: sanitizeText(postTitle, 100),
    excerpt: sanitizeText(excerpt, 120),
    createdAt: new Date().toISOString(),
    read: false,
  });
  // Cap history cleanly
  if (db.notifications.length > 100) {
    db.notifications = db.notifications.slice(0, 100);
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: 2,
  },
});

app.post("/api/upload", (req, res) => {
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "audio", maxCount: 1 },
  ])(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          error: "File is too large. Max 5 MB for images and 25 MB for .mp3 audio.",
        });
      }
      return res.status(400).json({ error: err.message || "Upload failed." });
    }

    const result = { image: null, audio: null };

    const imgFile = req.files?.image?.[0];
    if (imgFile) {
      const ext = path.extname(imgFile.originalname || "").toLowerCase();
      const mime = (imgFile.mimetype || "").toLowerCase();
      if (!IMAGE_EXTENSIONS.has(ext) || !IMAGE_MIMES.has(mime)) {
        return res.status(400).json({
          error: `Unsupported image format (${ext || mime || "unknown"}). Direct image uploads accept .jpg, .jpeg, .png, .webp, or .gif only.`,
        });
      }
      if (imgFile.size > MAX_IMAGE_BYTES) {
        return res.status(400).json({ error: "Image exceeds 5 MB limit." });
      }
      if (!matchesImageMagic(imgFile.buffer)) {
        return res.status(400).json({ error: "Uploaded file content does not match a valid image format." });
      }
      const safeExt = ext === ".jpeg" ? ".jpg" : ext;
      const filename = `img-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${safeExt}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), imgFile.buffer);
      result.image = {
        filename,
        originalName: path.basename(imgFile.originalname).slice(0, 120),
        url: `/uploads/${filename}`,
        size: imgFile.size,
      };
    }

    const audFile = req.files?.audio?.[0];
    if (audFile) {
      const ext = path.extname(audFile.originalname || "").toLowerCase();
      const mime = (audFile.mimetype || "").toLowerCase();
      if (!AUDIO_EXTENSIONS.has(ext)) {
        if (result.image) {
          try { fs.unlinkSync(path.join(UPLOADS_DIR, result.image.filename)); } catch {}
        }
        return res.status(400).json({
          error: `Direct audio uploads only accept .mp3 files (got ${ext || "unknown"}). Share WAV, FLAC, ZIP, or software files using external links instead.`,
        });
      }
      if (mime && !AUDIO_MIMES.has(mime) && mime !== "application/octet-stream") {
        if (result.image) {
          try { fs.unlinkSync(path.join(UPLOADS_DIR, result.image.filename)); } catch {}
        }
        return res.status(400).json({
          error: `Unsupported audio MIME type (${mime}). Only .mp3 files are allowed for direct upload.`,
        });
      }
      if (!matchesMp3Magic(audFile.buffer)) {
        if (result.image) {
          try { fs.unlinkSync(path.join(UPLOADS_DIR, result.image.filename)); } catch {}
        }
        return res.status(400).json({
          error: "File does not appear to be a valid .mp3 audio file.",
        });
      }
      const filename = `aud-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.mp3`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), audFile.buffer);
      result.audio = {
        filename,
        originalName: path.basename(audFile.originalname).slice(0, 120),
        url: `/uploads/${filename}`,
        size: audFile.size,
        duration: null,
        peaks: generateWaveformPeaks(filename),
      };
    }

    if (!result.image && !result.audio) {
      return res.status(400).json({ error: "No file provided." });
    }
    return res.status(201).json(result);
  });
});

app.get("/api/download/:filename", (req, res) => {
  const safe = path.basename(req.params.filename || "");
  if (!isSafeUploadedFile(safe)) return res.status(404).json({ error: "File not found." });
  res.download(path.join(UPLOADS_DIR, safe), safe);
});

app.use(
  "/uploads",
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=86400");
    },
  })
);

function postSummary(post, user) {
  const u = (user || "").trim().toLowerCase();
  const last = getLastActivity(post);
  const upvotedBy = Array.isArray(post.upvotedBy) ? post.upvotedBy : [];
  const bookmarkedBy = Array.isArray(post.bookmarkedBy) ? post.bookmarkedBy : [];
  const comments = Array.isArray(post.comments) ? post.comments : [];
  const participants = [...new Set([post.author, ...comments.map((c) => c.author)])];
  return {
    ...post,
    isSticky: Boolean(post.isSticky),
    isLocked: Boolean(post.isLocked),
    lastPostedAt: last.at,
    lastPostedBy: last.by,
    lastIsReply: last.isReply,
    commentCount: comments.length,
    participantCount: participants.length,
    hasUpvoted: u ? upvotedBy.includes(u) : false,
    hasBookmarked: u ? bookmarkedBy.includes(u) : false,
    comments: comments.map((c) => ({
      ...c,
      likeCount: Array.isArray(c.likedBy) ? c.likedBy.length : 0,
      hasLiked: u ? (Array.isArray(c.likedBy) && c.likedBy.includes(u)) : false,
    })),
  };
}

// Forum tags overview (for Flarum's Tags page)
app.get("/api/tags", (req, res) => {
  const db = readDb();
  const primary = PRIMARY_TAGS.map((pt) => {
    const matches = db.posts.filter((p) => p.category === pt.slug);
    matches.sort((a, b) => new Date(getLastActivity(b).at) - new Date(getLastActivity(a).at));
    const latest = matches[0] ? postSummary(matches[0], req.query.user) : null;
    return {
      ...pt,
      count: matches.length,
      latest: latest
        ? {
            id: latest.id,
            title: latest.title,
            lastPostedAt: latest.lastPostedAt,
            lastPostedBy: latest.lastPostedBy,
          }
        : null,
    };
  });
  const secondaryMap = new Map();
  for (const p of db.posts) {
    for (const t of p.tags || []) {
      secondaryMap.set(t, (secondaryMap.get(t) || 0) + 1);
    }
  }
  const secondary = [...secondaryMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));

  res.json({ primary, secondary });
});

app.get("/api/notifications", (req, res) => {
  const db = readDb();
  const user = String(req.query.user || "").trim().toLowerCase();
  const list = (db.notifications || []).filter((n) => !user || n.recipient === user || n.recipient === "all");
  const unreadCount = list.filter((n) => !n.read).length;
  res.json({ notifications: list.slice(0, 30), unreadCount });
});

app.post("/api/notifications/read", (req, res) => {
  const db = readDb();
  const user = String(req.body?.user || "").trim().toLowerCase();
  const id = req.body?.id || null;
  for (const n of db.notifications || []) {
    if (id) {
      if (n.id === id) n.read = true;
    } else if (!user || n.recipient === user || n.recipient === "all") {
      n.read = true;
    }
  }
  writeDb(db);
  res.json({ ok: true });
});

app.get("/api/posts", (req, res) => {
  const db = readDb();
  const { category = "all", tag = "", q = "", sort = "latest", bookmarked = "", author = "", user = "" } = req.query;
  const userNorm = String(user || "").trim().toLowerCase();

  const counts = { all: db.posts.length, "sample-pack": 0, "music-demo": 0, software: 0, saved: 0 };
  const tagCounts = new Map();
  for (const p of db.posts) {
    if (counts[p.category] !== undefined) counts[p.category] += 1;
    if (userNorm && Array.isArray(p.bookmarkedBy) && p.bookmarkedBy.includes(userNorm)) {
      counts.saved += 1;
    }
    for (const t of p.tags || []) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
  }
  const popularTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([name, count]) => ({ name, count }));

  let items = db.posts.slice();

  if (category && category !== "all" && VALID_CATEGORIES.has(category)) {
    items = items.filter((p) => p.category === category);
  }
  if (tag) {
    const tNorm = sanitizeTag(String(tag));
    items = items.filter((p) => (p.tags || []).includes(tNorm));
  }
  if (bookmarked === "true" && userNorm) {
    items = items.filter((p) => Array.isArray(p.bookmarkedBy) && p.bookmarkedBy.includes(userNorm));
  }
  if (author) {
    const aNorm = String(author).trim().toLowerCase();
    items = items.filter((p) => (p.author || "").toLowerCase() === aNorm);
  }
  if (q && String(q).trim()) {
    const terms = String(q).trim().toLowerCase().split(/\s+/);
    items = items.filter((p) => {
      const hay = [
        p.title,
        p.description,
        p.author,
        p.category,
        ...(p.tags || []),
        ...Object.values(p.meta || {}),
        ...(p.comments || []).map((c) => `${c.author} ${c.body}`),
        ...(p.links || []).map((l) => `${l.label} ${l.platform} ${l.url}`),
      ]
        .join(" ")
        .toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }

  // Flarum sort semantics + Sticky discussions always float to top
  const stickyFirst = (cmp) => (a, b) => {
    const sDiff = Number(Boolean(b.isSticky)) - Number(Boolean(a.isSticky));
    if (sDiff !== 0) return sDiff;
    return cmp(a, b);
  };

  if (sort === "top" || sort === "popular") {
    items.sort(stickyFirst((a, b) => (b.upvotes || 0) - (a.upvotes || 0) || new Date(getLastActivity(b).at) - new Date(getLastActivity(a).at)));
  } else if (sort === "newest") {
    items.sort(stickyFirst((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
  } else if (sort === "oldest") {
    items.sort(stickyFirst((a, b) => new Date(a.createdAt) - new Date(b.createdAt)));
  } else {
    // "latest" — Flarum default: most recent post/reply activity first
    items.sort(stickyFirst((a, b) => new Date(getLastActivity(b).at) - new Date(getLastActivity(a).at)));
  }

  res.json({
    posts: items.map((p) => postSummary(p, userNorm)),
    counts,
    tags: popularTags,
    primaryTags: PRIMARY_TAGS,
  });
});

app.get("/api/posts/:id", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Discussion not found." });
  res.json({ post: postSummary(post, req.query.user) });
});

app.post("/api/posts", (req, res) => {
  const body = req.body || {};
  const category = VALID_CATEGORIES.has(body.category) ? body.category : "";
  const title = sanitizeText(body.title, 140);
  const description = sanitizeText(body.description, 5000);
  const author = sanitizeHandle(body.author, "producer");

  if (!category) return res.status(400).json({ error: "Choose a primary tag." });
  if (title.length < 3) return res.status(400).json({ error: "Title must be at least 3 characters." });
  if (description.length < 4) return res.status(400).json({ error: "Write a short message." });

  const rawLinks = Array.isArray(body.links) ? body.links : [];
  const links = [];
  for (const item of rawLinks.slice(0, 8)) {
    const url = sanitizeText(item?.url, 1000);
    if (!url) continue;
    if (!isValidUrl(url)) return res.status(400).json({ error: `Invalid link URL: ${url}. Use http:// or https://.` });
    const platform = detectPlatform(url);
    links.push({ label: sanitizeText(item?.label, 80) || platform, url, platform });
  }

  let cover = null;
  if (body.cover?.filename) {
    const fn = path.basename(body.cover.filename);
    if (isSafeUploadedFile(fn) && IMAGE_EXTENSIONS.has(path.extname(fn).toLowerCase())) {
      cover = {
        filename: fn,
        originalName: sanitizeText(body.cover.originalName || fn, 120),
        url: `/uploads/${fn}`,
        size: Number(body.cover.size) || 0,
      };
    }
  }

  let audio = null;
  if (body.audio?.filename) {
    const fn = path.basename(body.audio.filename);
    if (isSafeUploadedFile(fn) && path.extname(fn).toLowerCase() === ".mp3") {
      audio = {
        filename: fn,
        originalName: sanitizeText(body.audio.originalName || fn, 120),
        url: `/uploads/${fn}`,
        size: Number(body.audio.size) || 0,
        duration: Number(body.audio.duration) > 0 ? Number(body.audio.duration) : null,
        peaks: Array.isArray(body.audio.peaks) && body.audio.peaks.length >= 16
          ? body.audio.peaks.slice(0, 96).map((v) => Math.max(0.1, Math.min(1, Number(v) || 0.3)))
          : generateWaveformPeaks(fn),
      };
    }
  }

  const rawMeta = body.meta && typeof body.meta === "object" ? body.meta : {};
  const meta = {};
  for (const key of ["bpm", "key", "genre", "format", "license", "stage", "type", "version", "platform"]) {
    const v = sanitizeText(String(rawMeta[key] || ""), 60);
    if (v) meta[key] = v;
  }

  const tags = Array.isArray(body.tags)
    ? [...new Set(body.tags.map(sanitizeTag).filter(Boolean))].slice(0, 6)
    : [];

  const nowIso = new Date().toISOString();
  const post = {
    id: `p_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
    category,
    title,
    description,
    author,
    createdAt: nowIso,
    lastPostedAt: nowIso,
    lastPostedBy: author,
    isSticky: false,
    isLocked: false,
    meta,
    tags,
    cover,
    audio,
    links,
    upvotes: 1,
    upvotedBy: [author.toLowerCase()],
    bookmarkedBy: [],
    comments: [],
  };

  const db = readDb();
  db.posts.unshift(post);
  for (const mentioned of extractMentions(description)) {
    pushNotification(db, {
      recipient: mentioned,
      type: "mention",
      actor: author,
      postId: post.id,
      postTitle: post.title,
      excerpt: description.slice(0, 90),
    });
  }
  writeDb(db);
  res.status(201).json({ post: postSummary(post, author) });
});

app.patch("/api/posts/:id", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Discussion not found." });

  const body = req.body || {};
  const user = sanitizeText(body.user || "", 32).toLowerCase();
  if (!user || post.author.toLowerCase() !== user) {
    return res.status(403).json({ error: "You can only edit your own discussions." });
  }

  if (typeof body.title === "string") {
    const t = sanitizeText(body.title, 140);
    if (t.length < 3) return res.status(400).json({ error: "Title must be at least 3 characters." });
    post.title = t;
  }
  if (typeof body.description === "string") {
    const d = sanitizeText(body.description, 5000);
    if (d.length < 4) return res.status(400).json({ error: "Description is too short." });
    post.description = d;
  }
  if (body.category && VALID_CATEGORIES.has(body.category)) post.category = body.category;
  if (Array.isArray(body.tags)) {
    post.tags = [...new Set(body.tags.map(sanitizeTag).filter(Boolean))].slice(0, 6);
  }
  if (body.meta && typeof body.meta === "object") {
    const nextMeta = {};
    for (const key of ["bpm", "key", "genre", "format", "license", "stage", "type", "version", "platform"]) {
      const v = sanitizeText(String(body.meta[key] || ""), 60);
      if (v) nextMeta[key] = v;
    }
    post.meta = nextMeta;
  }
  if (Array.isArray(body.links)) {
    const links = [];
    for (const item of body.links.slice(0, 8)) {
      const url = sanitizeText(item?.url, 1000);
      if (!url) continue;
      if (!isValidUrl(url)) return res.status(400).json({ error: `Invalid URL: ${url}` });
      const platform = detectPlatform(url);
      links.push({ label: sanitizeText(item?.label, 80) || platform, url, platform });
    }
    post.links = links;
  }
  if ("cover" in body) {
    if (body.cover === null) post.cover = null;
    else if (body.cover?.filename) {
      const fn = path.basename(body.cover.filename);
      if (isSafeUploadedFile(fn) && IMAGE_EXTENSIONS.has(path.extname(fn).toLowerCase())) {
        post.cover = {
          filename: fn,
          originalName: sanitizeText(body.cover.originalName || fn, 120),
          url: `/uploads/${fn}`,
          size: Number(body.cover.size) || 0,
        };
      }
    }
  }
  if ("audio" in body) {
    if (body.audio === null) post.audio = null;
    else if (body.audio?.filename) {
      const fn = path.basename(body.audio.filename);
      if (isSafeUploadedFile(fn) && path.extname(fn).toLowerCase() === ".mp3") {
        post.audio = {
          filename: fn,
          originalName: sanitizeText(body.audio.originalName || fn, 120),
          url: `/uploads/${fn}`,
          size: Number(body.audio.size) || 0,
          duration: Number(body.audio.duration) > 0 ? Number(body.audio.duration) : null,
          peaks: Array.isArray(body.audio.peaks) && body.audio.peaks.length >= 16
            ? body.audio.peaks.slice(0, 96).map((v) => Math.max(0.1, Math.min(1, Number(v) || 0.3)))
            : generateWaveformPeaks(fn),
        };
      }
    }
  }

  post.updatedAt = new Date().toISOString();
  writeDb(db);
  res.json({ post: postSummary(post, user) });
});

// Flarum Sticky (Pin) toggle — open in local prototype so user can test moderation controls
app.post("/api/posts/:id/sticky", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Discussion not found." });
  post.isSticky = !Boolean(post.isSticky);
  writeDb(db);
  res.json({ isSticky: post.isSticky });
});

// Flarum Lock toggle — prevents new replies while locked
app.post("/api/posts/:id/lock", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Discussion not found." });
  post.isLocked = !Boolean(post.isLocked);
  writeDb(db);
  res.json({ isLocked: post.isLocked });
});

app.delete("/api/posts/:id", (req, res) => {
  const db = readDb();
  const idx = db.posts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Discussion not found." });

  const user = sanitizeText(req.query.user || req.body?.user || "", 32).toLowerCase();
  if (!user || db.posts[idx].author.toLowerCase() !== user) {
    return res.status(403).json({ error: "You can only delete your own discussions." });
  }

  const [removed] = db.posts.splice(idx, 1);
  for (const media of [removed.cover, removed.audio]) {
    if (media?.filename && !media.filename.startsWith("seed-")) {
      const stillUsed = db.posts.some(
        (p) => p.cover?.filename === media.filename || p.audio?.filename === media.filename
      );
      if (!stillUsed) {
        try { fs.unlinkSync(path.join(UPLOADS_DIR, path.basename(media.filename))); } catch {}
      }
    }
  }
  writeDb(db);
  res.json({ ok: true });
});

app.post("/api/posts/:id/upvote", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Discussion not found." });

  const actor = sanitizeHandle(req.body?.user, "producer");
  const user = actor.toLowerCase();
  if (!Array.isArray(post.upvotedBy)) post.upvotedBy = [];

  let hasUpvoted = false;
  const idx = post.upvotedBy.indexOf(user);
  if (idx >= 0) {
    post.upvotedBy.splice(idx, 1);
    post.upvotes = Math.max(0, (post.upvotes || 1) - 1);
  } else {
    post.upvotedBy.push(user);
    post.upvotes = (post.upvotes || 0) + 1;
    hasUpvoted = true;
    pushNotification(db, {
      recipient: post.author,
      type: "like",
      actor,
      postId: post.id,
      postTitle: post.title,
      excerpt: `${actor} liked your discussion`,
    });
  }
  writeDb(db);
  res.json({ upvotes: post.upvotes, hasUpvoted });
});

// Follow / bookmark subscription (Flarum Subscriptions)
app.post("/api/posts/:id/bookmark", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Discussion not found." });

  const user = sanitizeHandle(req.body?.user, "producer").toLowerCase();
  if (!Array.isArray(post.bookmarkedBy)) post.bookmarkedBy = [];

  let hasBookmarked = false;
  const idx = post.bookmarkedBy.indexOf(user);
  if (idx >= 0) post.bookmarkedBy.splice(idx, 1);
  else {
    post.bookmarkedBy.push(user);
    hasBookmarked = true;
  }
  writeDb(db);
  res.json({ hasBookmarked });
});

app.post("/api/posts/:id/comments", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Discussion not found." });
  if (post.isLocked) {
    return res.status(403).json({ error: "This discussion is locked and cannot receive new replies." });
  }

  const body = req.body || {};
  const text = sanitizeText(body.body, 2000);
  const author = sanitizeHandle(body.author, "producer");
  if (!text) return res.status(400).json({ error: "Reply cannot be empty." });

  let timestamp = null;
  if (body.timestamp !== null && body.timestamp !== undefined && body.timestamp !== "") {
    const n = Number(body.timestamp);
    if (Number.isFinite(n) && n >= 0 && n <= 7200) timestamp = Math.floor(n);
  }

  let parentId = null;
  if (body.parentId && Array.isArray(post.comments)) {
    const parent = post.comments.find((c) => c.id === body.parentId);
    if (parent) parentId = parent.id;
  }

  const nowIso = new Date().toISOString();
  const comment = {
    id: `c_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}`,
    author,
    body: text,
    timestamp,
    parentId,
    likedBy: [],
    createdAt: nowIso,
  };

  if (!Array.isArray(post.comments)) post.comments = [];
  post.comments.push(comment);
  post.lastPostedAt = nowIso;
  post.lastPostedBy = author;

  // Flarum notifications: notify OP, followers, and @mentioned users
  const notified = new Set([author.toLowerCase()]);
  for (const m of extractMentions(text)) {
    if (!notified.has(m)) {
      pushNotification(db, {
        recipient: m,
        type: "mention",
        actor: author,
        postId: post.id,
        postTitle: post.title,
        excerpt: text.slice(0, 90),
      });
      notified.add(m);
    }
  }
  const opKey = post.author.toLowerCase();
  if (!notified.has(opKey)) {
    pushNotification(db, {
      recipient: opKey,
      type: "reply",
      actor: author,
      postId: post.id,
      postTitle: post.title,
      excerpt: text.slice(0, 90),
    });
    notified.add(opKey);
  }
  for (const follower of post.bookmarkedBy || []) {
    if (!notified.has(follower)) {
      pushNotification(db, {
        recipient: follower,
        type: "reply",
        actor: author,
        postId: post.id,
        postTitle: post.title,
        excerpt: text.slice(0, 90),
      });
      notified.add(follower);
    }
  }

  writeDb(db);
  res.status(201).json({
    comment: { ...comment, likeCount: 0, hasLiked: false },
    commentCount: post.comments.length,
  });
});

// Like an individual reply (Flarum Likes on every post in stream)
app.post("/api/posts/:id/comments/:commentId/like", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post || !Array.isArray(post.comments)) return res.status(404).json({ error: "Discussion not found." });
  const comment = post.comments.find((c) => c.id === req.params.commentId);
  if (!comment) return res.status(404).json({ error: "Reply not found." });

  const actor = sanitizeHandle(req.body?.user, "producer");
  const user = actor.toLowerCase();
  if (!Array.isArray(comment.likedBy)) comment.likedBy = [];

  let hasLiked = false;
  const idx = comment.likedBy.indexOf(user);
  if (idx >= 0) comment.likedBy.splice(idx, 1);
  else {
    comment.likedBy.push(user);
    hasLiked = true;
    pushNotification(db, {
      recipient: comment.author,
      type: "like",
      actor,
      postId: post.id,
      postTitle: post.title,
      excerpt: `${actor} liked your reply`,
    });
  }
  writeDb(db);
  res.json({ likeCount: comment.likedBy.length, hasLiked });
});

app.delete("/api/posts/:id/comments/:commentId", (req, res) => {
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post || !Array.isArray(post.comments)) return res.status(404).json({ error: "Discussion not found." });

  const target = post.comments.find((c) => c.id === req.params.commentId);
  if (!target) return res.status(404).json({ error: "Reply not found." });

  const user = sanitizeText(req.query.user || req.body?.user || "", 32).toLowerCase();
  if (!user || target.author.toLowerCase() !== user) {
    return res.status(403).json({ error: "You can only delete your own replies." });
  }

  post.comments = post.comments.filter((c) => c.id !== target.id && c.parentId !== target.id);
  const last = getLastActivity(post);
  post.lastPostedAt = last.at;
  post.lastPostedBy = last.by;
  writeDb(db);
  res.json({ ok: true, commentCount: post.comments.length });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", app: "ephoria" });
});

app.get("/favicon.ico", (req, res) => {
  res.status(204).end();
});

app.use(express.static(PUBLIC_DIR));

app.get("/{*splat}", (req, res) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/uploads/")) {
    return res.status(404).json({ error: "Not found" });
  }
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.listen(PORT, () => {
  console.log(`ephoria running at http://localhost:${PORT}`);
});
