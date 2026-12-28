/* ephoria Storyden theme helper:
 * 1) Restricts direct browser file uploads to .mp3 audio and raster images only.
 * 2) Turns .mp3 asset links inside threads/library pages into inline HTML5 players.
 */
(() => {
  "use strict";

  const ALLOWED_EXTS = [".mp3", ".jpg", ".jpeg", ".png", ".webp", ".gif"];
  const MAX_MP3 = 25 * 1024 * 1024;
  const MAX_IMG = 5 * 1024 * 1024;

  function showToast(msg) {
    const existing = document.querySelector(".ephoria-rule-toast");
    if (existing) existing.remove();
    const el = document.createElement("div");
    el.className = "ephoria-rule-toast";
    el.setAttribute("role", "alert");
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  function validateFiles(fileList) {
    if (!fileList || !fileList.length) return true;
    for (const file of fileList) {
      const name = file.name || "";
      const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : "";
      if (!ALLOWED_EXTS.includes(ext)) {
        showToast(
          `Direct upload blocked (${ext || file.type || "unknown"}). Only .mp3 audio and JPG/PNG/WebP/GIF images are allowed — share full packs or software via external links.`
        );
        return false;
      }
      if (ext === ".mp3" && file.size > MAX_MP3) {
        showToast("Direct .mp3 uploads must be 25 MB or smaller. Share larger audio via external link.");
        return false;
      }
      if (ext !== ".mp3" && file.size > MAX_IMG) {
        showToast("Direct image uploads must be 5 MB or smaller.");
        return false;
      }
    }
    return true;
  }

  // Intercept file input selections across Storyden composers & settings
  document.addEventListener(
    "change",
    (e) => {
      const input = e.target;
      if (input && input.tagName === "INPUT" && input.type === "file") {
        if (!validateFiles(input.files)) {
          e.stopImmediatePropagation();
          e.preventDefault();
          input.value = "";
        }
      }
    },
    true
  );

  // Intercept drag-and-drop file uploads
  document.addEventListener(
    "drop",
    (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        if (!validateFiles(e.dataTransfer.files)) {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      }
    },
    true
  );

  // Convert .mp3 (and Storyden-slugified -mp3) links inside post/library content into inline audio previews
  function enhanceMp3Links() {
    const links = document.querySelectorAll('a[href*=".mp3"]:not([data-ephoria-audio]), a[href*="-mp3"]:not([data-ephoria-audio])');
    for (const a of links) {
      const href = a.getAttribute("href") || "";
      if (!/(\.mp3|-mp3)(\?|$)/i.test(href)) continue;
      a.setAttribute("data-ephoria-audio", "1");

      const wrap = document.createElement("div");
      wrap.className = "ephoria-audio-wrap";

      const label = document.createElement("div");
      label.className = "ephoria-audio-label";
      label.textContent = a.textContent.trim() || "Audio preview (.mp3)";

      const audio = document.createElement("audio");
      audio.controls = true;
      audio.preload = "metadata";
      audio.src = href;

      wrap.appendChild(label);
      wrap.appendChild(audio);
      a.insertAdjacentElement("afterend", wrap);
    }
  }

  const obs = new MutationObserver(() => enhanceMp3Links());
  if (document.body) {
    enhanceMp3Links();
    obs.observe(document.body, { childList: true, subtree: true });
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      enhanceMp3Links();
      obs.observe(document.body, { childList: true, subtree: true });
    });
  }
})();
