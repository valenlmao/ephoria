/* Hallmark · macrostructure: flarum-discussion-stream · theme: monolith-paper / carbon-pressing · genre: modern-minimal */
(() => {
  "use strict";

  const PRIMARY_TAGS = {
    "sample-pack": { slug: "sample-pack", name: "Sample Packs", single: "Sample Pack" },
    "music-demo": { slug: "music-demo", name: "Music Demos", single: "Music Demo" },
    software: { slug: "software", name: "Software", single: "Software" },
  };

  const IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

  const state = {
    user: loadStorage("ephoria_user", "you"),
    theme: loadStorage("ephoria_theme", "light"),
    heroDismissed: loadStorage("ephoria_hero_dismissed", "0") === "1",
    route: "index", // "index" | "tags" | "discussion"
    view: "all", // "all" | "following"
    category: "all", // "all" | "sample-pack" | "music-demo" | "software"
    tag: "",
    q: "",
    sort: "latest",
    posts: [],
    counts: { all: 0, "sample-pack": 0, "music-demo": 0, software: 0, saved: 0 },
    tags: [],
    activeDiscussionId: null,
    activeDiscussion: null,
    notifications: [],
    unreadNotifs: 0,
    // Audio state
    playingPostId: null,
    isPlaying: false,
    // Composer state
    composerMode: "discussion", // "discussion" | "edit" | "reply"
    composerCategory: "sample-pack",
    composerExpanded: false,
    composerMinimized: false,
    replyParentId: null,
    pinnedTimestamp: null,
    draftAudio: null,
    draftCover: null,
    uploadingCount: 0,
    // Scrubber
    scrubberIndex: 0,
    scrubberTotal: 1,
    draggingScrubber: false,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const el = {
    headerBackBtn: $("#header-back-btn"),
    searchInput: $("#search-input"),
    themeToggle: $("#theme-toggle"),
    notifBtn: $("#notif-btn"),
    notifBadge: $("#notif-badge"),
    notifDropdown: $("#notif-dropdown"),
    notifList: $("#notif-list"),
    notifReadAllBtn: $("#notif-read-all-btn"),
    profileBtn: $("#profile-btn"),
    profileAvatar: $("#profile-avatar"),
    profileName: $("#profile-name"),
    // Views
    viewIndex: $("#view-index"),
    viewTags: $("#view-tags"),
    viewDiscussion: $("#view-discussion"),
    welcomeHero: $("#welcome-hero"),
    heroCloseBtn: $("#hero-close-btn"),
    newDiscussionBtn: $("#new-discussion-btn"),
    primaryNav: $("#primary-nav"),
    categoryNav: $("#category-nav"),
    sideTags: $("#side-tags"),
    sortSelect: $("#sort-select"),
    activeFilters: $("#active-filters"),
    markReadBtn: $("#mark-read-btn"),
    refreshBtn: $("#refresh-btn"),
    discussionList: $("#discussion-list"),
    emptyState: $("#empty-state"),
    emptyResetBtn: $("#empty-reset-btn"),
    // Tags page
    tagTiles: $("#tag-tiles"),
    secondaryTagsCloud: $("#secondary-tags-cloud"),
    // Discussion page
    discussionHero: $("#discussion-hero"),
    postStream: $("#post-stream"),
    discussionControls: $("#discussion-controls"),
    postScrubber: $("#post-scrubber"),
    scrubberFirstBtn: $("#scrubber-first-btn"),
    scrubberLastBtn: $("#scrubber-last-btn"),
    scrubberTrack: $("#scrubber-track"),
    scrubberScrollbar: $("#scrubber-scrollbar"),
    scrubberCount: $("#scrubber-count"),
    scrubberDate: $("#scrubber-date"),
    // Audio dock
    globalAudio: $("#global-audio"),
    audioDock: $("#audio-dock"),
    dockPrev: $("#dock-prev-btn"),
    dockPlay: $("#dock-play-btn"),
    dockNext: $("#dock-next-btn"),
    dockOpenPost: $("#dock-open-post"),
    dockTitle: $("#dock-title"),
    dockAuthor: $("#dock-author"),
    dockCurrent: $("#dock-current"),
    dockSeek: $("#dock-seek"),
    dockDuration: $("#dock-duration"),
    dockDownload: $("#dock-download"),
    dockClose: $("#dock-close-btn"),
    // Composer
    composer: $("#composer"),
    composerHeading: $("#composer-heading"),
    composerMinBtn: $("#composer-min-btn"),
    composerExpandBtn: $("#composer-expand-btn"),
    composerCloseBtn: $("#composer-close-btn"),
    composerForm: $("#composer-form"),
    composerDiscussionFields: $("#composer-discussion-fields"),
    categoryPicker: $("#category-picker"),
    postTitle: $("#post-title"),
    composerTextarea: $("#composer-textarea"),
    composerPreview: $("#composer-preview"),
    composerPinTimeBtn: $("#composer-pin-time-btn"),
    composerExtras: $("#composer-extras"),
    metaFields: $("#meta-fields"),
    audioDropzone: $("#audio-dropzone"),
    audioInput: $("#audio-input"),
    audioEmpty: $("#audio-empty"),
    audioFilled: $("#audio-filled"),
    audioFileName: $("#audio-file-name"),
    audioRemoveBtn: $("#audio-remove-btn"),
    composerAudioPreview: $("#composer-audio-preview"),
    imageDropzone: $("#image-dropzone"),
    imageInput: $("#image-input"),
    imageEmpty: $("#image-empty"),
    imageFilled: $("#image-filled"),
    imageFileName: $("#image-file-name"),
    imageRemoveBtn: $("#image-remove-btn"),
    composerImagePreview: $("#composer-image-preview"),
    uploadError: $("#upload-error"),
    linksContainer: $("#links-container"),
    addLinkBtn: $("#add-link-btn"),
    postTags: $("#post-tags"),
    composerError: $("#composer-error"),
    composerCancelBtn: $("#composer-cancel-btn"),
    composerSubmitBtn: $("#composer-submit-btn"),
    // Profile modal
    profileBackdrop: $("#profile-backdrop"),
    profileCloseBtn: $("#profile-close-btn"),
    profileCancelBtn: $("#profile-cancel-btn"),
    profileForm: $("#profile-form"),
    handleInput: $("#handle-input"),
    // Lightbox & toast
    lightbox: $("#lightbox"),
    lightboxImg: $("#lightbox-img"),
    lightboxClose: $("#lightbox-close"),
    toastRegion: $("#toast-region"),
  };

  function loadStorage(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }
  function saveStorage(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }

  function readMapKey() {
    return `ephoria_read_${state.user.toLowerCase()}`;
  }
  function getReadMap() {
    try { return JSON.parse(localStorage.getItem(readMapKey()) || "{}"); } catch { return {}; }
  }
  function isUnread(post) {
    const map = getReadMap();
    const seen = map[post.id];
    if (!seen) return true;
    return new Date(post.lastPostedAt || post.createdAt).getTime() > Number(seen);
  }
  function markDiscussionRead(post) {
    const map = getReadMap();
    map[post.id] = new Date(post.lastPostedAt || post.createdAt).getTime();
    saveStorage(readMapKey(), JSON.stringify(map));
  }
  function markAllRead() {
    const map = getReadMap();
    for (const p of state.posts) {
      map[p.id] = new Date(p.lastPostedAt || p.createdAt).getTime();
    }
    saveStorage(readMapKey(), JSON.stringify(map));
    renderDiscussionList();
    toast("All discussions marked as read");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(raw) {
    try {
      const u = new URL(raw);
      return u.protocol === "http:" || u.protocol === "https:" ? u.href : "#";
    } catch { return "#"; }
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function relativeTime(iso) {
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function shortDate(iso) {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function toast(msg) {
    const node = document.createElement("div");
    node.className = "toast";
    node.textContent = msg;
    el.toastRegion.appendChild(node);
    setTimeout(() => node.remove(), 3000);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function applyTheme(t) {
    state.theme = t === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    saveStorage("ephoria_theme", state.theme);
  }

  function applyUser(handle) {
    const cleaned = String(handle || "").trim().replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 32) || "you";
    state.user = cleaned;
    saveStorage("ephoria_user", cleaned);
    el.profileName.textContent = cleaned;
    el.profileAvatar.textContent = cleaned.slice(0, 1).toUpperCase();
  }

  function findPost(id) {
    if (state.activeDiscussion && state.activeDiscussion.id === id) return state.activeDiscussion;
    return state.posts.find((p) => p.id === id) || null;
  }

  // Safe Markdown-lite renderer (escapes HTML first to eliminate XSS)
  function renderMarkdown(raw, { audioPostId = null } = {}) {
    const esc = escapeHtml(raw || "");
    const inline = (line) => {
      let out = line
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
        .replace(/(^|[\s(>])@([a-zA-Z0-9._-]{2,32})/g, '$1<span class="mention-chip">@$2</span>');
      if (audioPostId) {
        out = out.replace(/\b(\d{1,2}):([0-5]\d)\b/g, (m, min, sec) => {
          const total = Number(min) * 60 + Number(sec);
          return `<button type="button" class="timestamp-pill" data-action="jump-time" data-id="${escapeHtml(audioPostId)}" data-sec="${total}">${m}</button>`;
        });
      }
      return out;
    };

    const blocks = esc.split(/\n{2,}/);
    return blocks
      .map((blk) => {
        const lines = blk.split("\n");
        if (lines.every((l) => l.startsWith("&gt; "))) {
          return `<blockquote>${lines.map((l) => inline(l.slice(5))).join("<br>")}</blockquote>`;
        }
        if (lines.every((l) => /^[-*]\s+/.test(l))) {
          return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^[-*]\s+/, ""))}</li>`).join("")}</ul>`;
        }
        return `<p>${lines.map(inline).join("<br>")}</p>`;
      })
      .join("");
  }

  // Icons
  const icoPin = `<svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor"><path d="M16 3v2h-1l-1 5 3 3v2h-4v6l-1 1-1-1v-6H7v-2l3-3-1-5H8V3h8z"/></svg>`;
  const icoLock = `<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><path d="M17 10h-1V7a4 4 0 0 0-8 0v3H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-7-3a2 2 0 0 1 4 0v3h-4V7z"/></svg>`;
  const icoReply = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>`;
  const icoComment = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
  const icoExt = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>`;

  // Router
  function setRoute(route, id = null) {
    state.route = route;
    el.viewIndex.hidden = route !== "index";
    el.viewTags.hidden = route !== "tags";
    el.viewDiscussion.hidden = route !== "discussion";
    el.headerBackBtn.hidden = route === "index";
    if (route === "index") {
      el.welcomeHero.hidden = state.heroDismissed;
      state.activeDiscussionId = null;
      state.activeDiscussion = null;
      fetchDiscussions();
    } else if (route === "tags") {
      loadTagsPage();
    } else if (route === "discussion" && id) {
      loadDiscussion(id);
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function handleHash() {
    const h = window.location.hash || "#/";
    const mDisc = h.match(/^#\/(?:d|post)\/([a-zA-Z0-9_-]+)/);
    if (mDisc) return setRoute("discussion", mDisc[1]);
    if (h === "#/tags") return setRoute("tags");
    return setRoute("index");
  }
  window.addEventListener("hashchange", handleHash);

  // Notifications
  async function loadNotifications() {
    try {
      const data = await api(`/api/notifications?user=${encodeURIComponent(state.user)}`);
      state.notifications = data.notifications || [];
      state.unreadNotifs = data.unreadCount || 0;
      if (state.unreadNotifs > 0) {
        el.notifBadge.hidden = false;
        el.notifBadge.textContent = String(state.unreadNotifs > 9 ? "9+" : state.unreadNotifs);
      } else {
        el.notifBadge.hidden = true;
      }
      renderNotifications();
    } catch {}
  }

  function renderNotifications() {
    if (!state.notifications.length) {
      el.notifList.innerHTML = `<div class="notif-empty">No notifications yet.</div>`;
      return;
    }
    el.notifList.innerHTML = state.notifications
      .map(
        (n) => `<button type="button" class="notif-item${n.read ? "" : " unread"}" data-nid="${escapeHtml(n.id)}" data-pid="${escapeHtml(n.postId)}">
          <span class="notif-title"><strong>${escapeHtml(n.actor)}</strong> ${escapeHtml(n.type === "mention" ? "mentioned you in" : n.type === "like" ? "liked" : n.type === "sticky" ? "pinned" : "replied in")} ${escapeHtml(n.postTitle)}</span>
          <span class="notif-excerpt">${escapeHtml(n.excerpt)}</span>
          <span class="notif-time">${relativeTime(n.createdAt)}</span>
        </button>`
      )
      .join("");
  }

  // IndexPage rendering
  function renderSidebar() {
    for (const b of $$("#primary-nav .side-item")) {
      const isMatch =
        (b.dataset.view === "tags" && state.route === "tags") ||
        (b.dataset.view === "all" && state.route === "index" && state.view === "all" && state.category === "all") ||
        (b.dataset.view === "following" && state.route === "index" && state.view === "following");
      b.classList.toggle("active", isMatch);
    }
    for (const b of $$("#category-nav .side-item")) {
      b.classList.toggle("active", state.route === "index" && state.view === "all" && state.category === b.dataset.cat);
    }
    for (const [k, v] of Object.entries(state.counts)) {
      const node = $(`[data-count="${k}"]`);
      if (node) node.textContent = v;
    }
    el.sideTags.innerHTML = state.tags
      .slice(0, 10)
      .map(
        (t) => `<button type="button" class="mini-tag${state.tag === t.name ? " active" : ""}" data-tag="${escapeHtml(t.name)}">#${escapeHtml(t.name)}</button>`
      )
      .join("");
  }

  function renderActiveFilters() {
    const pills = [];
    if (state.tag) pills.push(`<span class="filter-pill">#${escapeHtml(state.tag)} <button type="button" data-clear="tag" aria-label="Clear tag">×</button></span>`);
    if (state.q) pills.push(`<span class="filter-pill">“${escapeHtml(state.q)}” <button type="button" data-clear="q" aria-label="Clear search">×</button></span>`);
    if (pills.length) {
      el.activeFilters.hidden = false;
      el.activeFilters.innerHTML = pills.join("");
    } else {
      el.activeFilters.hidden = true;
      el.activeFilters.innerHTML = "";
    }
  }

  function renderDiscussionList() {
    renderSidebar();
    renderActiveFilters();
    if (!state.posts.length) {
      el.discussionList.innerHTML = "";
      el.emptyState.hidden = false;
      return;
    }
    el.emptyState.hidden = true;

    el.discussionList.innerHTML = state.posts
      .map((post) => {
        const unread = isUnread(post);
        const badges = [
          post.isSticky ? `<span class="state-badge" title="Pinned">${icoPin}</span>` : "",
          post.isLocked ? `<span class="state-badge" title="Locked">${icoLock}</span>` : "",
        ].join("");

        const activityText = post.lastIsReply
          ? `${icoReply} <span class="disc-author">${escapeHtml(post.lastPostedBy)}</span> replied ${relativeTime(post.lastPostedAt)}`
          : `<span class="disc-author">${escapeHtml(post.author)}</span> started ${relativeTime(post.createdAt)}`;

        const isPlayingThis = state.playingPostId === post.id && state.isPlaying;
        const audioBtn = post.audio
          ? `<button type="button" class="disc-media-btn${isPlayingThis ? " playing" : ""}" data-action="quick-play" data-id="${escapeHtml(post.id)}">${isPlayingThis ? "❚❚" : "▶"} .mp3${post.audio.duration ? ` · ${formatTime(post.audio.duration)}` : ""}</button>`
          : "";

        const pTag = PRIMARY_TAGS[post.category];
        const secTag = (post.tags || [])[0]
          ? `<button type="button" class="tag-pill secondary" data-action="filter-tag" data-tag="${escapeHtml(post.tags[0])}">${escapeHtml(post.tags[0])}</button>`
          : "";

        return `
          <article class="discussion-row${unread ? " unread" : ""}" data-id="${escapeHtml(post.id)}">
            <div class="avatar-wrap">
              <div class="avatar-circle">${escapeHtml((post.author || "?").slice(0, 1))}</div>
              ${badges ? `<div class="avatar-badges">${badges}</div>` : ""}
            </div>

            <div class="disc-main">
              <button type="button" class="disc-title" data-action="open" data-id="${escapeHtml(post.id)}">${escapeHtml(post.title)}</button>
              <div class="disc-info">
                <span>${activityText}</span>
                ${audioBtn}
              </div>
            </div>

            <div class="disc-aside">
              <div class="disc-tags">
                ${pTag ? `<button type="button" class="tag-pill" data-action="filter-cat" data-cat="${pTag.slug}">${escapeHtml(pTag.single)}</button>` : ""}
                ${secTag}
              </div>
              <button type="button" class="disc-count" data-action="open" data-id="${escapeHtml(post.id)}" aria-label="${post.commentCount || 0} replies">
                ${icoComment} <span>${post.commentCount || 0}</span>
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function fetchDiscussions() {
    const params = new URLSearchParams({ user: state.user, sort: state.sort });
    if (state.view === "following") params.set("bookmarked", "true");
    else if (state.category !== "all") params.set("category", state.category);
    if (state.tag) params.set("tag", state.tag);
    if (state.q.trim()) params.set("q", state.q.trim());
    try {
      const data = await api(`/api/posts?${params.toString()}`);
      state.posts = data.posts || [];
      state.counts = data.counts || state.counts;
      state.tags = data.tags || [];
      renderDiscussionList();
    } catch (err) {
      toast(err.message);
    }
  }

  // TagsPage rendering
  async function loadTagsPage() {
    try {
      const data = await api(`/api/tags?user=${encodeURIComponent(state.user)}`);
      el.tagTiles.innerHTML = (data.primary || [])
        .map(
          (t) => `<button type="button" class="tag-tile" data-slug="${escapeHtml(t.slug)}">
            <div class="tag-tile-head">
              <h2 class="tag-tile-name">${escapeHtml(t.name)}</h2>
              <span class="tag-tile-count">${t.count} ${t.count === 1 ? "discussion" : "discussions"}</span>
            </div>
            <p class="tag-tile-desc">${escapeHtml(t.description)}</p>
            <div class="tag-tile-last">${t.latest ? `Latest: ${escapeHtml(t.latest.title)}` : "No discussions yet"}</div>
          </button>`
        )
        .join("");

      el.secondaryTagsCloud.innerHTML = (data.secondary || [])
        .map(
          (t) => `<button type="button" class="mini-tag" data-tag="${escapeHtml(t.name)}">#${escapeHtml(t.name)} (${t.count})</button>`
        )
        .join("");
    } catch (err) {
      toast(err.message);
    }
  }

  // Inline waveform player
  function renderMiniPlayer(post) {
    if (!post.audio) return "";
    const peaks = Array.isArray(post.audio.peaks) && post.audio.peaks.length
      ? post.audio.peaks
      : Array.from({ length: 48 }, (_, i) => 0.35 + 0.5 * Math.abs(Math.sin(i * 0.45)));
    const isThis = state.playingPostId === post.id;
    const isPlaying = isThis && state.isPlaying;
    const cur = isThis ? el.globalAudio.currentTime || 0 : 0;
    const dur = isThis && Number.isFinite(el.globalAudio.duration) ? el.globalAudio.duration : post.audio.duration || 0;
    const pct = dur > 0 ? cur / dur : 0;

    return `
      <div class="mini-player${isPlaying ? " playing" : ""}" data-audio-post="${escapeHtml(post.id)}">
        <button type="button" class="play-btn" data-action="play" data-id="${escapeHtml(post.id)}" aria-label="${isPlaying ? "Pause" : "Play"} ${escapeHtml(post.title)}">
          <svg class="play-ico" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          <svg class="pause-ico" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>
        </button>
        <div class="wave-wrap" data-action="seek" data-id="${escapeHtml(post.id)}" role="slider" aria-label="Waveform progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct * 100)}">
          ${peaks.map((v, i) => `<span class="wave-bar${isThis && i / peaks.length <= pct ? " played" : ""}" style="height:${Math.max(18, Math.round(v * 100))}%"></span>`).join("")}
        </div>
        <span class="player-time" data-time-post="${escapeHtml(post.id)}">${formatTime(cur)} / ${formatTime(dur)}</span>
      </div>
    `;
  }

  // DiscussionPage rendering (full Flarum stream + scrubber)
  async function loadDiscussion(id) {
    try {
      const data = await api(`/api/posts/${id}?user=${encodeURIComponent(state.user)}`);
      state.activeDiscussionId = id;
      state.activeDiscussion = data.post;
      markDiscussionRead(data.post);
      renderDiscussionPage(data.post);
    } catch (err) {
      toast(err.message);
      window.location.hash = "#/";
    }
  }

  function renderDiscussionPage(post) {
    const pTag = PRIMARY_TAGS[post.category];
    const isOwner = post.author.toLowerCase() === state.user.toLowerCase();
    const comments = Array.isArray(post.comments) ? post.comments : [];
    const totalPosts = 1 + comments.length;
    state.scrubberTotal = totalPosts;

    el.discussionHero.innerHTML = `
      <div class="disc-hero-inner">
        <div class="disc-hero-badges">
          ${pTag ? `<button type="button" class="tag-pill" data-cat="${pTag.slug}" data-action="hero-cat">${escapeHtml(pTag.name)}</button>` : ""}
          ${(post.tags || []).map((t) => `<button type="button" class="tag-pill secondary" data-tag="${escapeHtml(t)}" data-action="hero-tag">#${escapeHtml(t)}</button>`).join("")}
          ${post.isSticky ? `<span class="tag-pill">Pinned</span>` : ""}
          ${post.isLocked ? `<span class="tag-pill">Locked</span>` : ""}
        </div>
        <h1 class="disc-hero-title">${escapeHtml(post.title)}</h1>
        <div class="disc-hero-meta">Started by <strong>${escapeHtml(post.author)}</strong> · ${relativeTime(post.createdAt)} · ${totalPosts} ${totalPosts === 1 ? "post" : "posts"}</div>
      </div>
    `;

    // Right sidebar controls
    el.discussionControls.innerHTML = `
      <button type="button" class="btn btn-primary btn-block" id="disc-reply-btn" ${post.isLocked ? "disabled" : ""}>
        ${post.isLocked ? "Discussion Locked" : "Reply"}
      </button>
      <button type="button" class="btn btn-secondary btn-block${post.hasBookmarked ? " active" : ""}" id="disc-follow-btn">
        ${post.hasBookmarked ? "Following" : "Follow"}
      </button>
      <div class="mod-row">
        <button type="button" class="btn btn-secondary" id="disc-sticky-btn">${post.isSticky ? "Unpin" : "Pin"}</button>
        <button type="button" class="btn btn-secondary" id="disc-lock-btn">${post.isLocked ? "Unlock" : "Lock"}</button>
      </div>
      ${
        isOwner
          ? `<div class="mod-row">
               <button type="button" class="btn btn-secondary" id="disc-edit-btn">Edit</button>
               <button type="button" class="btn btn-secondary" id="disc-delete-btn">Delete</button>
             </div>`
          : ""
      }
    `;

    const metaEntries = Object.entries(post.meta || {}).filter(([, v]) => v);
    const metaGrid = metaEntries.length
      ? `<div class="meta-grid-view">${metaEntries.map(([k, v]) => `<div class="meta-item"><span class="meta-key">${escapeHtml(k)}</span><span class="meta-val">${escapeHtml(v)}</span></div>`).join("")}</div>`
      : "";

    const linksHtml = (post.links || []).length
      ? `<div class="links-stack">${post.links.map((l) => `<a class="resource-card" href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer"><div class="resource-card-main"><span class="resource-card-label">${escapeHtml(l.label || l.platform)}</span><span class="resource-card-platform">${escapeHtml(l.platform)}</span></div>${icoExt}</a>`).join("")}</div>`
      : "";

    const opHtml = `
      <article class="stream-post" data-stream-index="0" data-stream-date="${escapeHtml(post.createdAt)}">
        <div class="avatar-circle">${escapeHtml((post.author || "?").slice(0, 1))}</div>
        <div class="stream-body-col">
          <div class="stream-head">
            <span class="stream-author">${escapeHtml(post.author)}</span>
            <span>${relativeTime(post.createdAt)}</span>
            <span class="stream-num">#1</span>
          </div>
          ${post.cover ? `<img src="${escapeHtml(post.cover.url)}" alt="${escapeHtml(post.title)}" class="stream-cover" data-action="lightbox" data-src="${escapeHtml(post.cover.url)}" />` : ""}
          ${renderMiniPlayer(post)}
          <div class="markdown-body">${renderMarkdown(post.description, { audioPostId: post.audio ? post.id : null })}</div>
          ${metaGrid}
          ${linksHtml}
          <div class="stream-actions">
            ${post.audio ? `<a class="stream-act" href="/api/download/${encodeURIComponent(post.audio.filename)}" download>Download .mp3</a>` : ""}
            <button type="button" class="stream-act${post.hasUpvoted ? " active" : ""}" data-action="like-op">${post.hasUpvoted ? "Liked" : "Like"} (${post.upvotes || 0})</button>
            ${!post.isLocked ? `<button type="button" class="stream-act" data-action="reply-to" data-author="${escapeHtml(post.author)}" data-cid="">Reply</button>` : ""}
          </div>
        </div>
      </article>
    `;

    const repliesHtml = comments
      .map((c, idx) => {
        const own = c.author.toLowerCase() === state.user.toLowerCase();
        const tsPill = post.audio && c.timestamp !== null && c.timestamp !== undefined
          ? `<button type="button" class="timestamp-pill" data-action="jump-time" data-id="${escapeHtml(post.id)}" data-sec="${c.timestamp}">@${formatTime(c.timestamp)}</button>`
          : "";
        return `
          <article class="stream-post" data-stream-index="${idx + 1}" data-stream-date="${escapeHtml(c.createdAt)}">
            <div class="avatar-circle">${escapeHtml((c.author || "?").slice(0, 1))}</div>
            <div class="stream-body-col">
              <div class="stream-head">
                <span class="stream-author">${escapeHtml(c.author)}</span>
                ${tsPill}
                <span>${relativeTime(c.createdAt)}</span>
                <span class="stream-num">#${idx + 2}</span>
              </div>
              <div class="markdown-body">${renderMarkdown(c.body, { audioPostId: post.audio ? post.id : null })}</div>
              <div class="stream-actions">
                <button type="button" class="stream-act${c.hasLiked ? " active" : ""}" data-action="like-reply" data-cid="${escapeHtml(c.id)}">${c.hasLiked ? "Liked" : "Like"}${c.likeCount ? ` (${c.likeCount})` : ""}</button>
                ${!post.isLocked ? `<button type="button" class="stream-act" data-action="reply-to" data-author="${escapeHtml(c.author)}" data-cid="${escapeHtml(c.id)}">Reply</button>` : ""}
                ${own ? `<button type="button" class="stream-act" data-action="delete-reply" data-cid="${escapeHtml(c.id)}">Delete</button>` : ""}
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    const footerPrompt = post.isLocked
      ? `<div class="locked-banner">This discussion is locked. Unlock it from the sidebar to add new replies.</div>`
      : `<div class="reply-placeholder">
           <div class="avatar-circle">${escapeHtml(state.user.slice(0, 1))}</div>
           <button type="button" class="reply-placeholder-btn" id="stream-reply-prompt">Write a reply…</button>
         </div>`;

    el.postStream.innerHTML = opHtml + repliesHtml + footerPrompt;

    // Bind sidebar controls
    $("#disc-reply-btn")?.addEventListener("click", () => { if (!post.isLocked) openReplyComposer(); });
    $("#stream-reply-prompt")?.addEventListener("click", () => openReplyComposer());
    $("#disc-follow-btn")?.addEventListener("click", () => toggleBookmark(post.id));
    $("#disc-sticky-btn")?.addEventListener("click", () => toggleSticky(post.id));
    $("#disc-lock-btn")?.addEventListener("click", () => toggleLock(post.id));
    $("#disc-edit-btn")?.addEventListener("click", () => openDiscussionComposer(post));
    $("#disc-delete-btn")?.addEventListener("click", () => deleteDiscussion(post.id));

    updateScrubber(0);
    syncAudioUI();
  }

  // Signature Flarum Scrubber logic
  function updateScrubber(index) {
    const total = Math.max(1, state.scrubberTotal);
    const clamped = Math.max(0, Math.min(total - 1, index));
    state.scrubberIndex = clamped;
    const posts = $$(".stream-post", el.postStream);
    const activeNode = posts[clamped];
    const ratio = total > 1 ? clamped / (total - 1) : 0;
    const maxTop = Math.max(0, el.scrubberTrack.clientHeight - 36);
    el.scrubberScrollbar.style.top = `${Math.round(ratio * maxTop)}px`;
    el.scrubberTrack.setAttribute("aria-valuemax", String(total));
    el.scrubberTrack.setAttribute("aria-valuenow", String(clamped + 1));
    el.scrubberCount.textContent = `${clamped + 1} of ${total} ${total === 1 ? "post" : "posts"}`;
    el.scrubberDate.textContent = activeNode?.dataset.streamDate ? shortDate(activeNode.dataset.streamDate) : "—";
  }

  function scrollToStreamIndex(index) {
    const posts = $$(".stream-post", el.postStream);
    if (!posts[index]) return;
    posts[index].scrollIntoView({ behavior: "smooth", block: "start" });
    updateScrubber(index);
  }

  function handleScrubberPointer(clientY) {
    const rect = el.scrubberTrack.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const idx = Math.round(ratio * Math.max(0, state.scrubberTotal - 1));
    scrollToStreamIndex(idx);
  }

  el.scrubberTrack.addEventListener("mousedown", (e) => {
    state.draggingScrubber = true;
    handleScrubberPointer(e.clientY);
  });
  window.addEventListener("mousemove", (e) => {
    if (state.draggingScrubber) handleScrubberPointer(e.clientY);
  });
  window.addEventListener("mouseup", () => { state.draggingScrubber = false; });
  el.scrubberFirstBtn.addEventListener("click", () => scrollToStreamIndex(0));
  el.scrubberLastBtn.addEventListener("click", () => scrollToStreamIndex(state.scrubberTotal - 1));

  window.addEventListener("scroll", () => {
    if (state.route !== "discussion" || state.draggingScrubber) return;
    const posts = $$(".stream-post", el.postStream);
    if (!posts.length) return;
    const targetY = 180;
    let current = 0;
    posts.forEach((p, idx) => {
      if (p.getBoundingClientRect().top <= targetY) current = idx;
    });
    if (current !== state.scrubberIndex) updateScrubber(current);
  }, { passive: true });

  // Actions
  async function toggleUpvote(postId) {
    try {
      const data = await api(`/api/posts/${postId}/upvote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: state.user }),
      });
      if (state.activeDiscussion?.id === postId) {
        state.activeDiscussion.upvotes = data.upvotes;
        state.activeDiscussion.hasUpvoted = data.hasUpvoted;
        renderDiscussionPage(state.activeDiscussion);
      }
      loadNotifications();
    } catch (err) { toast(err.message); }
  }

  async function toggleBookmark(postId) {
    try {
      const data = await api(`/api/posts/${postId}/bookmark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: state.user }),
      });
      if (state.activeDiscussion?.id === postId) {
        state.activeDiscussion.hasBookmarked = data.hasBookmarked;
        renderDiscussionPage(state.activeDiscussion);
      }
      toast(data.hasBookmarked ? "Following discussion" : "Unfollowed discussion");
    } catch (err) { toast(err.message); }
  }

  async function toggleSticky(postId) {
    try {
      const data = await api(`/api/posts/${postId}/sticky`, { method: "POST" });
      if (state.activeDiscussion?.id === postId) {
        state.activeDiscussion.isSticky = data.isSticky;
        renderDiscussionPage(state.activeDiscussion);
      }
      toast(data.isSticky ? "Discussion pinned" : "Discussion unpinned");
    } catch (err) { toast(err.message); }
  }

  async function toggleLock(postId) {
    try {
      const data = await api(`/api/posts/${postId}/lock`, { method: "POST" });
      if (state.activeDiscussion?.id === postId) {
        state.activeDiscussion.isLocked = data.isLocked;
        renderDiscussionPage(state.activeDiscussion);
      }
      toast(data.isLocked ? "Discussion locked" : "Discussion unlocked");
    } catch (err) { toast(err.message); }
  }

  async function deleteDiscussion(postId) {
    if (!window.confirm("Delete this discussion permanently?")) return;
    try {
      await api(`/api/posts/${postId}?user=${encodeURIComponent(state.user)}`, { method: "DELETE" });
      if (state.playingPostId === postId) el.dockClose.click();
      toast("Discussion deleted");
      window.location.hash = "#/";
    } catch (err) { toast(err.message); }
  }

  // Audio playback engine
  function syncAudioUI() {
    const activePost = state.playingPostId ? findPost(state.playingPostId) : null;
    const cur = el.globalAudio.currentTime || 0;
    const dur = Number.isFinite(el.globalAudio.duration) ? el.globalAudio.duration : activePost?.audio?.duration || 0;
    const pct = dur > 0 ? cur / dur : 0;

    if (state.playingPostId) {
      el.audioDock.hidden = false;
      document.body.classList.add("has-dock");
      el.audioDock.classList.toggle("playing", state.isPlaying);
      el.dockCurrent.textContent = formatTime(cur);
      el.dockDuration.textContent = formatTime(dur);
      el.dockSeek.value = String(pct * 100);
    } else {
      el.audioDock.hidden = true;
      document.body.classList.remove("has-dock");
    }

    for (const player of $$(".mini-player")) {
      const pid = player.dataset.audioPost;
      const active = pid === state.playingPostId;
      player.classList.toggle("playing", active && state.isPlaying);
      const bars = $$(".wave-bar", player);
      bars.forEach((b, idx) => b.classList.toggle("played", active && idx / bars.length <= pct));
      const tEl = $(`[data-time-post="${pid}"]`, player);
      if (tEl) tEl.textContent = active ? `${formatTime(cur)} / ${formatTime(dur)}` : `0:00 / ${formatTime(findPost(pid)?.audio?.duration || 0)}`;
    }
    for (const btn of $$(".disc-media-btn")) {
      const active = btn.dataset.id === state.playingPostId && state.isPlaying;
      btn.classList.toggle("playing", active);
      const p = findPost(btn.dataset.id);
      btn.textContent = `${active ? "❚❚" : "▶"} .mp3${p?.audio?.duration ? ` · ${formatTime(p.audio.duration)}` : ""}`;
    }
  }

  function playPostAudio(postId, seekSec = null) {
    const post = findPost(postId);
    if (!post?.audio?.url) return;
    if (state.playingPostId !== postId) {
      state.playingPostId = postId;
      el.globalAudio.src = post.audio.url;
      el.dockTitle.textContent = post.title;
      el.dockAuthor.textContent = post.author;
      el.dockDownload.href = `/api/download/${encodeURIComponent(post.audio.filename)}`;
      if (seekSec !== null) {
        el.globalAudio.addEventListener("loadedmetadata", () => {
          el.globalAudio.currentTime = Math.min(seekSec, el.globalAudio.duration || seekSec);
        }, { once: true });
      }
      el.globalAudio.play().catch(() => {});
    } else if (seekSec !== null) {
      el.globalAudio.currentTime = Math.min(seekSec, el.globalAudio.duration || seekSec);
      el.globalAudio.play().catch(() => {});
    } else if (el.globalAudio.paused) {
      el.globalAudio.play().catch(() => {});
    } else {
      el.globalAudio.pause();
    }
    syncAudioUI();
  }

  el.globalAudio.addEventListener("play", () => { state.isPlaying = true; syncAudioUI(); });
  el.globalAudio.addEventListener("pause", () => { state.isPlaying = false; syncAudioUI(); });
  el.globalAudio.addEventListener("timeupdate", syncAudioUI);
  el.globalAudio.addEventListener("loadedmetadata", syncAudioUI);
  el.globalAudio.addEventListener("ended", () => { state.isPlaying = false; syncAudioUI(); });

  el.dockPlay.addEventListener("click", () => {
    if (!state.playingPostId) return;
    if (el.globalAudio.paused) el.globalAudio.play().catch(() => {});
    else el.globalAudio.pause();
  });
  el.dockPrev.addEventListener("click", () => stepQueue(-1));
  el.dockNext.addEventListener("click", () => stepQueue(1));
  function stepQueue(dir) {
    const list = state.posts.filter((p) => p.audio?.url);
    if (!list.length) return;
    const idx = list.findIndex((p) => p.id === state.playingPostId);
    playPostAudio(list[(idx + dir + list.length) % list.length].id, 0);
  }
  el.dockSeek.addEventListener("input", () => {
    if (Number.isFinite(el.globalAudio.duration)) {
      el.globalAudio.currentTime = (Number(el.dockSeek.value) / 100) * el.globalAudio.duration;
      syncAudioUI();
    }
  });
  el.dockOpenPost.addEventListener("click", () => {
    if (state.playingPostId) window.location.hash = `#/d/${state.playingPostId}`;
  });
  el.dockClose.addEventListener("click", () => {
    el.globalAudio.pause();
    el.globalAudio.src = "";
    state.playingPostId = null;
    state.isPlaying = false;
    syncAudioUI();
  });

  // Flarum Bottom Slide-Up Composer
  function setEditorMode(mode) {
    const preview = mode === "preview";
    el.composerTextarea.hidden = preview;
    el.composerPreview.hidden = !preview;
    for (const tab of $$(".mode-tab")) tab.classList.toggle("active", tab.dataset.mode === mode);
    if (preview) {
      el.composerPreview.innerHTML = renderMarkdown(el.composerTextarea.value || "*Nothing to preview yet.*", {
        audioPostId: state.composerMode === "reply" && state.activeDiscussion?.audio ? state.activeDiscussion.id : null,
      });
    }
  }

  function renderMetaFields(cat, existing = {}) {
    const defs = {
      "sample-pack": [
        ["bpm", "BPM", "e.g. 92"],
        ["genre", "Genre", "Lo-Fi / Boom Bap"],
        ["format", "Format / Size", "WAV · 24-bit · 250 MB"],
        ["license", "License", "Free / Royalty-Free"],
      ],
      "music-demo": [
        ["bpm", "BPM", "e.g. 84"],
        ["key", "Key", "F min"],
        ["genre", "Genre", "Chillhop / House"],
        ["stage", "Stage", "WIP / Feedback / Master"],
      ],
      software: [
        ["type", "Type", "Plugin / Preset / Script"],
        ["version", "Version", "v1.4.0"],
        ["platform", "Platform", "macOS · Win (VST3)"],
        ["license", "License", "Free / Open Source"],
      ],
    }[cat];
    el.metaFields.innerHTML = defs
      .map(
        ([k, lbl, ph]) => `<div class="field"><label class="field-label" for="meta-${k}">${lbl} <span class="optional">(opt.)</span></label><input id="meta-${k}" data-meta-key="${k}" class="input" placeholder="${escapeHtml(ph)}" value="${escapeHtml(existing[k] || "")}" maxlength="60" /></div>`
      )
      .join("");
  }

  function addLinkRow(label = "", url = "") {
    const row = document.createElement("div");
    row.className = "link-row";
    row.innerHTML = `
      <input type="text" class="input link-label-input" placeholder="Label" value="${escapeHtml(label)}" maxlength="80" />
      <input type="url" class="input link-url-input" placeholder="https://drive.google.com/…" value="${escapeHtml(url)}" />
      <button type="button" class="icon-btn remove-link-btn" aria-label="Remove link">×</button>
    `;
    row.querySelector(".remove-link-btn").addEventListener("click", () => row.remove());
    el.linksContainer.appendChild(row);
  }

  function updateDropzoneUI() {
    el.audioEmpty.hidden = Boolean(state.draftAudio);
    el.audioFilled.hidden = !state.draftAudio;
    if (state.draftAudio) {
      el.audioFileName.textContent = state.draftAudio.originalName;
      if (el.composerAudioPreview.getAttribute("src") !== state.draftAudio.url) el.composerAudioPreview.src = state.draftAudio.url;
    } else {
      el.composerAudioPreview.pause();
      el.composerAudioPreview.removeAttribute("src");
    }

    el.imageEmpty.hidden = Boolean(state.draftCover);
    el.imageFilled.hidden = !state.draftCover;
    if (state.draftCover) {
      el.imageFileName.textContent = state.draftCover.originalName;
      el.composerImagePreview.src = state.draftCover.url;
    } else {
      el.composerImagePreview.removeAttribute("src");
    }
  }

  function showUploadError(msg) {
    el.uploadError.hidden = !msg;
    el.uploadError.textContent = msg || "";
  }

  async function handleFileUpload(file, kind) {
    showUploadError("");
    if (!file) return;
    const ext = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : "";
    if (kind === "audio") {
      if (ext !== ".mp3") return showUploadError(`Direct audio uploads accept .mp3 only (got "${ext || "unknown"}"). Share WAV/ZIP files via External Links.`);
      if (file.size > MAX_AUDIO_BYTES) return showUploadError("Audio file exceeds 25 MB limit.");
    } else {
      if (!IMAGE_EXTS.includes(ext)) return showUploadError(`Direct image uploads accept JPG, PNG, WebP, or GIF only (got "${ext || "unknown"}").`);
      if (file.size > MAX_IMAGE_BYTES) return showUploadError("Image exceeds 5 MB limit.");
    }

    const fd = new FormData();
    fd.append(kind, file);
    state.uploadingCount += 1;
    el.composerSubmitBtn.disabled = true;
    try {
      const data = await api("/api/upload", { method: "POST", body: fd });
      if (kind === "audio" && data.audio) { state.draftAudio = data.audio; toast("Audio preview uploaded"); }
      if (kind === "image" && data.image) { state.draftCover = data.image; toast("Cover image uploaded"); }
      updateDropzoneUI();
    } catch (err) {
      showUploadError(err.message);
    } finally {
      state.uploadingCount = Math.max(0, state.uploadingCount - 1);
      el.composerSubmitBtn.disabled = state.uploadingCount > 0;
    }
  }

  function wireDropzone(zone, input, kind) {
    zone.addEventListener("click", (e) => {
      if (e.target.closest("button") || e.target.closest("audio")) return;
      input.click();
    });
    input.addEventListener("change", () => {
      const f = input.files?.[0];
      input.value = "";
      handleFileUpload(f, kind);
    });
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("dragover"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("dragover");
      handleFileUpload(e.dataTransfer?.files?.[0], kind);
    });
  }
  wireDropzone(el.audioDropzone, el.audioInput, "audio");
  wireDropzone(el.imageDropzone, el.imageInput, "image");
  el.composerAudioPreview.addEventListener("loadedmetadata", () => {
    if (state.draftAudio && Number.isFinite(el.composerAudioPreview.duration)) {
      state.draftAudio.duration = Number(el.composerAudioPreview.duration.toFixed(2));
    }
  });
  el.audioRemoveBtn.addEventListener("click", (e) => { e.stopPropagation(); state.draftAudio = null; updateDropzoneUI(); });
  el.imageRemoveBtn.addEventListener("click", (e) => { e.stopPropagation(); state.draftCover = null; updateDropzoneUI(); });

  function openDiscussionComposer(postToEdit = null) {
    state.composerMode = postToEdit ? "edit" : "discussion";
    state.replyParentId = null;
    state.pinnedTimestamp = null;
    el.composerHeading.textContent = postToEdit ? `Edit: ${postToEdit.title}` : "Start a Discussion";
    el.composerSubmitBtn.textContent = postToEdit ? "Save Changes" : "Post Discussion";
    el.composerDiscussionFields.hidden = false;
    el.composerExtras.hidden = false;
    el.composerPinTimeBtn.hidden = true;
    el.composerError.hidden = true;
    showUploadError("");

    const cat = postToEdit ? postToEdit.category : state.category !== "all" ? state.category : "sample-pack";
    state.composerCategory = cat;
    for (const b of $$(".seg-btn", el.categoryPicker)) b.classList.toggle("active", b.dataset.cat === cat);
    el.postTitle.value = postToEdit?.title || "";
    el.composerTextarea.value = postToEdit?.description || "";
    el.postTags.value = (postToEdit?.tags || []).join(", ");
    renderMetaFields(cat, postToEdit?.meta || {});

    el.linksContainer.innerHTML = "";
    if (postToEdit?.links?.length) postToEdit.links.forEach((l) => addLinkRow(l.label, l.url));
    else addLinkRow("", "");

    state.draftAudio = postToEdit?.audio ? { ...postToEdit.audio } : null;
    state.draftCover = postToEdit?.cover ? { ...postToEdit.cover } : null;
    updateDropzoneUI();
    setEditorMode("write");

    el.composer.hidden = false;
    el.composer.classList.remove("minimized");
    document.body.classList.add("has-composer");
    setTimeout(() => (postToEdit ? el.composerTextarea : el.postTitle).focus(), 30);
  }

  function openReplyComposer(mentionAuthor = "", parentId = null) {
    if (!state.activeDiscussion || state.activeDiscussion.isLocked) return;
    state.composerMode = "reply";
    state.replyParentId = parentId || null;
    state.pinnedTimestamp = null;
    el.composerHeading.textContent = `Reply to: ${state.activeDiscussion.title}`;
    el.composerSubmitBtn.textContent = "Post Reply";
    el.composerDiscussionFields.hidden = true;
    el.composerExtras.hidden = true;
    el.composerPinTimeBtn.hidden = !state.activeDiscussion.audio;
    el.composerPinTimeBtn.classList.remove("active");
    el.composerPinTimeBtn.textContent = "Pin time";
    el.composerError.hidden = true;

    el.composerTextarea.value = mentionAuthor ? `@${mentionAuthor} ` : "";
    setEditorMode("write");
    el.composer.hidden = false;
    el.composer.classList.remove("minimized");
    document.body.classList.add("has-composer");
    setTimeout(() => el.composerTextarea.focus(), 30);
  }

  function closeComposer() {
    el.composer.hidden = true;
    el.composer.classList.remove("minimized", "expanded");
    document.body.classList.remove("has-composer");
    el.composerAudioPreview.pause();
  }

  el.composerMinBtn.addEventListener("click", () => {
    el.composer.classList.toggle("minimized");
    el.composer.classList.remove("expanded");
  });
  el.composerExpandBtn.addEventListener("click", () => {
    el.composer.classList.toggle("expanded");
    el.composer.classList.remove("minimized");
  });
  el.composerCloseBtn.addEventListener("click", closeComposer);
  el.composerCancelBtn.addEventListener("click", closeComposer);
  el.composerPinTimeBtn.addEventListener("click", () => {
    if (state.pinnedTimestamp !== null) {
      state.pinnedTimestamp = null;
      el.composerPinTimeBtn.classList.remove("active");
      el.composerPinTimeBtn.textContent = "Pin time";
    } else {
      const sec = state.playingPostId === state.activeDiscussionId ? Math.floor(el.globalAudio.currentTime || 0) : 0;
      state.pinnedTimestamp = sec;
      el.composerPinTimeBtn.classList.add("active");
      el.composerPinTimeBtn.textContent = `Pinned @ ${formatTime(sec)} ×`;
    }
  });

  // Markdown toolbar actions
  $$("[data-md]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ta = el.composerTextarea;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const sel = ta.value.slice(start, end) || "text";
      const map = {
        bold: `**${sel}**`,
        italic: `*${sel}*`,
        quote: `\n> ${sel}\n`,
        code: `\`${sel}\``,
        link: `[${sel}](https://)`,
      };
      ta.setRangeText(map[btn.dataset.md], start, end, "end");
      ta.focus();
    });
  });
  $$(".mode-tab").forEach((t) => t.addEventListener("click", () => setEditorMode(t.dataset.mode)));

  el.categoryPicker.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    state.composerCategory = btn.dataset.cat;
    for (const b of $$(".seg-btn", el.categoryPicker)) b.classList.toggle("active", b === btn);
    renderMetaFields(state.composerCategory);
  });
  el.addLinkBtn.addEventListener("click", () => addLinkRow("", ""));

  el.composerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.composerError.hidden = true;
    const text = el.composerTextarea.value.trim();

    try {
      el.composerSubmitBtn.disabled = true;
      if (state.composerMode === "reply" && state.activeDiscussionId) {
        await api(`/api/posts/${state.activeDiscussionId}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            author: state.user,
            body: text,
            timestamp: state.pinnedTimestamp,
            parentId: state.replyParentId,
          }),
        });
        closeComposer();
        await loadDiscussion(state.activeDiscussionId);
        loadNotifications();
        toast("Reply posted");
        return;
      }

      const meta = {};
      for (const inp of $$("[data-meta-key]", el.metaFields)) {
        if (inp.value.trim()) meta[inp.dataset.metaKey] = inp.value.trim();
      }
      const links = $$(".link-row", el.linksContainer)
        .map((row) => ({
          label: $(".link-label-input", row).value.trim(),
          url: $(".link-url-input", row).value.trim(),
        }))
        .filter((l) => l.url);
      const tags = el.postTags.value.split(",").map((s) => s.trim()).filter(Boolean);

      const payload = {
        category: state.composerCategory,
        title: el.postTitle.value.trim(),
        description: text,
        author: state.user,
        user: state.user,
        meta,
        links,
        tags,
        audio: state.draftAudio,
        cover: state.draftCover,
      };

      const res = state.composerMode === "edit" && state.activeDiscussionId
        ? await api(`/api/posts/${state.activeDiscussionId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await api("/api/posts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });

      closeComposer();
      toast(state.composerMode === "edit" ? "Discussion updated" : "Discussion posted");
      if (res.post?.id) window.location.hash = `#/d/${res.post.id}`;
      else fetchDiscussions();
    } catch (err) {
      el.composerError.hidden = false;
      el.composerError.textContent = err.message;
    } finally {
      el.composerSubmitBtn.disabled = false;
    }
  });

  // Event delegation
  el.discussionList.addEventListener("click", (e) => {
    const act = e.target.closest("[data-action]");
    if (!act) return;
    if (act.dataset.action === "open") window.location.hash = `#/d/${act.dataset.id}`;
    else if (act.dataset.action === "quick-play") playPostAudio(act.dataset.id);
    else if (act.dataset.action === "filter-cat") { state.category = act.dataset.cat; state.view = "all"; fetchDiscussions(); }
    else if (act.dataset.action === "filter-tag") { state.tag = act.dataset.tag; fetchDiscussions(); }
  });

  el.tagTiles.addEventListener("click", (e) => {
    const tile = e.target.closest(".tag-tile");
    if (!tile) return;
    state.view = "all";
    state.category = tile.dataset.slug;
    state.tag = "";
    window.location.hash = "#/";
  });
  el.secondaryTagsCloud.addEventListener("click", (e) => {
    const chip = e.target.closest(".mini-tag");
    if (!chip) return;
    state.view = "all";
    state.category = "all";
    state.tag = chip.dataset.tag;
    window.location.hash = "#/";
  });

  el.discussionHero.addEventListener("click", (e) => {
    const act = e.target.closest("[data-action]");
    if (!act) return;
    if (act.dataset.action === "hero-cat") {
      state.view = "all"; state.category = act.dataset.cat; state.tag = ""; window.location.hash = "#/";
    } else if (act.dataset.action === "hero-tag") {
      state.view = "all"; state.category = "all"; state.tag = act.dataset.tag; window.location.hash = "#/";
    }
  });

  el.postStream.addEventListener("click", async (e) => {
    const wave = e.target.closest('[data-action="seek"]');
    if (wave) {
      const pid = wave.dataset.id;
      const rect = wave.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const dur = state.playingPostId === pid && Number.isFinite(el.globalAudio.duration) ? el.globalAudio.duration : state.activeDiscussion?.audio?.duration || 0;
      if (dur > 0) playPostAudio(pid, ratio * dur);
      else playPostAudio(pid);
      return;
    }
    const act = e.target.closest("[data-action]");
    if (!act) return;
    const type = act.dataset.action;
    if (type === "play") playPostAudio(act.dataset.id);
    else if (type === "jump-time") playPostAudio(act.dataset.id, Number(act.dataset.sec));
    else if (type === "lightbox") { el.lightboxImg.src = act.dataset.src; el.lightbox.hidden = false; }
    else if (type === "like-op") toggleUpvote(state.activeDiscussionId);
    else if (type === "reply-to") openReplyComposer(act.dataset.author, act.dataset.cid);
    else if (type === "like-reply") {
      try {
        await api(`/api/posts/${state.activeDiscussionId}/comments/${act.dataset.cid}/like`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user: state.user }),
        });
        loadDiscussion(state.activeDiscussionId);
        loadNotifications();
      } catch (err) { toast(err.message); }
    } else if (type === "delete-reply") {
      try {
        await api(`/api/posts/${state.activeDiscussionId}/comments/${act.dataset.cid}?user=${encodeURIComponent(state.user)}`, { method: "DELETE" });
        loadDiscussion(state.activeDiscussionId);
        toast("Reply deleted");
      } catch (err) { toast(err.message); }
    }
  });

  // Header & Index controls
  el.headerBackBtn.addEventListener("click", () => { window.location.hash = "#/"; });
  el.heroCloseBtn.addEventListener("click", () => {
    state.heroDismissed = true;
    saveStorage("ephoria_hero_dismissed", "1");
    el.welcomeHero.hidden = true;
  });
  el.newDiscussionBtn.addEventListener("click", () => openDiscussionComposer());
  el.primaryNav.addEventListener("click", (e) => {
    const b = e.target.closest(".side-item");
    if (!b) return;
    if (b.dataset.view === "tags") { window.location.hash = "#/tags"; return; }
    state.view = b.dataset.view;
    state.category = "all";
    if (state.route !== "index") window.location.hash = "#/";
    else fetchDiscussions();
  });
  el.categoryNav.addEventListener("click", (e) => {
    const b = e.target.closest(".side-item");
    if (!b) return;
    state.view = "all";
    state.category = state.category === b.dataset.cat ? "all" : b.dataset.cat;
    if (state.route !== "index") window.location.hash = "#/";
    else fetchDiscussions();
  });
  el.sideTags.addEventListener("click", (e) => {
    const t = e.target.closest(".mini-tag");
    if (!t) return;
    state.tag = state.tag === t.dataset.tag ? "" : t.dataset.tag;
    fetchDiscussions();
  });
  el.activeFilters.addEventListener("click", (e) => {
    const clr = e.target.closest("[data-clear]");
    if (!clr) return;
    if (clr.dataset.clear === "tag") state.tag = "";
    if (clr.dataset.clear === "q") { state.q = ""; el.searchInput.value = ""; }
    fetchDiscussions();
  });
  el.sortSelect.addEventListener("change", () => { state.sort = el.sortSelect.value; fetchDiscussions(); });
  el.markReadBtn.addEventListener("click", markAllRead);
  el.refreshBtn.addEventListener("click", () => { fetchDiscussions(); toast("Refreshed"); });
  el.emptyResetBtn.addEventListener("click", () => {
    state.view = "all"; state.category = "all"; state.tag = ""; state.q = ""; el.searchInput.value = "";
    fetchDiscussions();
  });

  let searchTimer = null;
  el.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = el.searchInput.value;
      if (state.route !== "index") window.location.hash = "#/";
      else fetchDiscussions();
    }, 180);
  });

  el.themeToggle.addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));

  // Notifications dropdown
  el.notifBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const next = el.notifDropdown.hidden;
    el.notifDropdown.hidden = !next;
    el.notifBtn.setAttribute("aria-expanded", String(next));
    if (next) loadNotifications();
  });
  el.notifReadAllBtn.addEventListener("click", async () => {
    await api("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: state.user }),
    });
    loadNotifications();
  });
  el.notifList.addEventListener("click", async (e) => {
    const item = e.target.closest(".notif-item");
    if (!item) return;
    await api("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.dataset.nid }),
    });
    el.notifDropdown.hidden = true;
    loadNotifications();
    window.location.hash = `#/d/${item.dataset.pid}`;
  });
  document.addEventListener("click", (e) => {
    if (!el.notifDropdown.hidden && !e.target.closest(".notif-wrap")) {
      el.notifDropdown.hidden = true;
      el.notifBtn.setAttribute("aria-expanded", "false");
    }
  });

  // Profile modal
  el.profileBtn.addEventListener("click", () => {
    el.handleInput.value = state.user;
    el.profileBackdrop.hidden = false;
    setTimeout(() => el.handleInput.select(), 30);
  });
  const closeProfile = () => { el.profileBackdrop.hidden = true; };
  el.profileCloseBtn.addEventListener("click", closeProfile);
  el.profileCancelBtn.addEventListener("click", closeProfile);
  el.profileBackdrop.addEventListener("click", (e) => { if (e.target === el.profileBackdrop) closeProfile(); });
  el.profileForm.addEventListener("submit", (e) => {
    e.preventDefault();
    applyUser(el.handleInput.value);
    closeProfile();
    loadNotifications();
    handleHash();
    toast(`Active handle: ${state.user}`);
  });

  // Lightbox
  el.lightboxClose.addEventListener("click", () => { el.lightbox.hidden = true; });
  el.lightbox.addEventListener("click", (e) => { if (e.target === el.lightbox) el.lightbox.hidden = true; });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const typing = ["input", "textarea", "select"].includes((e.target.tagName || "").toLowerCase());
    if (e.key === "Escape") {
      if (!el.lightbox.hidden) el.lightbox.hidden = true;
      else if (!el.profileBackdrop.hidden) closeProfile();
      else if (!el.notifDropdown.hidden) el.notifDropdown.hidden = true;
      else if (!el.composer.hidden) closeComposer();
      return;
    }
    if (typing) return;
    if (e.key === "/") { e.preventDefault(); el.searchInput.focus(); }
    else if ((e.key.toLowerCase() === "c" || e.key.toLowerCase() === "n") && el.composer.hidden) {
      e.preventDefault();
      if (state.route === "discussion" && state.activeDiscussion && !state.activeDiscussion.isLocked) openReplyComposer();
      else openDiscussionComposer();
    } else if (e.code === "Space" && state.playingPostId) {
      e.preventDefault();
      el.dockPlay.click();
    }
  });

  // Boot
  applyTheme(state.theme);
  applyUser(state.user);
  loadNotifications();
  handleHash();
})();
