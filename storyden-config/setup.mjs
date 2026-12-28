import fs from "fs";
import path from "path";

const API = process.env.STORYDEN_API || "http://localhost:8000/api";
const ADMIN_HANDLE = process.env.EPHORIA_ADMIN_HANDLE || "ephoria";
const ADMIN_PASSWORD = process.env.EPHORIA_ADMIN_PASSWORD || "ephoria-local-dev";
const LEGACY_UPLOADS = "/home/antigravity/ephoria/uploads";
const THEME_DIR = "/home/antigravity/ephoria-storyden/ephoria";

let cookie = "";

async function req(p, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie) headers["Cookie"] = cookie;
  const res = await fetch(`${API}${p}`, { ...opts, headers });
  const setCookie = res.headers.getSetCookie?.() || [];
  if (setCookie.length) {
    cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    throw new Error(`${opts.method || "GET"} ${p} -> ${res.status}: ${text.slice(0, 300)}`);
  }
  return json;
}

async function uploadThemeAsset(filename) {
  const buf = fs.readFileSync(path.join(THEME_DIR, filename));
  return req(`/admin/theme/assets?filename=${encodeURIComponent(filename)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(buf.length),
    },
    body: buf,
  });
}

async function uploadMediaAsset(srcFilename, targetFilename) {
  const full = path.join(LEGACY_UPLOADS, srcFilename);
  if (!fs.existsSync(full)) return null;
  const buf = fs.readFileSync(full);
  return req(`/assets?filename=${encodeURIComponent(targetFilename)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(buf.length),
    },
    body: buf,
  });
}

async function main() {
  const info = await req("/info");
  console.log("Onboarding status:", info.onboarding_status);

  if (info.onboarding_status === "requires_first_account") {
    await req("/auth/password/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: ADMIN_HANDLE, token: ADMIN_PASSWORD }),
    });
    console.log("Created initial admin account:", ADMIN_HANDLE);
  } else {
    await req("/auth/password/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: ADMIN_HANDLE, token: ADMIN_PASSWORD }),
    });
    console.log("Signed in as admin:", ADMIN_HANDLE);
  }

  // 1) Update instance branding & pure monochrome accent colour
  await req("/admin", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "ephoria",
      description: "A minimal forum for music producers to share sample packs, music demos, and software.",
      accent_colour: "hsl(0, 0%, 10%)",
      content: `<body>
<p>Welcome to <strong>ephoria</strong> — a calm, monochrome community for music producers.</p>
<p>Share <strong>sample packs</strong>, <strong>music demos</strong>, and <strong>software</strong> (VSTs, presets, DAW tools). Direct uploads accept <code>.mp3</code> previews (25 MB) and images (5 MB) only — drop Google Drive, Dropbox, MEGA, SoundCloud, GitHub, or YouTube links for full WAVs, zips, and installers.</p>
</body>`,
    }),
  });
  console.log("Updated Storyden settings to ephoria (monochrome).");

  // 2) Upload & activate custom monochrome CSS + upload-rules/audio JS theme
  const cssAsset = await uploadThemeAsset("ephoria-theme.css", "text/css");
  const jsAsset = await uploadThemeAsset("ephoria-upload-rules.js", "application/javascript");
  await req("/admin/theme", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      stylesheets: [cssAsset.id],
      scripts: [jsAsset.id],
    }),
  });
  console.log("Activated custom monochrome theme & .mp3/image upload script.");

  // 3) Ensure 3 monochrome categories exist
  const existingCats = (await req("/categories")).categories || [];
  const catMap = new Map(existingCats.map((c) => [c.name.toLowerCase(), c]));
  const catDefs = [
    {
      name: "Sample Packs",
      slug: "sample-packs",
      description: "Drum kits, one-shots, stems, and field recordings with .mp3 previews and external download links.",
      colour: "#171717",
    },
    {
      name: "Music Demos",
      slug: "music-demos",
      description: "Work-in-progress sketches, rough mixes, and timestamped feedback threads.",
      colour: "#525252",
    },
    {
      name: "Software",
      slug: "software",
      description: "Plugins, VSTs, DAW utilities, and synth preset banks.",
      colour: "#8a8a8a",
    },
  ];
  for (const def of catDefs) {
    if (!catMap.has(def.name.toLowerCase())) {
      const created = await req("/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(def),
      });
      catMap.set(def.name.toLowerCase(), created);
      console.log("Created category:", def.name);
    }
  }

  // 4) Seed threads & Library nodes if empty
  const existingThreads = (await req("/threads")).threads || [];
  if (existingThreads.length === 0) {
    console.log("Uploading monochrome covers & .mp3 previews...");
    const imgDrums = await uploadMediaAsset("seed-cover-drums.png", "dust-tape-drums-cover.png", "image/png");
    const audDrums = await uploadMediaAsset("seed-analog-drums.mp3", "dust-tape-drums-preview.mp3", "audio/mpeg");
    const imgDemo = await uploadMediaAsset("seed-cover-demo.png", "late-transit-cover.png", "image/png");
    const audDemo = await uploadMediaAsset("seed-rainy-demo.mp3", "late-transit-rough.mp3", "audio/mpeg");
    const imgSoft = await uploadMediaAsset("seed-cover-software.png", "kala-tilt-eq.png", "image/png");
    const imgKeys = await uploadMediaAsset("seed-cover-keys.png", "glass-rhodes-cover.png", "image/png");
    const audKeys = await uploadMediaAsset("seed-tape-keys.mp3", "glass-rhodes-preview.mp3", "audio/mpeg");
    const imgSub = await uploadMediaAsset("seed-cover-sub.png", "subline-bank-cover.png", "image/png");
    const audSub = await uploadMediaAsset("seed-sub-pulse.mp3", "subline-demo-loop.mp3", "audio/mpeg");

    const imgTag = (a, alt) => (a ? `<p><img src="${API}/assets/${a.filename}" alt="${alt}" /></p>` : "");
    const mp3Tag = (a, label) => (a ? `<p><a href="${API}/assets/${a.filename}">${label}</a></p>` : "");

    const drumsCat = catMap.get("sample packs").id;
    const demosCat = catMap.get("music demos").id;
    const softCat = catMap.get("software").id;

    const t1 = await req("/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Open Feedback Thread — December Sketches",
        category: demosCat,
        pinned: 1,
        tags: ["community", "feedback", "wip"],
        body: `<body><p>Drop works-in-progress, half-finished beats, or SoundCloud / YouTube links in the replies below.</p><blockquote><p>Direct uploads accept <code>.mp3</code> previews (25 MB) and raster images (5 MB) only — share full WAVs, zips, and software installers via external links.</p></blockquote></body>`,
      }),
    });
    await req(`/threads/${t1.id}/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: `<body><p>Posting a 2-minute ambient sketch here later this weekend. Drop yours anytime!</p></body>`,
      }),
    });

    const t2 = await req("/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Dust & Tape Drums Vol. 1",
        category: drumsCat,
        visibility: "published",
        tags: ["drums", "lofi", "analog", "free"],
        url: "https://drive.google.com/",
        body: `<body>${imgTag(imgDrums, "Dust and Tape Drums cover")}${mp3Tag(audDrums, "Preview: dust-tape-drums-preview.mp3 (92 BPM)")}<p>Recorded 38 one-shots and 16 dusty breaks straight through an old cassette four-track and a dry room mic. <strong>92 BPM · WAV 24-bit · 248 MB · Free.</strong></p><p>Download full pack via <a href="https://drive.google.com/">Google Drive</a> or <a href="https://www.dropbox.com/">Dropbox</a>.</p></body>`,
      }),
    });
    await req(`/threads/${t2.id}/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: `<body><p>The rim click pocket around 0:04 sits so naturally in the mix.</p></body>`,
      }),
    });

    await req("/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Late Transit (Rough Mix)",
        category: demosCat,
        tags: ["demo", "wip", "rhodes", "feedback"],
        url: "https://soundcloud.com/",
        body: `<body>${imgTag(imgDemo, "Late Transit cover")}${mp3Tag(audDemo, "Preview: late-transit-rough.mp3 (84 BPM · F min)")}<p>Four-bar Fm9 progression sketched on a rainy commute. Looking for honest low-mid notes before arranging a B-section.</p></body>`,
      }),
    });

    await req("/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Kala Tilt EQ v1.4",
        category: softCat,
        visibility: "published",
        tags: ["vst", "eq", "opensource", "free"],
        url: "https://github.com/",
        body: `<body>${imgTag(imgSoft, "Kala Tilt EQ curve")}<p>Open-source zero-latency tilt &amp; shelving EQ (<strong>macOS · Win · VST3 / AU</strong>). New in v1.4: mid/side tilt toggle and smooth 12 dB/oct high-pass.</p><p>Grab binaries on <a href="https://github.com/">GitHub Releases</a>.</p></body>`,
      }),
    });

    await req("/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Glass Rhodes Loops",
        category: drumsCat,
        visibility: "published",
        tags: ["keys", "rhodes", "ambient", "free"],
        url: "https://mega.nz/",
        body: `<body>${imgTag(imgKeys, "Glass Rhodes Loops cover")}${mp3Tag(audKeys, "Preview: glass-rhodes-preview.mp3 (76 BPM)")}<p>42 clean arpeggiated electric piano phrases captured dry + subtle ping delay. Key- and tempo-labeled · 410 MB · Royalty-Free.</p></body>`,
      }),
    });

    await req("/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Subline — 64 Minimal Bass Patches",
        category: softCat,
        visibility: "published",
        tags: ["presets", "vital", "bass", "free"],
        url: "https://gumroad.com/",
        body: `<body>${imgTag(imgSub, "Subline Bass Patches cover")}${mp3Tag(audSub, "Preview: subline-demo-loop.mp3 (124 BPM)")}<p>Clean mono bass, rubbery plucks, and sub stabs for <strong>Serum &amp; Vital</strong>. Uniform macro layout across all 64 patches.</p></body>`,
      }),
    });

    // Seed Storyden Library pages (curated resource directory!)
    await req("/nodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Dust & Tape Drums Vol. 1",
        slug: "dust-tape-drums-vol-1",
        description: "92 BPM · 38 one-shots & 16 breaks · WAV 24-bit · Free",
        url: "https://drive.google.com/",
        primary_image_asset_id: imgDrums?.id,
        asset_ids: audDrums ? [audDrums.id] : [],
        tags: ["drums", "lofi", "free"],
        visibility: "published",
        content: `<body>${mp3Tag(audDrums, "Listen: dust-tape-drums-preview.mp3")}<p>Full 248 MB WAV pack hosted externally on Google Drive.</p></body>`,
      }),
    });
    await req("/nodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Glass Rhodes Loops",
        slug: "glass-rhodes-loops",
        description: "76 BPM · 42 electric piano stems · Royalty-Free",
        url: "https://mega.nz/",
        primary_image_asset_id: imgKeys?.id,
        asset_ids: audKeys ? [audKeys.id] : [],
        tags: ["keys", "rhodes", "free"],
        visibility: "published",
        content: `<body>${mp3Tag(audKeys, "Listen: glass-rhodes-preview.mp3")}<p>Full 410 MB WAV stems hosted on MEGA.</p></body>`,
      }),
    });
    await req("/nodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Kala Tilt EQ v1.4",
        slug: "kala-tilt-eq-v1-4",
        description: "Open-source VST3 / AU tilt & shelving EQ for macOS & Windows",
        url: "https://github.com/",
        primary_image_asset_id: imgSoft?.id,
        tags: ["vst", "eq", "opensource"],
        visibility: "published",
        content: `<body><p>Zero-latency mastering and bus tilt EQ written in C++/JUCE. Download releases from GitHub.</p></body>`,
      }),
    });

    console.log("Seeded 6 threads & 3 Library items with real monochrome covers and .mp3 previews!");
  } else {
    console.log(`Skipping seed: ${existingThreads.length} threads already exist.`);
  }

  // 5) Ensure custom Library pages exist (idempotent)
  const existingNodes = (await req("/nodes")).nodes || [];
  const nodeSlugs = new Set(existingNodes.map((n) => n.slug));
  const customPages = [
    {
      name: "About",
      slug: "about",
      description: "What ephoria is and how the forum is organized.",
      tags: ["info"],
      visibility: "published",
      content: `<body>
<p><strong>ephoria</strong> is a minimal, text-first forum for music producers built to stay calm and easy to use.</p>
<h2>What you can share</h2>
<ul>
  <li><strong>Sample Packs</strong> — drum kits, one-shots, loops, stems, and field recordings with optional <code>.mp3</code> previews.</li>
  <li><strong>Music Demos</strong> — works-in-progress, rough mixes, and finished sketches open for honest feedback.</li>
  <li><strong>Software</strong> — plugins, VSTs, DAW scripts, utilities, and synth preset banks.</li>
</ul>
<h2>How to use the Library</h2>
<p>Threads under <strong>Discussion</strong> are for conversations, feedback, and drops. Pages here in the <strong>Library</strong> hold longer-lived resources, guides, and custom pages like this one — edit this page anytime while signed in as admin.</p>
</body>`,
    },
    {
      name: "Rules & Uploads",
      slug: "rules",
      description: "Direct upload limits, external link sharing, and feedback etiquette.",
      tags: ["info", "rules"],
      visibility: "published",
      content: `<body>
<h2>Direct upload limits</h2>
<ul>
  <li><strong>Audio:</strong> <code>.mp3</code> only, max <strong>25 MB</strong> (used for inline previews and demos).</li>
  <li><strong>Images:</strong> <code>.jpg</code>, <code>.jpeg</code>, <code>.png</code>, <code>.webp</code>, or <code>.gif</code>, max <strong>5 MB</strong>.</li>
</ul>
<p>Need to share full 24-bit WAV packs, stems, ZIP archives, or software installers? Paste an external link (Google Drive, Dropbox, MEGA, SoundCloud, GitHub, YouTube, Bandcamp, Gumroad, etc.) directly in your post.</p>
<h2>Community etiquette</h2>
<ul>
  <li>Label your BPM, key, format, version, and license when helpful.</li>
  <li>When posting a demo for feedback, say what kind of notes you want (mix, arrangement, sound selection).</li>
  <li>Only share samples, presets, and software you made or have permission to redistribute.</li>
</ul>
</body>`,
    },
  ];
  for (const page of customPages) {
    if (!nodeSlugs.has(page.slug)) {
      await req("/nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(page),
      });
      console.log("Created custom page:", page.slug);
    }
  }
}

main().catch((err) => {
  console.error("Setup failed:", err);
  process.exit(1);
});
