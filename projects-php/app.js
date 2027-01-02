/* Hallmark · macrostructure: untitled-listening-page · theme: monolith-paper / carbon-pressing · genre: modern-minimal */
(() => {
  "use strict";

  const IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
  const MAX_IMG = 5 * 1024 * 1024;
  const MAX_MP3 = 25 * 1024 * 1024;

  const state = {
    account: null, // server-verified account { id, handle, email, createdAt }
    user: "",      // convenience copy of account.handle ("" when signed out)
    theme: load("ephoria_proj_theme", "light"),
    view: "all",
    sort: "latest",
    feedQuery: "",
    feedFilter: "all",
    feedLayout: load("ephoria_feed_layout", "cards") === "list" ? "list" : "cards",
    followModalMode: "followers",
    projects: [],
    featuredIds: [],
    potdProjectId: null,
    dailyProject: null,
    counts: { all: 0, following: 0, mine: 0, public: 0 },
    activeProject: null,
    activeShareKey: "",
    activeTrackId: null,
    playingProject: null,
    playingTrackId: null,
    playingSrcUrl: "",
    queuedNextTrackId: null,
    miniClosed: false,
    pipWindow: null,
    prevVersionByTrack: {},
    isPlaying: false,
    loop: false,
    shuffle: load("ephoria_proj_shuffle", "0") === "1",
    volume: (() => { const v = Number(load("ephoria_proj_vol", "1")); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1; })(),
    muted: false,
    speed: 1,
    // Upload page (#/new) & inline project upload
    uploadQueue: [],
    upCover: null,
    projUploadOpen: false,
    projUploadQueue: [],
    verUploadOpen: false,
    verUploadDraft: null,
    verUploadLabel: "",
    // Project modal (edit)
    editingProjectId: null,
    draftCover: null,
    // Track modal (edit)
    trackModalMode: "edit", // "edit" | "version"
    targetTrackId: null,
    draftAudio: null,
    // Timestamp comment pin
    pinnedTs: null,
    // Producer profile system
    profiles: [],
    currentProfile: null,
    activeProfileHandle: null,
    activeProfileData: null,
    profileTab: "projects", // "projects" | "following"
    draftAvatar: null,
    searchTimer: null,
    // Notifications & DM chat
    notifications: [],
    unreadNotifs: 0,
    modOpenReports: 0,
    dmThreads: [],
    dmUnread: 0,
    activeDmHandle: null,
    dmMessages: [],
    dmTimer: null,
    pollTimer: null,
    // Moderation console & reporting
    modTab: "reports",
    modReportFilter: "open",
    modSearch: "",
    modData: null,
    reportDraft: null,
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  function isModUser() {
    const r = state.account?.role;
    return r === "moderator" || r === "admin";
  }

  function isAdminUser() {
    return state.account?.role === "admin";
  }

  const el = {
    audio: $("#global-audio"),
    preloadAudio: $("#preload-audio"),
    navMembersLink: $("#nav-members-link"),
    navDmLink: $("#nav-dm-link"),
    navModLink: $("#nav-mod-link"),
    dmBadge: $("#dm-badge"),
    modBadge: $("#mod-badge"),
    notifBtn: $("#notif-btn"),
    notifDot: $("#notif-dot"),
    themeToggle: $("#theme-toggle"),
    signinBtn: $("#signin-btn"),
    profileBtn: $("#profile-btn"),
    profileAvatar: $("#profile-avatar"),
    profileName: $("#profile-name"),
    newProjectBtn: $("#new-project-btn"),
    heroNewBtn: $("#hero-new-btn"),
    emptyNewBtn: $("#empty-new-btn"),
    scrollProgress: $("#scroll-progress"),
    potdSlot: $("#potd-slot"),
    feedShelves: $("#feed-shelves"),
    heroFeature: $("#hero-feature"),
    heroIndexList: $("#hero-index-list"),
    viewGallery: $("#view-gallery"),
    viewProject: $("#view-project"),
    viewMembers: $("#view-members"),
    viewProfile: $("#view-profile"),
    viewDm: $("#view-dm"),
    viewMod: $("#view-mod"),
    viewUpload: $("#view-upload"),
    modRolePill: $("#mod-role-pill"),
    modTabs: $("#mod-tabs"),
    modContent: $("#mod-content"),
    upForm: $("#upload-project-form"),
    upAudioZone: $("#up-audio-zone"),
    upAudioInput: $("#up-audio-input"),
    upQueueSummary: $("#up-queue-summary"),
    upQueueWrap: $("#up-queue-wrap"),
    upClearTracks: $("#up-clear-tracks"),
    upTrackList: $("#up-track-list"),
    upName: $("#up-name"),
    upArtist: $("#up-artist"),
    upVis: $("#up-vis"),
    upCoverZone: $("#up-cover-zone"),
    upCoverInput: $("#up-cover-input"),
    upCoverEmpty: $("#up-cover-empty"),
    upCoverFilled: $("#up-cover-filled"),
    upCoverPreview: $("#up-cover-preview"),
    upCoverName: $("#up-cover-name"),
    upCoverRemove: $("#up-cover-remove"),
    upContributors: $("#up-contributors"),
    upDesc: $("#up-desc"),
    upDl: $("#up-dl"),
    upLinksList: $("#up-links-list"),
    upAddLink: $("#up-add-link"),
    upError: $("#up-error"),
    upSubmit: $("#up-submit"),
    galleryTabs: $("#gallery-tabs"),
    feedSort: $("#feed-sort"),
    feedLayoutTabs: $("#feed-layout-tabs"),
    feedSearch: $("#feed-search"),
    feedChips: $("#feed-chips"),
    feedResultCount: $("#feed-result-count"),
    projectGrid: $("#project-grid"),
    galleryEmpty: $("#gallery-empty"),
    projectContent: $("#project-content"),
    membersSearch: $("#members-search"),
    membersList: $("#members-list"),
    profileContent: $("#profile-content"),
    followListModal: $("#follow-list-modal"),
    flmTitle: $("#flm-title"),
    flmClose: $("#flm-close"),
    flmTabs: $("#flm-tabs"),
    flmFollowersCount: $("#flm-followers-count"),
    flmFollowingCount: $("#flm-following-count"),
    flmList: $("#flm-list"),
    dmNewForm: $("#dm-new-form"),
    dmNewHandle: $("#dm-new-handle"),
    dmThreadsList: $("#dm-threads-list"),
    dmThreadHead: $("#dm-thread-head"),
    dmMessagesList: $("#dm-messages-list"),
    dmComposeForm: $("#dm-compose-form"),
    dmInput: $("#dm-input"),
    // Project modal (edit project)
    projectModal: $("#project-modal"),
    pmTitle: $("#pm-title"),
    pmClose: $("#pm-close"),
    pmCancel: $("#pm-cancel"),
    pmForm: $("#project-form"),
    pmName: $("#pm-name"),
    pmArtist: $("#pm-artist"),
    pmVis: $("#pm-vis"),
    pmContributors: $("#pm-contributors"),
    pmDesc: $("#pm-desc"),
    pmDl: $("#pm-dl"),
    pmCoverZone: $("#pm-cover-zone"),
    pmCoverInput: $("#pm-cover-input"),
    pmCoverEmpty: $("#pm-cover-empty"),
    pmCoverFilled: $("#pm-cover-filled"),
    pmCoverPreview: $("#pm-cover-preview"),
    pmCoverName: $("#pm-cover-name"),
    pmCoverRemove: $("#pm-cover-remove"),
    pmLinksField: $("#pm-links-field"),
    pmLinksList: $("#pm-links-list"),
    pmAddLink: $("#pm-add-link"),
    pmError: $("#pm-error"),
    pmSubmit: $("#pm-submit"),
    // Track modal (edit track)
    trackModal: $("#track-modal"),
    tmTitle: $("#tm-title"),
    tmClose: $("#tm-close"),
    tmCancel: $("#tm-cancel"),
    tmForm: $("#track-form"),
    tmAudioField: $("#tm-audio-field"),
    tmAudioZone: $("#tm-audio-zone"),
    tmAudioInput: $("#tm-audio-input"),
    tmAudioEmpty: $("#tm-audio-empty"),
    tmAudioFilled: $("#tm-audio-filled"),
    tmAudioName: $("#tm-audio-name"),
    tmAudioRemove: $("#tm-audio-remove"),
    tmAudioPreview: $("#tm-audio-preview"),
    tmMetaFields: $("#tm-meta-fields"),
    tmName: $("#tm-name"),
    tmBpm: $("#tm-bpm"),
    tmKey: $("#tm-key"),
    tmActiveVerField: $("#tm-active-ver-field"),
    tmActiveVer: $("#tm-active-ver"),
    tmNotesField: $("#tm-notes-field"),
    tmNotes: $("#tm-notes"),
    tmVerLabelField: $("#tm-ver-label-field"),
    tmVerLabel: $("#tm-ver-label"),
    tmError: $("#tm-error"),
    tmSubmit: $("#tm-submit"),
    // Account menu modal
    profileModal: $("#profile-modal"),
    profClose: $("#prof-close"),
    menuAvatar: $("#menu-avatar"),
    menuHandle: $("#menu-handle"),
    menuEmail: $("#menu-email"),
    profViewBtn: $("#prof-view-btn"),
    profEditBtn: $("#prof-edit-btn"),
    profSettingsBtn: $("#prof-settings-btn"),
    profModBtn: $("#prof-mod-btn"),
    profLogoutBtn: $("#prof-logout-btn"),
    // Auth modal
    authModal: $("#auth-modal"),
    authTitle: $("#auth-title"),
    authClose: $("#auth-close"),
    authTabLogin: $("#auth-tab-login"),
    authTabRegister: $("#auth-tab-register"),
    loginForm: $("#login-form"),
    loginId: $("#login-id"),
    loginPw: $("#login-pw"),
    loginError: $("#login-error"),
    authCancelLogin: $("#auth-cancel-login"),
    registerForm: $("#register-form"),
    regHandle: $("#reg-handle"),
    regEmail: $("#reg-email"),
    regDisplay: $("#reg-display"),
    regPw: $("#reg-pw"),
    regPw2: $("#reg-pw2"),
    regError: $("#reg-error"),
    authCancelReg: $("#auth-cancel-reg"),
    // Account settings modal
    acctModal: $("#account-settings-modal"),
    acctClose: $("#acct-close"),
    acctHandleMeta: $("#acct-handle-meta"),
    acctJoinedMeta: $("#acct-joined-meta"),
    acctHandleForm: $("#acct-handle-form"),
    acctHandle: $("#acct-handle"),
    acctHandleSave: $("#acct-handle-save"),
    acctHandleError: $("#acct-handle-error"),
    acctEmailForm: $("#acct-email-form"),
    acctEmail: $("#acct-email"),
    acctEmailError: $("#acct-email-error"),
    acctPwForm: $("#acct-pw-form"),
    acctCurPw: $("#acct-cur-pw"),
    acctNewPw: $("#acct-new-pw"),
    acctPwError: $("#acct-pw-error"),
    acctLogoutAllBtn: $("#acct-logout-all-btn"),
    acctSessionsList: $("#acct-sessions-list"),
    acctSessionsError: $("#acct-sessions-error"),
    acctRoleMeta: $("#acct-role-meta"),
    acctClaimForm: $("#acct-claim-form"),
    acctClaimCode: $("#acct-claim-code"),
    acctModLinkRow: $("#acct-mod-link-row"),
    acctModOpenBtn: $("#acct-mod-open-btn"),
    acctClaimError: $("#acct-claim-error"),
    acctDelToggle: $("#acct-del-toggle"),
    acctDelForm: $("#acct-del-form"),
    acctDelPw: $("#acct-del-pw"),
    acctDelError: $("#acct-del-error"),
    acctDelCancel: $("#acct-del-cancel"),
    // Edit profile modal
    editProfileModal: $("#edit-profile-modal"),
    epClose: $("#ep-close"),
    epCancel: $("#ep-cancel"),
    epForm: $("#edit-profile-form"),
    epHandleLabel: $("#ep-handle-label"),
    epChangeHandleBtn: $("#ep-change-handle-btn"),
    epAvatarPreview: $("#ep-avatar-preview"),
    epAvatarInput: $("#ep-avatar-input"),
    epAvatarUpload: $("#ep-avatar-upload"),
    epAvatarRemove: $("#ep-avatar-remove"),
    epAvatarAdjust: $("#ep-avatar-adjust"),
    epAvatarStage: $("#ep-avatar-stage"),
    epAvatarStageImg: $("#ep-avatar-stage-img"),
    epAvatarZoomOut: $("#ep-avatar-zoom-out"),
    epAvatarZoomIn: $("#ep-avatar-zoom-in"),
    epAvatarScale: $("#ep-avatar-scale"),
    epAvatarScaleVal: $("#ep-avatar-scale-val"),
    epAvatarReset: $("#ep-avatar-reset"),
    epDisplay: $("#ep-display"),
    epLocation: $("#ep-location"),
    epBio: $("#ep-bio"),
    epGearPreset: $("#ep-gear-preset"),
    epGear: $("#ep-gear"),
    epFeatured: $("#ep-featured"),
    epAddLink: $("#ep-add-link"),
    epLinksList: $("#ep-links-list"),
    epError: $("#ep-error"),
    epSubmit: $("#ep-submit"),
    notifModal: $("#notifications-modal"),
    notifClose: $("#notif-close"),
    notifMarkAll: $("#notif-mark-all"),
    notifList: $("#notif-list"),
    reportModal: $("#report-modal"),
    reportClose: $("#report-close"),
    reportCancel: $("#report-cancel"),
    reportTitle: $("#report-title"),
    reportTargetLabel: $("#report-target-label"),
    reportForm: $("#report-form"),
    reportReason: $("#report-reason"),
    reportDetails: $("#report-details"),
    reportError: $("#report-error"),
    miniPlayer: $("#mini-player"),
    miniProgressWrap: $("#mini-progress-wrap"),
    miniProgressBar: $("#mini-progress-bar"),
    miniTrackLink: $("#mini-track-link"),
    miniCover: $("#mini-cover"),
    miniTitle: $("#mini-title"),
    miniSub: $("#mini-sub"),
    miniShuffle: $("#mini-shuffle"),
    miniPrev: $("#mini-prev"),
    miniPlay: $("#mini-play"),
    miniNext: $("#mini-next"),
    miniTime: $("#mini-time"),
    miniMute: $("#mini-mute"),
    miniVol: $("#mini-vol"),
    miniPip: $("#mini-pip"),
    miniClose: $("#mini-close"),
    toastRegion: $("#toast-region"),
  };

  function load(k, d) { try { return localStorage.getItem(k) || d; } catch { return d; } }
  function save(k, v) { try { localStorage.setItem(k, v); } catch {} }
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function renderMentions(s) {
    return esc(s).replace(/(^|[^a-zA-Z0-9._-])@([a-zA-Z0-9._-]{3,24})\b/g, (_, pre, h) =>
      `${pre}<a href="#/u/${encodeURIComponent(h)}" class="profile-link">@${h}</a>`
    );
  }
  function safeUrl(raw) {
    try { const u = new URL(raw); return u.protocol === "http:" || u.protocol === "https:" ? u.href : "#"; } catch { return "#"; }
  }
  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  function toast(msg) {
    const n = document.createElement("div");
    n.className = "toast";
    n.textContent = msg;
    el.toastRegion.appendChild(n);
    setTimeout(() => n.remove(), 3000);
  }
  function execCommandCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:-9999px;font-size:16px;";
      document.body.appendChild(ta);
      if (/ipad|iphone|ipod/i.test(navigator.userAgent)) {
        const range = document.createRange();
        range.selectNodeContents(ta);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        ta.setSelectionRange(0, text.length);
      } else {
        ta.focus();
        ta.select();
      }
      const ok = document.execCommand("copy");
      ta.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  }
  async function copyText(text) {
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }
    if (execCommandCopy(text)) return true;
    if (navigator.share) {
      try {
        await navigator.share({ url: text });
        return true;
      } catch {}
    }
    return false;
  }
  async function api(url, opts = {}) {
    let res = await fetch(url, { credentials: "same-origin", ...opts });
    let data = await res.json().catch(() => ({}));
    const reqMethod = String(opts.method || "GET").toUpperCase();
    if (!res.ok && (reqMethod === "PATCH" || reqMethod === "DELETE") && (res.status === 405 || (res.status === 403 && !data.error))) {
      const retryHeaders = { ...(opts.headers || {}), "X-HTTP-Method-Override": reqMethod };
      res = await fetch(url, { credentials: "same-origin", ...opts, method: "POST", headers: retryHeaders });
      data = await res.json().catch(() => ({}));
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function avatarImgHtml(avatar, alt) {
    const scale = Number.isFinite(Number(avatar?.scale)) ? Math.min(2.5, Math.max(1, Number(avatar.scale))) : 1;
    const posX = Number.isFinite(Number(avatar?.posX)) ? Math.min(100, Math.max(0, Number(avatar.posX))) : 50;
    const posY = Number.isFinite(Number(avatar?.posY)) ? Math.min(100, Math.max(0, Number(avatar.posY))) : 50;
    const style = `object-position:${posX}% ${posY}%;transform:scale(${scale});transform-origin:${posX}% ${posY}%`;
    return `<img src="${esc(avatar.url)}" alt="${esc(alt)}" style="${style}" />`;
  }

  function avatarInner(profile, fallback = "?") {
    if (profile?.avatar?.url) {
      return avatarImgHtml(profile.avatar, profile.displayName || profile.handle || fallback);
    }
    const label = String(profile?.displayName || profile?.handle || fallback).trim();
    return esc((label || "?").slice(0, 1).toUpperCase());
  }

  function syncHeaderAvatar(profile = null) {
    if (!state.account) return;
    el.profileName.textContent = state.user;
    if (profile?.avatar?.url) {
      el.profileAvatar.innerHTML = avatarImgHtml(profile.avatar, state.user);
    } else {
      el.profileAvatar.textContent = state.user.slice(0, 1).toUpperCase();
    }
  }

  function syncAuthUI() {
    const signedIn = Boolean(state.account);
    const mod = isModUser();
    el.signinBtn.hidden = signedIn;
    el.profileBtn.hidden = !signedIn;
    if (el.navDmLink) el.navDmLink.hidden = !signedIn;
    if (el.navModLink) el.navModLink.hidden = !mod;
    if (el.profModBtn) el.profModBtn.hidden = !mod;
    if (el.notifBtn) el.notifBtn.hidden = !signedIn;
    const followTab = $('[data-view="following"]', el.galleryTabs);
    const mineTab = $('[data-view="mine"]', el.galleryTabs);
    if (followTab) followTab.hidden = !signedIn;
    if (mineTab) mineTab.hidden = !signedIn;
    if (!signedIn && (state.view === "following" || state.view === "mine")) {
      state.view = "all";
    }
    if (signedIn) {
      syncHeaderAvatar(state.currentProfile);
      el.menuHandle.textContent = `@${state.account.handle}`;
      el.menuEmail.textContent = state.account.email || "";
      el.menuAvatar.innerHTML = avatarInner(state.currentProfile, state.account.handle);
      if (el.modRolePill) el.modRolePill.textContent = isAdminUser() ? "Admin" : "Moderator";
    } else {
      state.unreadNotifs = 0;
      state.dmUnread = 0;
      state.modOpenReports = 0;
      state.modData = null;
      if (el.notifDot) el.notifDot.hidden = true;
      if (el.dmBadge) el.dmBadge.hidden = true;
      if (el.modBadge) el.modBadge.hidden = true;
    }
  }

  function setAuthSession(account, profile = null, modOpenReports = undefined) {
    state.account = account || null;
    state.user = account?.handle || "";
    state.currentProfile = profile || null;
    if (typeof modOpenReports === "number") state.modOpenReports = modOpenReports;
    syncAuthUI();
    if (state.account) refreshBadges();
  }

  async function loadSession() {
    try {
      const data = await api("/api/auth/me");
      setAuthSession(data.user, data.profile, data.modOpenReports);
    } catch {
      setAuthSession(null, null, 0);
    }
  }

  function openAuthModal(mode = "login") {
    const isReg = mode === "register";
    el.authTitle.textContent = isReg ? "Create account" : "Sign in";
    el.authTabLogin.classList.toggle("active", !isReg);
    el.authTabRegister.classList.toggle("active", isReg);
    el.loginForm.hidden = isReg;
    el.registerForm.hidden = !isReg;
    el.loginError.hidden = true;
    el.regError.hidden = true;
    el.authModal.hidden = false;
  }

  function requireSignedIn(msg = "Sign in to continue.") {
    if (state.account) return true;
    toast(msg);
    openAuthModal("login");
    return false;
  }

  let syncShaderColors = () => {};
  function applyTheme(t) {
    state.theme = t === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    if (state.pipWindow && !state.pipWindow.closed) {
      state.pipWindow.document.documentElement.setAttribute("data-theme", state.theme);
    }
    save("ephoria_proj_theme", state.theme);
    syncShaderColors();
  }

  function activeTrack() {
    if (!state.activeProject) return null;
    return (state.activeProject.tracks || []).find((t) => t.id === state.activeTrackId)
      || (state.activeProject.tracks || [])[0]
      || null;
  }
  function activeVersion(track) {
    if (!track) return null;
    return (track.versions || []).find((v) => v.id === track.activeVersionId)
      || (track.versions || [])[0]
      || null;
  }

  // Routing
  function setActiveView(name) {
    el.viewGallery.hidden = name !== "gallery";
    el.viewProject.hidden = name !== "project";
    el.viewMembers.hidden = name !== "members";
    el.viewProfile.hidden = name !== "profile";
    if (el.viewDm) el.viewDm.hidden = name !== "dm";
    if (el.viewMod) el.viewMod.hidden = name !== "mod";
    if (el.viewUpload) el.viewUpload.hidden = name !== "upload";
    el.navMembersLink?.classList.toggle("active", name === "members" || name === "profile");
    el.navDmLink?.classList.toggle("active", name === "dm");
    el.navModLink?.classList.toggle("active", name === "mod");
    if (name !== "dm" && state.dmTimer) {
      clearInterval(state.dmTimer);
      state.dmTimer = null;
    }
    if (typeof syncMiniPlayer === "function") syncMiniPlayer();
  }

  function navigate(to, replace = false) {
    const clean = to.startsWith("#") ? (to.slice(1) || "/") : (to.startsWith("/") ? to : `/${to}`);
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== clean || window.location.hash) {
      history[replace ? "replaceState" : "pushState"](null, "", clean);
    }
    handleHash();
  }

  function handleHash() {
    const rawHash = window.location.hash || "";
    if (rawHash.startsWith("#/")) {
      history.replaceState(null, "", rawHash.slice(1) || "/");
    }
    const h = `#${window.location.pathname}${window.location.search}`;
    const projMatch = h.match(/^#\/p\/([a-zA-Z0-9_-]+)(?:[?&]key=([a-zA-Z0-9_-]+))?/);
    const profMatch = h.match(/^#\/u\/([^/?#]+)/);
    const dmMatch = h.match(/^#\/dm(?:\/([^/?#]+))?/);
    if (projMatch) {
      setActiveView("project");
      state.activeShareKey = projMatch[2] || "";
      loadProject(projMatch[1], state.activeShareKey);
    } else if (profMatch) {
      setActiveView("profile");
      state.activeProject = null;
      state.activeTrackId = null;
      let handle = profMatch[1];
      try { handle = decodeURIComponent(handle); } catch {}
      if (state.activeProfileHandle !== handle) state.profileTab = "projects";
      state.activeProfileHandle = handle;
      loadProfile(handle);
    } else if (dmMatch) {
      setActiveView("dm");
      state.activeProject = null;
      state.activeTrackId = null;
      let peer = dmMatch[1] || "";
      try { peer = decodeURIComponent(peer); } catch {}
      openDmView(peer || null);
    } else if (h === "#/new" || h.startsWith("#/new?")) {
      setActiveView("upload");
      state.activeProject = null;
      state.activeTrackId = null;
      openUploadView();
    } else if (h === "#/mod" || h.startsWith("#/mod?")) {
      setActiveView("mod");
      state.activeProject = null;
      state.activeTrackId = null;
      openModView();
    } else if (h === "#/members" || h.startsWith("#/members?")) {
      setActiveView("members");
      state.activeProject = null;
      state.activeTrackId = null;
      fetchMembers(el.membersSearch?.value || "");
    } else {
      setActiveView("gallery");
      state.activeProject = null;
      state.activeTrackId = null;
      fetchGallery();
    }
  }
  window.addEventListener("popstate", handleHash);
  window.addEventListener("hashchange", handleHash);
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const a = e.target.closest("a[href]");
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    const href = a.getAttribute("href") || "";
    if (href.startsWith("#/")) {
      e.preventDefault();
      navigate(href);
    } else if (href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/api/") && !href.startsWith("/uploads/")) {
      e.preventDefault();
      navigate(href);
    }
  });

  function projectCardHtml(p, opts = null) {
    const isPinned = Boolean(opts && typeof opts === "object" && opts.pinned);
    const ownerHandle = p.owner || p.artist || "unknown";
    const leadTrack = (p.tracks || []).find((t) => activeVersion(t)?.url) || null;
    const isPlayingThis = state.isPlaying && state.playingProject?.id === p.id;
    const playBtnHtml = leadTrack
      ? `<button type="button" class="feed-play-btn sleeve-play-btn${isPlayingThis ? " is-playing" : ""}" data-feed-play="${esc(p.id)}" aria-label="${isPlayingThis ? "Pause" : "Play"} ${esc(p.title)}">${isPlayingThis ? `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>` : `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`}</button>`
      : "";
    const pinBadgeHtml = isPinned
      ? `<span class="sleeve-pin-pill"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>Pinned</span>`
      : "";
    return `<div class="project-card${isPinned ? " is-pinned" : ""}" data-pid="${esc(p.id)}" role="button" tabindex="0">
      <div class="sleeve-box">
        ${p.cover ? `<img src="${esc(p.cover.url)}" alt="${esc(p.title)}" loading="lazy" />` : `<span class="sleeve-blank">${esc(p.title)}</span>`}
        ${pinBadgeHtml}
        ${playBtnHtml}
      </div>
      <h2 class="card-title">${esc(p.title)}</h2>
      <div class="card-meta">
        <span><a href="#/u/${encodeURIComponent(ownerHandle)}" class="profile-link">@${esc(ownerHandle)}</a> · ${p.trackCount} ${p.trackCount === 1 ? "track" : "tracks"}${p.totalDuration ? ` · ${fmtTime(p.totalDuration)}` : ""}</span>
        ${p.visibility !== "public" ? `<span class="vis-pill">${esc(p.visibility)}</span>` : ""}
      </div>
    </div>`;
  }

  function relTime(iso) {
    if (!iso) return "";
    const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
    return new Date(iso).toLocaleDateString();
  }

  function projectLedgerRowHtml(p) {
    const ownerHandle = p.owner || p.artist || "unknown";
    const isFeed = state.view === "following";
    const ago = relTime(p.repostedBy?.createdAt || p.updatedAt || p.createdAt);
    const actText = isFeed && p.repostedBy
      ? `<span class="feed-badge">reposted by @${esc(p.repostedBy.handle)}</span>`
      : "";

    const leadTrack = (p.tracks || []).find((t) => activeVersion(t)?.url) || p.tracks?.[0] || null;
    const leadVer = activeVersion(leadTrack);
    const hasPlayable = Boolean(leadVer?.url);
    const isPlayingThis = state.isPlaying && state.playingProject?.id === p.id;
    const isLoadedThis = state.playingProject?.id === p.id && state.playingSrcUrl;

    const descText = (p.description || "").trim();
    const subLine = descText || (leadTrack && leadTrack.title && leadTrack.title !== p.title ? leadTrack.title : "");

    const contribs = Array.isArray(p.contributors) && p.contributors.length
      ? `<span>feat. ${p.contributors.slice(0, 2).map((c) => `<a href="#/u/${encodeURIComponent(c)}" class="profile-link">@${esc(c)}</a>`).join(", ")}${p.contributors.length > 2 ? ` +${p.contributors.length - 2}` : ""}</span>`
      : "";

    let waveHtml = "";
    if (hasPlayable) {
      const srcPeaks = Array.isArray(leadVer?.peaks) && leadVer.peaks.length >= 16
        ? leadVer.peaks
        : Array.from({ length: 16 }, (_, i) => 0.35 + 0.5 * Math.abs(Math.sin(i * 0.55)));
      const bars = [];
      const barCount = 16;
      const cur = isLoadedThis ? getPlayerCurTime() : 0;
      const dur = isLoadedThis ? getPlayerDuration(leadVer) : (leadVer?.duration || 0);
      const pct = dur > 0 ? cur / dur : 0;
      for (let i = 0; i < barCount; i++) {
        const pk = Number(srcPeaks[Math.min(srcPeaks.length - 1, Math.floor((i / barCount) * srcPeaks.length))]) || 0.35;
        const played = isLoadedThis && (i / barCount) <= pct;
        bars.push(`<span class="feed-wave-bar${played ? " played" : ""}" style="height:${Math.max(18, Math.round(pk * 100))}%"></span>`);
      }
      waveHtml = `<div class="feed-wave" data-feed-play="${esc(p.id)}" role="button" tabindex="-1" aria-label="Preview ${esc(p.title)}">${bars.join("")}</div>`;
    }

    const playBtnHtml = hasPlayable
      ? `<button type="button" class="feed-play-btn thumb-play-btn${isPlayingThis ? " is-playing" : ""}" data-feed-play="${esc(p.id)}" aria-label="${isPlayingThis ? "Pause" : "Play"} ${esc(p.title)}">${isPlayingThis ? `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>` : `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`}</button>`
      : "";

    return `<div class="ledger-row" data-pid="${esc(p.id)}" role="button" tabindex="0">
      <div class="ledger-thumb">
        ${p.cover ? `<img src="${esc(p.cover.url)}" alt="${esc(p.title)}" loading="lazy" />` : `<span class="sleeve-blank">${esc(p.title.slice(0, 1))}</span>`}
        ${playBtnHtml}
      </div>
      <div class="ledger-main">
        <div class="ledger-row-head">
          <h3 class="ledger-row-title">${esc(p.title)}</h3>
          ${actText}
        </div>
        ${subLine ? `<p class="ledger-row-sub">${esc(subLine)}</p>` : ""}
        <div class="ledger-row-meta">
          <a href="#/u/${encodeURIComponent(ownerHandle)}" class="profile-link">@${esc(ownerHandle)}</a>
          ${contribs}
          ${ago ? `<span>${esc(ago)}</span>` : ""}
          ${p.trackCount > 1 ? `<span>${p.trackCount} tracks</span>` : ""}
          ${p.totalDuration ? `<span>${fmtTime(p.totalDuration)}</span>` : ""}
          ${p.commentCount ? `<span>${p.commentCount} feedback</span>` : ""}
        </div>
      </div>
      <div class="ledger-end">
        ${waveHtml}
        ${p.visibility !== "public" ? `<span class="vis-pill">${esc(p.visibility)}</span>` : ""}
      </div>
    </div>`;
  }

  function pickProjectOfTheDay(list = []) {
    const pub = (list || []).filter((p) => p.visibility === "public");
    if (!pub.length) return null;
    if (state.potdProjectId) {
      const pinned = pub.find((p) => p.id === state.potdProjectId);
      if (pinned) return pinned;
    }
    const playableCover = pub.filter((p) => p.cover && Array.isArray(p.tracks) && p.tracks.some((t) => activeVersion(t)?.url));
    const playable = pub.filter((p) => Array.isArray(p.tracks) && p.tracks.some((t) => activeVersion(t)?.url));
    const pool = (playableCover.length ? playableCover : (playable.length ? playable : pub))
      .slice()
      .sort((a, b) => String(a.id || "").localeCompare(String(b.id || "")));
    const d = new Date();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return pool[hash % pool.length] || pool[0];
  }

  function renderProjectOfTheDay() {
    if (!el.potdSlot) return;
    const p = state.dailyProject;
    const searching = Boolean(state.feedQuery.trim() || state.feedFilter !== "all");
    if (!p || searching) {
      el.potdSlot.hidden = true;
      el.potdSlot.innerHTML = "";
      return;
    }
    const ownerHandle = p.owner || p.artist || "unknown";
    const leadTrack = (p.tracks || []).find((t) => activeVersion(t)?.url) || p.tracks?.[0] || null;
    const leadVer = activeVersion(leadTrack);
    const hasPlayable = Boolean(leadVer?.url);
    const isPlayingThis = state.isPlaying && state.playingProject?.id === p.id;

    const playBtnHtml = hasPlayable
      ? `<button type="button" class="feed-play-btn shelf-play-btn${isPlayingThis ? " is-playing" : ""}" data-feed-play="${esc(p.id)}" aria-label="${isPlayingThis ? "Pause" : "Play"} ${esc(p.title)}">${isPlayingThis ? `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>` : `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`}</button>`
      : "";
    const countPill = p.trackCount > 1 ? `<span class="shelf-count-pill">${p.trackCount} tracks</span>` : "";

    const descText = (p.description || "").trim();
    const fallbackSub = leadTrack
      ? [leadTrack.title, leadTrack.bpm ? `${leadTrack.bpm} BPM` : "", leadTrack.key || ""].filter(Boolean).join("  ")
      : "";
    const subLine = descText || fallbackSub;

    el.potdSlot.hidden = false;
    el.potdSlot.innerHTML = `
      <div class="shelf-block">
        <div class="shelf-head">
          <h2 class="shelf-heading">Project of the Day</h2>
        </div>
        <div class="potd-row" data-open-pid="${esc(p.id)}" role="button" tabindex="0">
          <div class="shelf-cover potd-cover">
            ${p.cover ? `<img src="${esc(p.cover.url)}" alt="${esc(p.title)}" loading="lazy" />` : `<span class="sleeve-blank">${esc(p.title)}</span>`}
            ${countPill}
            ${playBtnHtml}
          </div>
          <div class="potd-info">
            <h3 class="potd-title">${esc(p.title)}</h3>
            ${subLine ? `<p class="potd-sub">${esc(subLine)}</p>` : ""}
            <div class="shelf-sub"><a href="#/u/${encodeURIComponent(ownerHandle)}" class="profile-link">@${esc(ownerHandle)}</a></div>
          </div>
        </div>
      </div>
    `;
  }

  function shelfCardHtml(p) {
    const ownerHandle = p.owner || p.artist || "unknown";
    const leadTrack = (p.tracks || []).find((t) => activeVersion(t)?.url) || null;
    const isPlayingThis = state.isPlaying && state.playingProject?.id === p.id;
    const playBtnHtml = leadTrack
      ? `<button type="button" class="feed-play-btn shelf-play-btn${isPlayingThis ? " is-playing" : ""}" data-feed-play="${esc(p.id)}" aria-label="${isPlayingThis ? "Pause" : "Play"} ${esc(p.title)}">${isPlayingThis ? `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>` : `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`}</button>`
      : "";
    const countPill = p.trackCount > 1 ? `<span class="shelf-count-pill">${p.trackCount} tracks</span>` : "";
    return `<div class="shelf-card" data-pid="${esc(p.id)}" role="button" tabindex="0">
      <div class="shelf-cover">
        ${p.cover ? `<img src="${esc(p.cover.url)}" alt="${esc(p.title)}" loading="lazy" />` : `<span class="sleeve-blank">${esc(p.title)}</span>`}
        ${countPill}
        ${playBtnHtml}
      </div>
      <div class="shelf-meta">
        <h3 class="shelf-title">${esc(p.title)}</h3>
        <div class="shelf-sub"><a href="#/u/${encodeURIComponent(ownerHandle)}" class="profile-link">@${esc(ownerHandle)}</a>${p.totalDuration ? ` · ${fmtTime(p.totalDuration)}` : ""}</div>
      </div>
    </div>`;
  }

  function renderFeedShelves() {
    if (!el.feedShelves) return;
    const isFiltering = Boolean(state.feedQuery.trim() || state.feedFilter !== "all");
    if (state.view !== "all" || isFiltering || !state.projects.length) {
      el.feedShelves.hidden = true;
      el.feedShelves.innerHTML = "";
      return;
    }

    const shelves = [];
    if (Array.isArray(state.featuredIds) && state.featuredIds.length) {
      const byId = new Map(state.projects.filter((p) => p.visibility === "public").map((p) => [p.id, p]));
      const featuredItems = state.featuredIds.map((id) => byId.get(id)).filter(Boolean);
      if (featuredItems.length) {
        shelves.push({ title: "Featured", items: featuredItems });
      }
    }
    const playable = state.projects.filter((p) => Array.isArray(p.tracks) && p.tracks.some((t) => activeVersion(t)?.url));
    const freshPool = (playable.length >= 2 ? playable : state.projects).slice(0, 12);
    if (freshPool.length >= 2) {
      shelves.push({ title: "Fresh Releases", items: freshPool });
    }

    const discussed = state.projects
      .filter((p) => (p.commentCount || 0) > 0)
      .slice()
      .sort((a, b) => (b.commentCount || 0) - (a.commentCount || 0) || new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
      .slice(0, 12);
    if (discussed.length >= 2) {
      shelves.push({ title: "Most Feedback", items: discussed });
    } else {
      const multi = state.projects.filter((p) => (p.trackCount || 0) > 1).slice(0, 12);
      const sameAsFresh = multi.length === freshPool.length && multi.every((m, idx) => m.id === freshPool[idx]?.id);
      if (multi.length >= 2 && !sameAsFresh) {
        shelves.push({ title: "Multi-Track Projects", items: multi });
      }
    }

    if (!shelves.length) {
      el.feedShelves.hidden = true;
      el.feedShelves.innerHTML = "";
      return;
    }

    el.feedShelves.hidden = false;
    el.feedShelves.innerHTML = shelves.map((sh) => `
      <div class="shelf-block">
        <div class="shelf-head">
          <h2 class="shelf-heading">${esc(sh.title)}</h2>
          <div class="shelf-nav">
            <button type="button" class="shelf-nav-btn" data-shelf-dir="-1" aria-label="Scroll ${esc(sh.title)} left">‹</button>
            <button type="button" class="shelf-nav-btn" data-shelf-dir="1" aria-label="Scroll ${esc(sh.title)} right">›</button>
          </div>
        </div>
        <div class="shelf-track">${sh.items.map(shelfCardHtml).join("")}</div>
      </div>
    `).join("");
  }

  function renderHeroFeature() {
    if (!el.heroFeature) return;
    const featured = state.projects.find((p) => p.visibility === "public" && p.cover)
      || state.projects.find((p) => p.visibility === "public")
      || state.projects[0];
    if (!featured) {
      el.heroFeature.innerHTML = "";
      return;
    }
    const ownerHandle = featured.owner || featured.artist || "unknown";
    el.heroFeature.innerHTML = `<div class="feature-frame" data-open-pid="${esc(featured.id)}" role="button" tabindex="0">
      <div class="feature-media">
        ${featured.cover
          ? `<img src="${esc(featured.cover.url)}" alt="${esc(featured.title)}" />`
          : `<span class="sleeve-blank">${esc(featured.title)}</span>`}
      </div>
      <div class="feature-caption">
        <span class="feature-label">Featured release</span>
        <strong class="feature-title">${esc(featured.title)}</strong>
        <span class="feature-meta">
          <a href="#/u/${encodeURIComponent(ownerHandle)}" class="profile-link">${esc(featured.artist)}</a> · ${featured.trackCount} ${featured.trackCount === 1 ? "track" : "tracks"}${featured.totalDuration ? ` · ${fmtTime(featured.totalDuration)}` : ""}
        </span>
      </div>
    </div>`;
  }

  function renderHeroIndex() {
    if (!el.heroIndexList) return;
    const list = (state.profiles || []).slice(0, 5);
    if (!list.length) {
      el.heroIndexList.innerHTML = `<p class="index-empty">No producers loaded yet.</p>`;
      return;
    }
    el.heroIndexList.innerHTML = list.map((m) => `
      <a href="#/u/${encodeURIComponent(m.handle)}" class="index-row">
        <div class="index-row-main">
          <span class="index-name">${esc(m.displayName || m.handle)}</span>
          <span class="index-sub">${esc([`@${m.handle}`, m.location || "", m.gear ? m.gear.split("·")[0].trim() : ""].filter(Boolean).join(" · "))}</span>
        </div>
        <span class="index-count">${m.publicProjectCount} ${m.publicProjectCount === 1 ? "proj" : "projs"}</span>
      </a>
    `).join("");
  }

  // Gallery
  async function fetchGallery() {
    el.projectGrid.setAttribute("aria-busy", "true");
    try {
      const needPubPotd = !state.dailyProject && state.view !== "all" && state.view !== "public";
      const [projData, profData, pubData] = await Promise.all([
        api(`/api/projects?view=${state.view}&user=${encodeURIComponent(state.user)}`),
        api(`/api/profiles?user=${encodeURIComponent(state.user)}`).catch(() => ({ profiles: state.profiles })),
        needPubPotd ? api(`/api/projects?view=public&user=${encodeURIComponent(state.user)}`).catch(() => null) : Promise.resolve(null),
      ]);
      state.projects = projData.projects || [];
      state.counts = projData.counts || state.counts;
      const modInfo = projData.moderation || pubData?.moderation;
      if (modInfo) {
        state.featuredIds = modInfo.featuredIds || [];
        state.potdProjectId = modInfo.potdProjectId || null;
      }
      if (state.view === "all" || state.view === "public") {
        state.dailyProject = pickProjectOfTheDay(state.projects);
      } else if (pubData?.projects) {
        state.dailyProject = pickProjectOfTheDay(pubData.projects);
      }
      if (profData?.profiles) state.profiles = profData.profiles;
      renderGallery();
      renderHeroFeature();
      renderHeroIndex();
    } catch (err) {
      el.projectGrid.innerHTML = "";
      $(".empty-title", el.galleryEmpty).textContent = "Cannot load projects";
      $(".empty-desc", el.galleryEmpty).textContent = err.message || "Check your connection and try again.";
      el.emptyNewBtn.textContent = "Create project";
      el.galleryEmpty.hidden = false;
      toast(err.message);
    } finally {
      el.projectGrid.removeAttribute("aria-busy");
    }
  }

  function renderGallery() {
    renderProjectOfTheDay();
    renderFeedShelves();
    for (const b of $$(".tab-btn", el.galleryTabs)) {
      b.classList.toggle("active", b.dataset.view === state.view);
    }
    for (const b of $$(".tab-btn", el.feedLayoutTabs)) {
      b.classList.toggle("active", b.dataset.layout === state.feedLayout);
    }
    for (const chip of $$(".feed-chip", el.feedChips)) {
      chip.classList.toggle("active", chip.dataset.feedFilter === state.feedFilter);
    }
    for (const [k, v] of Object.entries(state.counts)) {
      const node = $(`[data-count="${k}"]`);
      if (node) node.textContent = v;
    }

    const q = state.feedQuery.trim().toLowerCase();
    const isFiltered = Boolean(q || state.feedFilter !== "all");
    let list = state.projects.slice();
    if (state.feedFilter === "playable") {
      list = list.filter((p) => Array.isArray(p.tracks) && p.tracks.some((t) => activeVersion(t)?.url));
    } else if (state.feedFilter === "notes") {
      list = list.filter((p) => (p.commentCount || 0) > 0);
    }
    if (q) {
      list = list.filter((p) => {
        const trackBlob = (p.tracks || [])
          .map((t) => `${t.title || ""} ${t.bpm || ""} ${t.key || ""} ${(t.versions || []).map((v) => v.label || "").join(" ")}`)
          .join(" ");
        const hay = `${p.title || ""} ${p.artist || ""} ${p.owner || ""} ${p.description || ""} ${(p.contributors || []).join(" ")} ${p.activityText || ""} ${trackBlob}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (el.feedResultCount) {
      el.feedResultCount.hidden = !isFiltered || !state.projects.length;
      if (isFiltered && state.projects.length) {
        el.feedResultCount.textContent = `${list.length} of ${state.projects.length}`;
      }
    }

    if (!list.length) {
      el.projectGrid.innerHTML = "";
      if (state.projects.length && isFiltered) {
        $(".empty-title", el.galleryEmpty).textContent = "No matching projects";
        $(".empty-desc", el.galleryEmpty).textContent = "No projects match your search or filter.";
        el.emptyNewBtn.textContent = "Clear filters";
      } else if (state.view === "mine" && !state.account) {
        $(".empty-title", el.galleryEmpty).textContent = "Sign in to see your projects";
        $(".empty-desc", el.galleryEmpty).textContent = "Create an account or sign in to save private, unlisted, and public projects.";
        el.emptyNewBtn.textContent = "Sign in";
      } else if (state.view === "following" && !state.account) {
        $(".empty-title", el.galleryEmpty).textContent = "Sign in to see your following feed";
        $(".empty-desc", el.galleryEmpty).textContent = "Follow producers in the directory to see their latest public projects here.";
        el.emptyNewBtn.textContent = "Sign in";
      } else if (state.view === "following") {
        $(".empty-title", el.galleryEmpty).textContent = "No projects from followed producers";
        $(".empty-desc", el.galleryEmpty).textContent = "Follow producers in the directory to see their latest public projects here.";
        el.emptyNewBtn.textContent = "Browse producers";
      } else {
        $(".empty-title", el.galleryEmpty).textContent = "No projects yet";
        $(".empty-desc", el.galleryEmpty).textContent = "Create a project, upload .mp3 tracks, and share a link.";
        el.emptyNewBtn.textContent = "Create project";
      }
      el.galleryEmpty.hidden = false;
      return;
    }
    el.galleryEmpty.hidden = true;
    if (state.sort === "notes") {
      list.sort((a, b) => (b.commentCount || 0) - (a.commentCount || 0) || new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
    } else if (state.sort === "tracks") {
      list.sort((a, b) => (b.trackCount || 0) - (a.trackCount || 0) || new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
    }
    if (state.feedLayout === "cards") {
      el.projectGrid.className = "project-grid feed-cards-grid";
      el.projectGrid.innerHTML = list.map(projectCardHtml).join("");
    } else {
      el.projectGrid.className = "project-ledger";
      el.projectGrid.innerHTML = list.map(projectLedgerRowHtml).join("");
    }
  }

  // Project Listening Page ([untitled])
  async function loadProject(id, key = "") {
    state.projUploadOpen = false;
    state.projUploadQueue = [];
    state.verUploadOpen = false;
    state.verUploadDraft = null;
    state.verUploadLabel = "";
    try {
      const q = new URLSearchParams({ user: state.user });
      if (key) q.set("key", key);
      const data = await api(`/api/projects/${id}?${q.toString()}`);
      state.activeProject = data.project;
      if (!state.activeTrackId || !data.project.tracks.some((t) => t.id === state.activeTrackId)) {
        state.activeTrackId = data.project.tracks[0]?.id || null;
      }
      renderProject();
      preloadProjectAudio(data.project);
    } catch (err) {
      el.projectContent.innerHTML = `<div class="empty-state"><p class="empty-title">Cannot open project</p><p class="empty-desc">${esc(err.message)}</p><a href="#/" class="btn btn-secondary">Back to projects</a></div>`;
    }
  }

  const SILENT_WAV_URI = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
  const MAX_AUDIO_CACHE = 48;
  const MAX_BUFFER_CACHE = 24;
  const audioBlobCache = new Map(); // url -> { blobUrl: string|null, promise: Promise|null, lastUsed: number }
  const audioBufferCache = new Map(); // url -> { buffer: AudioBuffer|null, promise: Promise|null, failed: boolean, lastUsed: number }

  const waState = {
    ctx: null,
    masterGain: null,
    active: false,
    playing: false,
    url: "",
    buffer: null,
    srcNode: null,
    nextSrcNode: null,
    nextMeta: null,
    startCtxTime: 0,
    offset: 0,
    rate: 1,
    rafId: 0,
    endTimer: 0,
  };

  function getAudioCtxForDecode() {
    if (!waState.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      waState.ctx = new Ctx({ latencyHint: "playback" });
      waState.masterGain = waState.ctx.createGain();
      waState.masterGain.gain.value = state.muted ? 0 : state.volume;
      waState.masterGain.connect(waState.ctx.destination);
    }
    return waState.ctx;
  }

  function ensureAudioCtx() {
    const ctx = getAudioCtxForDecode();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function collectProjectUrls(proj) {
    const urls = new Set();
    for (const t of (proj?.tracks || [])) {
      for (const v of (t?.versions || [])) {
        if (v?.url) urls.add(v.url);
      }
    }
    return urls;
  }

  function evictOldAudioBlobs() {
    if (audioBlobCache.size <= MAX_AUDIO_CACHE) return;
    const pinned = new Set([
      ...collectProjectUrls(state.activeProject),
      ...collectProjectUrls(state.playingProject),
    ]);
    if (state.playingSrcUrl) pinned.add(state.playingSrcUrl);
    const candidates = [...audioBlobCache.entries()]
      .filter(([u, entry]) => entry?.blobUrl && !pinned.has(u))
      .sort((a, b) => (a[1].lastUsed || 0) - (b[1].lastUsed || 0));
    while (audioBlobCache.size > MAX_AUDIO_CACHE && candidates.length) {
      const [u, entry] = candidates.shift();
      try { URL.revokeObjectURL(entry.blobUrl); } catch {}
      audioBlobCache.delete(u);
    }
  }

  function evictOldAudioBuffers() {
    if (audioBufferCache.size <= MAX_BUFFER_CACHE) return;
    const pinned = new Set([
      ...collectProjectUrls(state.activeProject),
      ...collectProjectUrls(state.playingProject),
    ]);
    if (state.playingSrcUrl) pinned.add(state.playingSrcUrl);
    if (waState.url) pinned.add(waState.url);
    if (waState.nextMeta?.ver?.url) pinned.add(waState.nextMeta.ver.url);
    const candidates = [...audioBufferCache.entries()]
      .filter(([u, entry]) => entry?.buffer && !pinned.has(u))
      .sort((a, b) => (a[1].lastUsed || 0) - (b[1].lastUsed || 0));
    while (audioBufferCache.size > MAX_BUFFER_CACHE && candidates.length) {
      const [u] = candidates.shift();
      audioBufferCache.delete(u);
    }
  }

  function getCachedAudioUrl(url) {
    if (!url) return "";
    const entry = audioBlobCache.get(url);
    if (entry?.blobUrl) {
      entry.lastUsed = Date.now();
      return entry.blobUrl;
    }
    return url;
  }

  function fetchAudioBlob(url) {
    if (!url) return Promise.resolve(null);
    const existing = audioBlobCache.get(url);
    if (existing?.blobUrl) {
      existing.lastUsed = Date.now();
      return Promise.resolve(existing.blobUrl);
    }
    if (existing?.promise) return existing.promise;

    const entry = { blobUrl: null, promise: null, lastUsed: Date.now() };
    entry.promise = fetch(url, { cache: "force-cache" })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!b) {
          audioBlobCache.delete(url);
          return null;
        }
        const blobUrl = URL.createObjectURL(b);
        entry.blobUrl = blobUrl;
        entry.promise = null;
        entry.lastUsed = Date.now();
        evictOldAudioBlobs();
        if (el.preloadAudio && el.preloadAudio.dataset.srcUrl === url && el.preloadAudio.paused && el.preloadAudio.src !== blobUrl) {
          el.preloadAudio.src = blobUrl;
          el.preloadAudio.preload = "auto";
          el.preloadAudio.load();
        }
        return blobUrl;
      })
      .catch(() => {
        audioBlobCache.delete(url);
        return null;
      });
    audioBlobCache.set(url, entry);
    return entry.promise;
  }

  function decodeAudioBuffer(url) {
    if (!url) return Promise.resolve(null);
    const existing = audioBufferCache.get(url);
    if (existing?.buffer) {
      existing.lastUsed = Date.now();
      return Promise.resolve(existing.buffer);
    }
    if (existing?.failed) return Promise.resolve(null);
    if (existing?.promise) return existing.promise;

    const ctx = getAudioCtxForDecode();
    if (!ctx) return Promise.resolve(null);

    const entry = { buffer: null, promise: null, failed: false, lastUsed: Date.now() };
    entry.promise = fetchAudioBlob(url)
      .then((blobUrl) => (blobUrl ? fetch(blobUrl) : fetch(url, { cache: "force-cache" })))
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((buf) => {
        if (!buf) {
          entry.failed = true;
          entry.promise = null;
          return null;
        }
        entry.buffer = buf;
        entry.promise = null;
        entry.lastUsed = Date.now();
        evictOldAudioBuffers();
        if (waState.active && waState.playing && !state.loop) {
          scheduleWebAudioNext();
        }
        return buf;
      })
      .catch(() => {
        entry.failed = true;
        entry.promise = null;
        return null;
      });
    audioBufferCache.set(url, entry);
    return entry.promise;
  }

  function clearWebAudioNext() {
    if (waState.endTimer) {
      clearTimeout(waState.endTimer);
      waState.endTimer = 0;
    }
    if (waState.nextSrcNode) {
      try { waState.nextSrcNode.onended = null; waState.nextSrcNode.stop(); } catch {}
      try { waState.nextSrcNode.disconnect(); } catch {}
      waState.nextSrcNode = null;
    }
    waState.nextMeta = null;
  }

  function stopWebAudioRaf() {
    if (waState.rafId) {
      cancelAnimationFrame(waState.rafId);
      waState.rafId = 0;
    }
  }

  function stopWebAudioNodes() {
    stopWebAudioRaf();
    clearWebAudioNext();
    if (waState.srcNode) {
      try { waState.srcNode.onended = null; waState.srcNode.stop(); } catch {}
      try { waState.srcNode.disconnect(); } catch {}
      waState.srcNode = null;
    }
  }

  function deactivateWebAudio() {
    stopWebAudioNodes();
    waState.active = false;
    waState.playing = false;
    waState.url = "";
    waState.buffer = null;
    waState.offset = 0;
  }

  function startWebAudioRaf() {
    stopWebAudioRaf();
    let lastSyncTs = 0;
    const tick = (ts) => {
      waState.rafId = 0;
      if (!waState.active || !waState.playing) return;
      const ctx = waState.ctx;
      if (ctx && waState.nextMeta && waState.nextSrcNode && ctx.currentTime >= waState.nextMeta.startCtxTime) {
        promoteOrEndWebAudio();
        return;
      }
      if (!lastSyncTs || ts - lastSyncTs >= 80) {
        lastSyncTs = ts;
        syncPlayerUI();
      }
      waState.rafId = requestAnimationFrame(tick);
    };
    if (waState.active && waState.playing) {
      waState.rafId = requestAnimationFrame(tick);
    }
  }

  function scheduleWebAudioNext(forceReschedule = false) {
    if (!waState.active || !waState.playing || !waState.buffer || !waState.srcNode || !waState.ctx) return;
    if (state.loop) {
      clearWebAudioNext();
      return;
    }
    const nextTr = nextTrackCandidate();
    const nextVer = activeVersion(nextTr);
    if (!nextTr || !nextVer?.url) {
      clearWebAudioNext();
      return;
    }
    const nextBuf = audioBufferCache.get(nextVer.url)?.buffer;
    if (!nextBuf) {
      clearWebAudioNext();
      decodeAudioBuffer(nextVer.url);
      return;
    }
    if (
      !forceReschedule &&
      waState.nextSrcNode &&
      waState.nextMeta?.track?.id === nextTr.id &&
      waState.nextMeta?.ver?.url === nextVer.url
    ) {
      return;
    }
    clearWebAudioNext();
    const ctx = waState.ctx;
    const dur = waState.buffer.duration || 0;
    const rawElapsed = (ctx.currentTime - waState.startCtxTime) * waState.rate;
    const curStartCtx = dur > 0 && rawElapsed >= dur
      ? waState.startCtxTime + (Math.floor(rawElapsed / dur) * dur) / waState.rate
      : waState.startCtxTime;
    const endCtxTime = Math.max(ctx.currentTime, curStartCtx + dur / waState.rate);
    const nextSrc = ctx.createBufferSource();
    nextSrc.buffer = nextBuf;
    nextSrc.playbackRate.value = waState.rate;
    nextSrc.loop = false;
    nextSrc.connect(waState.masterGain);
    nextSrc.start(endCtxTime, 0);
    waState.nextSrcNode = nextSrc;
    waState.nextMeta = {
      track: nextTr,
      ver: nextVer,
      proj: state.playingProject || state.activeProject,
      startCtxTime: endCtxTime,
      buffer: nextBuf,
    };
    const delayMs = Math.max(0, (endCtxTime - ctx.currentTime) * 1000 + 20);
    waState.endTimer = setTimeout(() => promoteOrEndWebAudio(), delayMs);
  }

  function promoteOrEndWebAudio(fromEndedNode = null) {
    if (!waState.active || !waState.playing) return;
    if (fromEndedNode && fromEndedNode !== waState.srcNode) return;
    const ctx = waState.ctx;
    const nextMeta = waState.nextMeta;
    const nextSrc = waState.nextSrcNode;
    if (nextSrc && nextMeta) {
      if (!fromEndedNode && ctx && ctx.currentTime < nextMeta.startCtxTime - 0.015) {
        if (waState.endTimer) clearTimeout(waState.endTimer);
        waState.endTimer = setTimeout(
          () => promoteOrEndWebAudio(),
          Math.max(5, (nextMeta.startCtxTime - ctx.currentTime) * 1000 + 5)
        );
        return;
      }
      if (waState.endTimer) {
        clearTimeout(waState.endTimer);
        waState.endTimer = 0;
      }
      if (waState.srcNode) {
        try { waState.srcNode.onended = null; } catch {}
        try { waState.srcNode.disconnect(); } catch {}
      }
      waState.srcNode = nextSrc;
      waState.nextSrcNode = null;
      waState.nextMeta = null;
      waState.url = nextMeta.ver.url;
      waState.buffer = nextMeta.buffer;
      waState.startCtxTime = nextMeta.startCtxTime;
      waState.offset = 0;
      nextSrc.onended = () => promoteOrEndWebAudio(nextSrc);

      const proj = nextMeta.proj || state.playingProject || state.activeProject;
      state.playingProject = proj;
      state.playingTrackId = nextMeta.track.id;
      state.playingSrcUrl = nextMeta.ver.url;
      state.queuedNextTrackId = null;
      state.miniClosed = false;
      state.isPlaying = true;
      if (state.activeProject && proj && state.activeProject.id === proj.id) {
        state.activeTrackId = nextMeta.track.id;
        state.pinnedTs = null;
      }
      if (nextMeta.ver && !nextMeta.ver.duration && nextMeta.buffer.duration > 0) {
        nextMeta.ver.duration = Math.round(nextMeta.buffer.duration);
      }
      scheduleWebAudioNext(true);
      preloadNextTrack();
      if (state.activeProject && proj && state.activeProject.id === proj.id) {
        renderProject();
      } else {
        syncPlayerUI();
      }
      startWebAudioRaf();
      return;
    }

    if (state.loop) {
      startWebAudioPlayback(waState.url, waState.buffer, 0, true);
      return;
    }
    if (!fromEndedNode && ctx && waState.buffer) {
      const endCtx = waState.startCtxTime + waState.buffer.duration / waState.rate;
      if (ctx.currentTime < endCtx - 0.02) {
        waState.endTimer = setTimeout(() => promoteOrEndWebAudio(), Math.max(5, (endCtx - ctx.currentTime) * 1000 + 10));
        return;
      }
    }
    stopWebAudioNodes();
    waState.playing = false;
    waState.offset = 0;
    stepTrack(1, true);
  }

  function startWebAudioPlayback(url, buffer, startPos = 0, autoPlay = true) {
    if (!buffer) return false;
    const ctx = autoPlay ? ensureAudioCtx() : getAudioCtxForDecode();
    if (!ctx) return false;
    stopWebAudioNodes();
    waState.active = true;
    waState.url = url;
    waState.buffer = buffer;
    waState.rate = state.speed || 1;
    const dur = buffer.duration || 0;
    const clamped = dur > 0 ? Math.max(0, Math.min(startPos, Math.max(0, dur - 0.005))) : 0;
    waState.offset = clamped;
    if (!autoPlay) {
      waState.playing = false;
      state.isPlaying = false;
      syncPlayerUI();
      return true;
    }
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = waState.rate;
    src.loop = Boolean(state.loop);
    src.connect(waState.masterGain);
    src.onended = () => promoteOrEndWebAudio(src);
    waState.srcNode = src;
    waState.startCtxTime = now - clamped / waState.rate;
    waState.playing = true;
    state.isPlaying = true;
    src.start(now, clamped);
    scheduleWebAudioNext(true);
    startWebAudioRaf();
    syncPlayerUI();
    return true;
  }

  function syncWebAudioLoop() {
    if (!waState.active || !waState.srcNode || !waState.buffer || !waState.ctx) return;
    if (waState.playing) {
      const cur = getPlayerCurTime();
      if (!state.loop && (waState.ctx.currentTime - waState.startCtxTime) * waState.rate >= waState.buffer.duration) {
        startWebAudioPlayback(waState.url, waState.buffer, cur, true);
        return;
      }
      waState.srcNode.loop = Boolean(state.loop);
      if (state.loop) clearWebAudioNext();
      else scheduleWebAudioNext(true);
    }
  }

  function getPlayerCurTime() {
    if (waState.active) {
      if (!waState.playing || !waState.ctx) return waState.offset || 0;
      const dur = waState.buffer?.duration || 0;
      const elapsed = Math.max(0, (waState.ctx.currentTime - waState.startCtxTime) * waState.rate);
      if (state.loop && dur > 0) return elapsed % dur;
      return dur > 0 ? Math.min(dur, elapsed) : elapsed;
    }
    return el.audio?.currentTime || 0;
  }

  function getPlayerDuration(ver = null) {
    if (waState.active && waState.buffer && (!ver || !ver.url || waState.url === ver.url)) {
      return waState.buffer.duration || 0;
    }
    if ((!ver || !ver.url || state.playingSrcUrl === ver.url) && el.audio && Number.isFinite(el.audio.duration)) {
      return el.audio.duration;
    }
    return ver?.duration || 0;
  }

  function isPlayerPaused() {
    if (waState.active) return !waState.playing;
    return Boolean(el.audio?.paused ?? true);
  }

  function pausePlayer() {
    if (waState.active) {
      if (waState.playing) {
        waState.offset = getPlayerCurTime();
        stopWebAudioNodes();
        waState.playing = false;
      }
      state.isPlaying = false;
      syncPlayerUI();
      return;
    }
    el.audio?.pause();
  }

  function resumePlayer() {
    if (waState.active && waState.buffer) {
      startWebAudioPlayback(waState.url, waState.buffer, waState.offset || 0, true);
      return;
    }
    el.audio?.play().catch(() => {});
  }

  function togglePlayer() {
    if (isPlayerPaused()) resumePlayer();
    else pausePlayer();
  }

  function seekPlayerTo(sec) {
    const target = Math.max(0, Number(sec) || 0);
    if (waState.active && waState.buffer) {
      const clamped = waState.buffer.duration ? Math.min(target, waState.buffer.duration) : target;
      if (waState.playing) {
        startWebAudioPlayback(waState.url, waState.buffer, clamped, true);
      } else {
        waState.offset = clamped;
        syncPlayerUI();
      }
      return;
    }
    if (!el.audio) return;
    const d = Number.isFinite(el.audio.duration) ? el.audio.duration : 0;
    el.audio.currentTime = d > 0 ? Math.min(target, d) : target;
    syncPlayerUI();
  }

  function setPlayerSpeed(sp) {
    state.speed = Number(sp) || 1;
    if (waState.active && waState.buffer) {
      const cur = getPlayerCurTime();
      waState.rate = state.speed;
      if (waState.playing) {
        startWebAudioPlayback(waState.url, waState.buffer, cur, true);
      }
      return;
    }
    if (el.audio) el.audio.playbackRate = state.speed;
  }

  function getPreloadStatusLabel(proj = state.activeProject, canReorder = false) {
    const activeUrls = [];
    for (const t of (proj?.tracks || [])) {
      const av = activeVersion(t);
      if (av?.url) activeUrls.push(av.url);
    }
    if (activeUrls.length) {
      let ready = 0;
      for (const u of activeUrls) {
        const bufEntry = audioBufferCache.get(u);
        if (bufEntry?.buffer || (bufEntry?.failed && audioBlobCache.get(u)?.blobUrl)) ready += 1;
      }
      if (ready < activeUrls.length) {
        return `Preloading audio ${ready}/${activeUrls.length}…`;
      }
      if (activeUrls.length > 1) {
        return canReorder ? "Gapless audio ready · Drag ⋮⋮ to reorder" : "Gapless audio ready";
      }
    }
    return canReorder ? "Drag ⋮⋮ to reorder" : "";
  }

  function syncPreloadStatusUI() {
    const node = $("#proj-preload-status");
    const p = state.activeProject;
    if (!node || !p) return;
    const isOwner = (p.owner || "").toLowerCase() === state.user.toLowerCase();
    const canReorder = isOwner && (p.tracks || []).length > 1;
    node.textContent = getPreloadStatusLabel(p, canReorder);
  }

  async function preloadProjectAudio(proj) {
    if (!proj?.tracks?.length) return;
    const activeUrls = [];
    const altUrls = [];
    const seen = new Set();
    for (const t of proj.tracks) {
      const av = activeVersion(t);
      if (av?.url && !seen.has(av.url)) {
        seen.add(av.url);
        activeUrls.push(av.url);
      }
    }
    for (const t of proj.tracks) {
      for (const v of (t.versions || [])) {
        if (v?.url && !seen.has(v.url)) {
          seen.add(v.url);
          altUrls.push(v.url);
        }
      }
    }
    const queue = [...activeUrls, ...altUrls];
    if (!queue.length) return;
    syncPreloadStatusUI();
    let idx = 0;
    const workers = Math.min(3, queue.length);
    const runWorker = async () => {
      while (idx < queue.length) {
        const url = queue[idx++];
        await decodeAudioBuffer(url);
        if (state.activeProject?.id === proj.id) syncPreloadStatusUI();
      }
    };
    await Promise.all(Array.from({ length: workers }, () => runWorker()));
    preloadNextTrack();
  }

  function applyVolume(vol, muted = state.muted) {
    state.volume = Math.min(1, Math.max(0, Number(vol) || 0));
    state.muted = Boolean(muted);
    el.audio.volume = state.muted ? 0 : state.volume;
    el.audio.muted = state.muted;
    if (waState.masterGain) {
      waState.masterGain.gain.value = state.muted ? 0 : state.volume;
    }
    save("ephoria_proj_vol", String(state.volume));
    const deckVol = $("#deck-vol");
    if (deckVol) deckVol.value = String(state.muted ? 0 : state.volume);
    if (el.miniVol) el.miniVol.value = String(state.muted ? 0 : state.volume);
    const pipVol = state.pipWindow && !state.pipWindow.closed ? state.pipWindow.document.getElementById("pip-vol") : null;
    if (pipVol) pipVol.value = String(state.muted ? 0 : state.volume);
  }

  function nextTrackCandidate(proj = state.playingProject || state.activeProject, currentId = state.playingTrackId || state.activeTrackId) {
    const tracks = proj?.tracks || [];
    if (tracks.length <= 1) return null;
    if (state.queuedNextTrackId) {
      const queued = tracks.find((t) => t.id === state.queuedNextTrackId);
      if (queued && queued.id !== currentId) return queued;
    }
    const idx = tracks.findIndex((t) => t.id === currentId);
    if (state.shuffle) {
      const others = tracks.filter((t) => t.id !== currentId);
      const pick = others[Math.floor(Math.random() * others.length)] || tracks[0];
      if (proj && (proj.id === state.playingProject?.id || proj.id === state.activeProject?.id)) {
        state.queuedNextTrackId = pick?.id || null;
      }
      return pick;
    }
    if (idx >= 0 && idx + 1 < tracks.length) return tracks[idx + 1];
    if (state.loop) return tracks[0];
    return null;
  }

  function unlockStandbyDeck() {
    const aud = el.preloadAudio;
    if (!aud || aud.dataset.unlocked === "1") return;
    aud.dataset.unlocked = "1";
    if (!aud.paused) return;
    const hadSrc = Boolean(aud.getAttribute("src"));
    const prevMuted = aud.muted;
    aud.muted = true;
    if (!hadSrc) aud.src = SILENT_WAV_URI;
    const p = aud.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        if (aud === el.preloadAudio) {
          aud.pause();
          try { aud.currentTime = 0; } catch {}
          if (!hadSrc) {
            aud.removeAttribute("src");
            aud.load();
          }
        }
        aud.muted = prevMuted;
      }).catch(() => {
        aud.muted = prevMuted;
        delete aud.dataset.unlocked;
        if (!hadSrc) {
          aud.removeAttribute("src");
          aud.load();
        }
      });
    } else {
      aud.muted = prevMuted;
    }
  }

  function preloadNextTrack() {
    const nextTr = nextTrackCandidate();
    const nextVer = activeVersion(nextTr);
    if (!nextVer?.url) return;
    decodeAudioBuffer(nextVer.url);
    if (el.preloadAudio && !outgoingPauseTimer && el.preloadAudio.dataset.srcUrl !== nextVer.url) {
      const resolved = getCachedAudioUrl(nextVer.url);
      el.preloadAudio.dataset.srcUrl = nextVer.url;
      el.preloadAudio.preload = "auto";
      el.preloadAudio.src = resolved;
      el.preloadAudio.volume = state.muted ? 0 : state.volume;
      el.preloadAudio.playbackRate = state.speed;
      el.preloadAudio.load();
    }
  }

  function preloadTrackVersions(track) {
    for (const v of (track?.versions || [])) {
      if (v?.url) decodeAudioBuffer(v.url);
    }
  }

  function loadTrackAudio(track, autoPlay = false, seekSec = null, proj = state.activeProject, opts = {}) {
    const v = activeVersion(track);
    if (!v) return;
    if (autoPlay) {
      unlockStandbyDeck();
      ensureAudioCtx();
    }

    const prevPlayingId = state.playingTrackId;
    if (proj) {
      state.playingProject = proj;
      state.playingTrackId = track.id;
      state.miniClosed = false;
    }
    if (prevPlayingId !== track.id) state.queuedNextTrackId = null;
    preloadTrackVersions(track);

    const decodedBuf = audioBufferCache.get(v.url)?.buffer;
    if (decodedBuf) {
      clearOutgoingDeckTimer();
      transitionInFlight = false;
      waState.active = true;
      try { if (el.audio && !el.audio.paused) el.audio.pause(); } catch {}
      try { if (el.preloadAudio && !el.preloadAudio.paused) el.preloadAudio.pause(); } catch {}
      if (!v.duration && decodedBuf.duration > 0) v.duration = Math.round(decodedBuf.duration);
      const sameWa = waState.url === v.url;
      state.playingSrcUrl = v.url;
      const startAt = seekSec !== null ? seekSec : (sameWa ? waState.offset : 0);
      if (startWebAudioPlayback(v.url, decodedBuf, startAt, autoPlay)) {
        preloadNextTrack();
        syncPlayerUI();
        return;
      }
    }

    decodeAudioBuffer(v.url);
    deactivateWebAudio();

    // Smooth zero-cut A/B version switch while already playing
    if (opts.smoothSwitch && autoPlay && el.preloadAudio && seekSec !== null && !outgoingPauseTimer) {
      const targetSrc = getCachedAudioUrl(v.url);
      const oldAudio = el.audio;
      const newAudio = el.preloadAudio;
      newAudio.dataset.srcUrl = v.url;
      newAudio.preload = "auto";
      newAudio.src = targetSrc;
      newAudio.playbackRate = state.speed;
      newAudio.volume = state.muted ? 0 : state.volume;
      newAudio.muted = state.muted;
      state.playingSrcUrl = v.url;
      const finishSwitch = () => {
        const target = Number.isFinite(newAudio.duration) ? Math.min(seekSec, newAudio.duration) : seekSec;
        try { newAudio.currentTime = Math.max(0, target); } catch {}
        el.audio = newAudio;
        el.preloadAudio = oldAudio;
        newAudio.play().catch(() => {});
        try { oldAudio.pause(); } catch {}
        preloadNextTrack();
        syncPlayerUI();
      };
      if (newAudio.readyState >= 1) finishSwitch();
      else newAudio.addEventListener("loadedmetadata", finishSwitch, { once: true });
      return;
    }

    // Instant deck swap when the requested track is already buffered in el.preloadAudio
    if (el.preloadAudio && el.preloadAudio.dataset.srcUrl === v.url && el.preloadAudio.readyState >= 2 && (seekSec === null || seekSec === 0) && !outgoingPauseTimer) {
      const oldAudio = el.audio;
      const nextAudio = el.preloadAudio;
      try { oldAudio.pause(); } catch {}
      try { nextAudio.currentTime = 0; } catch {}
      nextAudio.playbackRate = state.speed;
      nextAudio.volume = state.muted ? 0 : state.volume;
      nextAudio.muted = state.muted;
      el.audio = nextAudio;
      el.preloadAudio = oldAudio;
      state.playingSrcUrl = v.url;
      if (autoPlay) nextAudio.play().catch(() => {});
      preloadNextTrack();
      syncPlayerUI();
      return;
    }

    clearOutgoingDeckTimer();
    transitionInFlight = false;
    if (el.preloadAudio && !el.preloadAudio.paused) {
      try { el.preloadAudio.pause(); } catch {}
    }

    const sameSrc = state.playingSrcUrl === v.url;
    if (!sameSrc) {
      state.playingSrcUrl = v.url;
      el.audio.src = getCachedAudioUrl(v.url);
      el.audio.preload = "auto";
      el.audio.playbackRate = state.speed;
      el.audio.volume = state.muted ? 0 : state.volume;
      el.audio.muted = state.muted;
      if (seekSec !== null && seekSec > 0) {
        const applySeek = () => {
          const target = Number.isFinite(el.audio.duration) ? Math.min(seekSec, el.audio.duration) : seekSec;
          el.audio.currentTime = Math.max(0, target);
          if (autoPlay && el.audio.paused) el.audio.play().catch(() => {});
        };
        if (el.audio.readyState >= 1) applySeek();
        else el.audio.addEventListener("loadedmetadata", applySeek, { once: true });
      }
    } else if (seekSec !== null) {
      const applySameSeek = () => {
        const target = Number.isFinite(el.audio.duration) ? Math.min(seekSec, el.audio.duration) : seekSec;
        el.audio.currentTime = Math.max(0, target);
      };
      if (el.audio.readyState >= 1) applySameSeek();
      else el.audio.addEventListener("loadedmetadata", applySameSeek, { once: true });
    }
    if (autoPlay) el.audio.play().catch(() => {});
    preloadNextTrack();
    syncPlayerUI();
  }

  function previewTransition(track, leadSec = 8) {
    const p = state.activeProject || state.playingProject;
    if (!p || !track) return;
    const ver = activeVersion(track);
    if (!ver?.url) return;
    unlockStandbyDeck();
    ensureAudioCtx();

    const tracks = p.tracks || [];
    const idx = tracks.findIndex((t) => t.id === track.id);
    const followTrack = state.shuffle
      ? nextTrackCandidate(p, track.id)
      : (idx >= 0 && idx + 1 < tracks.length ? tracks[idx + 1] : (state.loop ? tracks[0] : null));
    if (!followTrack) {
      toast("Select a track before the last track to preview a transition.");
      return;
    }

    state.activeTrackId = track.id;
    state.playingProject = p;
    state.playingTrackId = track.id;
    state.queuedNextTrackId = followTrack.id;
    state.pinnedTs = null;

    const same = state.playingSrcUrl === ver.url;
    const knownDur = (same ? getPlayerDuration(ver) : 0) || audioBufferCache.get(ver.url)?.buffer?.duration || Number(ver.duration) || 0;
    if (knownDur > 0) {
      const startAt = Math.max(0, knownDur - Math.min(leadSec, Math.max(2, knownDur * 0.65)));
      loadTrackAudio(track, true, startAt, p);
      renderProject();
    } else {
      loadTrackAudio(track, false, 0, p);
      renderProject();
      const onMeta = () => {
        const d = getPlayerDuration(ver);
        const startAt = d > 0 ? Math.max(0, d - Math.min(leadSec, Math.max(2, d * 0.65))) : 0;
        seekPlayerTo(startAt);
        resumePlayer();
        preloadNextTrack();
      };
      if (waState.active && waState.buffer) onMeta();
      else if (el.audio.readyState >= 1) onMeta();
      else el.audio.addEventListener("loadedmetadata", onMeta, { once: true });
    }
  }

  function renderProject() {
    const p = state.activeProject;
    if (!p) return;
    const isOwner = (p.owner || "").toLowerCase() === state.user.toLowerCase();
    const tr = activeTrack();
    const ver = activeVersion(tr);
    if (tr && (tr.versions || []).length > 1) preloadTrackVersions(tr);
    const samePlaying = ver && state.playingSrcUrl === ver.url;
    const dur = samePlaying ? getPlayerDuration(ver) : (ver?.duration || 0);
    const cur = samePlaying ? getPlayerCurTime() : 0;
    const pct = dur > 0 ? cur / dur : 0;

    const peaks = ver?.peaks || Array.from({ length: 64 }, (_, i) => 0.35 + 0.5 * Math.abs(Math.sin(i * 0.4)));
    const buildWavePins = (track, duration) => {
      if (!duration || duration <= 0) return "";
      return (track?.comments || [])
        .filter((c) => c.timestamp !== null && c.timestamp !== undefined)
        .map((c) => {
          const leftPct = Math.min(99, Math.max(1, (c.timestamp / duration) * 100));
          const alignCls = leftPct < 16 ? " is-left" : leftPct > 84 ? " is-right" : "";
          const snippet = String(c.body || "").slice(0, 120) + (String(c.body || "").length > 120 ? "…" : "");
          return `<button type="button" class="wave-pin${alignCls}" style="left:${leftPct.toFixed(2)}%" data-action="jump" data-sec="${c.timestamp}" data-cid="${esc(c.id || "")}" aria-label="${esc(c.author)} at ${fmtTime(c.timestamp)}: ${esc(snippet)}"><span class="wave-pin-pop"><strong>@${esc(c.author)} · ${fmtTime(c.timestamp)}</strong>${esc(snippet)}</span></button>`;
        })
        .join("");
    };
    const pinsHtml = ver && dur > 0 ? buildWavePins(tr, dur) : "";

    const deckVerHtml = isOwner && state.verUploadOpen && tr
      ? `<div class="deck-ver-upload" id="deck-ver-upload">
           <div class="proj-inline-head">
             <span class="field-label">Upload new mix version for ${esc(tr.title)} <span class="optional">(.mp3 · max 25 MB)</span></span>
             <button type="button" class="icon-btn" id="deck-ver-close" aria-label="Close">×</button>
           </div>
           <div class="dropzone" id="deck-ver-zone" tabindex="0" role="button" aria-label="Drop .mp3 file or click to browse">
             <input type="file" id="deck-ver-input" accept=".mp3,audio/mpeg" hidden />
             <div id="deck-ver-empty" class="dz-empty"${state.verUploadDraft ? " hidden" : ""}>Drop .mp3 mix version or click to browse</div>
             <div class="upload-progress" id="deck-ver-progress" hidden>
               <div class="upload-progress-meta"><span class="up-label">Uploading…</span><span class="mono-small up-pct">0%</span></div>
               <div class="upload-progress-track"><div class="upload-progress-fill"></div></div>
             </div>
             <div id="deck-ver-filled" class="dz-filled"${state.verUploadDraft ? "" : " hidden"}>
               <div class="dz-row">
                 <span id="deck-ver-name" class="mono-small">${esc(state.verUploadDraft?.originalName || "")}</span>
                 <button type="button" class="text-btn" id="deck-ver-remove">Remove</button>
               </div>
             </div>
           </div>
           <div class="deck-ver-form-row">
             <input type="text" id="deck-ver-label" class="input" placeholder="v${(tr.versions || []).length + 1} · Mix update" value="${esc(state.verUploadLabel || `v${(tr.versions || []).length + 1} · Mix update`)}" maxlength="60" />
             <button type="button" class="btn btn-secondary btn-sm" id="deck-ver-cancel">Cancel</button>
             <button type="button" class="btn btn-primary btn-sm" id="deck-ver-save"${state.verUploadDraft ? "" : " disabled"}>Save version</button>
           </div>
           <p class="field-error" id="deck-ver-error" hidden></p>
         </div>`
      : "";

    const deckHtml = tr && ver
      ? `<section class="player-deck">
           <div class="deck-top">
             <div class="deck-track-info">
               <h2 class="deck-track-title">${esc(tr.title)}</h2>
               <div class="deck-track-meta">${[tr.bpm ? `${tr.bpm} BPM` : "", tr.key || "", ver.label].filter(Boolean).map(esc).join(" · ")}</div>
             </div>
             <div class="version-bar">
               ${(tr.versions || []).length > 1 ? (tr.versions || []).map((v) => {
                 const vc = Array.isArray(v.votes) ? v.votes.length : 0;
                 return `<button type="button" class="ver-pill${v.id === ver.id ? " active" : ""}" data-action="switch-ver" data-vid="${esc(v.id)}">${esc(v.label)}${vc ? ` · ${vc}` : ""}</button>`;
               }).join("") : ""}
               ${(tr.versions || []).length > 1 ? `<button type="button" class="ver-pill" data-action="ab-toggle" title="A/B compare (V)">A/B</button>` : ""}
               ${(() => {
                 const meKey = state.user.toLowerCase();
                 const votes = Array.isArray(ver.votes) ? ver.votes : [];
                 const voted = meKey && votes.includes(meKey);
                 return `<button type="button" class="ver-pill${voted ? " active" : ""}" data-action="vote-ver" data-vid="${esc(ver.id)}" title="Vote for this mix">▲ ${votes.length}</button>`;
               })()}
               ${isOwner ? `<button type="button" class="ver-pill${state.verUploadOpen ? " active" : ""}" data-action="add-ver">${state.verUploadOpen ? "Close upload" : "+ Version"}</button>` : ""}
             </div>
           </div>

           ${deckVerHtml}

           <div class="wave-stage">
             <div class="wave-wrap" id="main-wave" role="slider" aria-label="Seek waveform">
               ${peaks.map((pk, idx) => `<span class="wave-bar${idx / peaks.length <= pct ? " played" : ""}" style="height:${Math.max(14, Math.round(pk * 100))}%"></span>`).join("")}
             </div>
             <div class="wave-pins">${pinsHtml}</div>
           </div>

           <div class="transport">
             <div class="transport-left">
               <button type="button" class="icon-btn" data-action="prev-track" aria-label="Previous track">
                 <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>
               </button>
               <button type="button" class="play-circle" id="deck-play" data-action="toggle-play" aria-label="Play or pause">
                 ${state.isPlaying && samePlaying ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>` : `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`}
               </button>
               <button type="button" class="icon-btn" data-action="next-track" aria-label="Next track">
                 <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>
               </button>
               <button type="button" class="btn btn-secondary btn-sm${state.shuffle ? " active" : ""}" data-action="toggle-shuffle">Shuffle</button>
               <button type="button" class="btn btn-secondary btn-sm${state.loop ? " active" : ""}" data-action="toggle-loop">Loop</button>
               ${nextTrackCandidate(p, tr.id) ? `<button type="button" class="btn btn-secondary btn-sm" data-action="preview-transition" title="Jump to last 8s to preview transition into next track">Transition →</button>` : ""}
               <span class="time-readout" id="deck-time">${fmtTime(cur)} / ${fmtTime(dur)}</span>
             </div>

             <div class="transport-right">
               <div class="vol-wrap">
                 <button type="button" class="icon-btn" id="deck-mute" data-action="toggle-mute" aria-label="Mute or unmute" title="Volume">
                   <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                 </button>
                 <input type="range" id="deck-vol" class="vol-range" min="0" max="1" step="0.02" value="${state.muted ? 0 : state.volume}" aria-label="Volume" />
               </div>
               <select class="speed-select" id="speed-select" aria-label="Playback speed">
                 ${[0.75, 1, 1.25, 1.5].map((sp) => `<option value="${sp}"${state.speed === sp ? " selected" : ""}>${sp}×</option>`).join("")}
               </select>
               ${p.allowDownload ? `<a class="btn btn-secondary btn-sm" href="/api/download/${encodeURIComponent(ver.filename)}${/^https:\/\//i.test(ver.url || "") ? `?url=${encodeURIComponent(ver.url)}&name=${encodeURIComponent(ver.originalName || ver.filename)}` : ""}" download>Download .mp3</a>` : ""}
             </div>
           </div>
         </section>`
      : `<div class="empty-state" id="proj-empty-tracks"><p class="empty-title">No tracks yet</p><p class="empty-desc">Drop .mp3 files here or click below to upload in bulk.</p>${isOwner ? `<button type="button" class="btn btn-primary" data-action="add-track">${state.projUploadOpen ? "Hide uploader" : "+ Add .mp3 tracks"}</button>` : ""}</div>`;

    const canReorderTracks = isOwner && (p.tracks || []).length > 1;
    const tracksHtml = (p.tracks || [])
      .map((t, idx) => {
        const av = activeVersion(t);
        const isActive = tr && t.id === tr.id;
        return `<div class="track-row${isActive ? " active" : ""}${canReorderTracks ? " has-drag" : ""}" data-tid="${esc(t.id)}"${canReorderTracks ? ` draggable="true"` : ""}>
          ${canReorderTracks ? `<button type="button" class="track-drag-handle" title="Drag to reorder (or Alt+Up/Down)" aria-label="Drag track ${idx + 1} to reorder">⋮⋮</button>` : ""}
          <div class="track-num">${isActive && state.isPlaying && samePlaying ? "❚❚" : idx + 1}</div>
          <div class="track-info">
            <span class="track-name">${esc(t.title)}</span>
            <span class="track-sub">${[t.bpm ? `${t.bpm} BPM` : "", t.key || "", (t.versions || []).length > 1 ? `${t.versions.length} versions` : "", (t.comments || []).length ? `${t.comments.length} note${t.comments.length === 1 ? "" : "s"}` : ""].filter(Boolean).map(esc).join(" · ") || "—"}</span>
          </div>
          <div class="track-right">
            ${isOwner ? `<button type="button" class="text-btn" data-action="edit-track" data-tid="${esc(t.id)}">Edit</button><button type="button" class="icon-btn" data-action="del-track" data-tid="${esc(t.id)}" aria-label="Delete track">×</button>` : ""}
            <span class="track-dur">${fmtTime(av?.duration || 0)}</span>
          </div>
        </div>`;
      })
      .join("");

    const inlineProjUploadHtml = isOwner && (state.projUploadOpen || state.projUploadQueue.length)
      ? `<section class="proj-inline-upload" id="proj-inline-upload">
           <div class="proj-inline-head">
             <span class="field-label">Bulk upload .mp3 tracks <span class="optional">(max 25 MB each · drag rows to order)</span></span>
             <button type="button" class="icon-btn" id="proj-up-close" aria-label="Close uploader">×</button>
           </div>
           <div class="dropzone upload-dropzone" id="proj-audio-zone" tabindex="0" role="button" aria-label="Drop .mp3 tracks or click to browse">
             <input type="file" id="proj-audio-input" accept=".mp3,audio/mpeg" multiple hidden />
             <div class="dz-empty">
               <strong>Drop .mp3 files here or click to browse</strong>
               <span class="dz-sub">Queue multiple tracks at once and drag to arrange order</span>
             </div>
           </div>
           <div id="proj-up-wrap" class="up-queue-wrap"${state.projUploadQueue.length ? "" : " hidden"}>
             <div class="up-queue-head">
               <span class="mono-small" id="proj-up-summary"></span>
               <button type="button" class="text-btn" id="proj-up-clear">Clear queue</button>
             </div>
             <div id="proj-up-list" class="up-track-list" aria-live="polite"></div>
           </div>
           <p class="field-error" id="proj-up-error" hidden></p>
           <div class="proj-inline-foot"${state.projUploadQueue.length ? "" : " hidden"} id="proj-up-foot">
             <button type="button" class="btn btn-secondary btn-sm" id="proj-up-cancel">Cancel</button>
             <button type="button" class="btn btn-primary btn-sm" id="proj-up-submit">Add tracks</button>
           </div>
         </section>`
      : "";

    const linksHtml = (p.links || []).length
      ? `<div class="links-row">${p.links.map((l) => `<a class="ext-pill" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.label || l.platform)}</a>`).join("")}</div>`
      : "";

    const showLiner = Boolean(tr && (isOwner || (tr.notes || "").trim()));
    const notesAndComments = tr
      ? `<section class="lower-grid${showLiner ? "" : " single-col"}">
           ${showLiner ? `<div class="panel">
             <div class="panel-head">
               <h3 class="section-title">Liner notes</h3>
               ${isOwner ? `<button type="button" class="text-btn" id="save-notes-btn">Save</button>` : ""}
             </div>
             ${isOwner
               ? `<textarea id="track-notes-input" class="textarea" rows="6" placeholder="Arrangement notes, chord changes, lyrics, mix checklist…">${esc(tr.notes || "")}</textarea>`
               : `<p class="notes-box">${esc(tr.notes || "")}</p>`}
           </div>` : ""}

           <div class="panel">
             <div class="panel-head">
               <h3 class="section-title">Feedback (${(tr.comments || []).length})</h3>
               <button type="button" class="ts-btn" id="pin-comment-ts">${state.pinnedTs !== null ? `Pinned @ ${fmtTime(state.pinnedTs)} ×` : `Pin ${fmtTime(cur)}`}</button>
             </div>
             <form id="comment-form" class="links-stack">
               <input type="text" id="comment-input" class="input" placeholder="Add feedback…" maxlength="1000" required />
               <div class="dz-row">
                 <span></span>
                 <button type="submit" class="btn btn-primary btn-sm">Post</button>
               </div>
             </form>
             <div class="comment-list">
               ${(() => {
                 const allComments = tr.comments || [];
                 const topLevel = allComments.filter((c) => !c.parentId);
                 const repliesMap = new Map();
                 for (const c of allComments) {
                   if (!c.parentId) continue;
                   if (!repliesMap.has(c.parentId)) repliesMap.set(c.parentId, []);
                   repliesMap.get(c.parentId).push(c);
                 }
                 return topLevel.map((c) => {
                   const isSelfCm = c.author.toLowerCase() === state.user.toLowerCase();
                   const canDel = isSelfCm || isOwner || isModUser();
                   const replies = repliesMap.get(c.id) || [];
                   const repliesHtml = replies.length
                     ? `<div class="comment-replies">${replies.map((r) => {
                         const isSelfReply = r.author.toLowerCase() === state.user.toLowerCase();
                         const canDelReply = isSelfReply || isOwner || isModUser();
                         return `<div class="comment-reply" data-cid="${esc(r.id || "")}">
                           <div class="comment-meta">
                             <span class="reply-arrow" aria-hidden="true">↳</span>
                             <a href="#/u/${encodeURIComponent(r.author)}" class="comment-author profile-link">${esc(r.author)}</a>
                             ${state.account && !isSelfReply ? `<button type="button" class="text-btn" data-action="report-comment" data-cid="${esc(r.id)}" data-author="${esc(r.author)}">Report</button>` : ""}
                             ${canDelReply ? `<button type="button" class="text-btn" data-action="del-comment" data-cid="${esc(r.id)}">Delete</button>` : ""}
                           </div>
                           <p class="comment-text">${renderMentions(r.body)}</p>
                         </div>`;
                       }).join("")}</div>`
                     : "";
                   return `<div class="comment-row" data-cid="${esc(c.id || "")}">
                     <div class="comment-meta">
                       <a href="#/u/${encodeURIComponent(c.author)}" class="comment-author profile-link">${esc(c.author)}</a>
                       ${c.timestamp !== null && c.timestamp !== undefined ? `<button type="button" class="ts-btn" data-action="jump" data-sec="${c.timestamp}">@${fmtTime(c.timestamp)}</button>` : ""}
                       <button type="button" class="text-btn" data-action="reply-comment" data-cid="${esc(c.id)}" data-author="${esc(c.author)}">Reply</button>
                       ${state.account && !isSelfCm ? `<button type="button" class="text-btn" data-action="report-comment" data-cid="${esc(c.id)}" data-author="${esc(c.author)}">Report</button>` : ""}
                       ${canDel ? `<button type="button" class="text-btn" data-action="del-comment" data-cid="${esc(c.id)}">Delete</button>` : ""}
                     </div>
                     <p class="comment-text">${renderMentions(c.body)}</p>
                     ${repliesHtml}
                     <form class="reply-form-wrap" data-reply-for="${esc(c.id)}" hidden>
                       <input type="text" class="input reply-input" placeholder="Reply to @${esc(c.author)}…" maxlength="1000" required />
                       <div class="reply-form-actions">
                         <button type="button" class="text-btn" data-action="reply-cancel" data-cid="${esc(c.id)}">Cancel</button>
                         <button type="submit" class="btn btn-primary btn-sm">Reply</button>
                       </div>
                     </form>
                   </div>`;
                 }).join("") || `<p class="notes-box">No notes yet.</p>`;
               })()}
             </div>
           </div>
         </section>`
      : "";

    const contribsHtml = (p.contributors || []).length
      ? `<div class="proj-contributors"><span>Contributors:</span>${p.contributors.map((c) => {
          const role = p.contributorRoles?.[String(c).toLowerCase()];
          return `<span class="contrib-pill"><a href="#/u/${encodeURIComponent(c)}" class="profile-link">@${esc(c)}</a>${role ? `<span class="contrib-role">${esc(role)}</span>` : ""}</span>`;
        }).join("")}</div>`
      : "";

    const modBarHtml = isModUser()
      ? `<div class="mod-inline-bar">
          <span class="mod-tag">Mod</span>
          ${p.visibility === "public"
            ? `<button type="button" class="btn btn-secondary btn-sm" data-action="${p.featured ? "mod-unfeature" : "mod-feature"}">${p.featured ? "Remove featured" : "Feature in feed"}</button>
               <button type="button" class="btn btn-secondary btn-sm" data-action="${p.isPotd ? "mod-clear-potd" : "mod-potd"}">${p.isPotd ? "Unpin POTD" : "Set Project of the Day"}</button>`
            : `<span class="mono-small">Public projects can be featured on feeds</span>`}
          ${!isOwner ? `<button type="button" class="btn btn-secondary btn-sm" data-action="mod-del-proj">Remove project</button>` : ""}
        </div>`
      : "";

    el.projectContent.innerHTML = `
      <section class="proj-hero">
        <div class="proj-cover-wrap">
          ${p.cover ? `<img src="${esc(p.cover.url)}" alt="${esc(p.title)}" />` : `<span class="sleeve-blank">${esc(p.title)}</span>`}
        </div>
        <div class="proj-hero-info">
          <div class="proj-eyebrow-row">
            <span class="vis-pill${p.visibility === "public" ? " public" : ""}">${esc(p.visibility)}</span>
            ${p.featured ? `<span class="mod-tag is-solid">Featured</span>` : ""}
            ${p.isPotd ? `<span class="mod-tag">Project of the Day</span>` : ""}
            <a href="#/u/${encodeURIComponent(p.owner || p.artist)}" class="profile-link">${esc(p.artist)}</a>
            <span>·</span>
            <span>${p.trackCount} ${p.trackCount === 1 ? "track" : "tracks"}</span>
            ${p.totalDuration ? `<span>·</span><span>${fmtTime(p.totalDuration)}</span>` : ""}
          </div>
          <h1 class="proj-title">${esc(p.title)}</h1>
          ${contribsHtml}
          ${p.description ? `<p class="proj-desc">${renderMentions(p.description)}</p>` : ""}
          ${linksHtml}
          <div class="proj-actions">
            <button type="button" class="btn btn-secondary" data-action="share">Copy link</button>
            ${p.visibility === "public" ? (() => {
              const reposts = Array.isArray(p.reposts) ? p.reposts : [];
              const meKey = state.user.toLowerCase();
              const hasReposted = meKey && reposts.some((r) => String(r.handle || "").toLowerCase() === meKey);
              return `<button type="button" class="btn ${hasReposted ? "btn-primary" : "btn-secondary"}" data-action="repost-proj">${hasReposted ? "Reposted" : "Repost"}${reposts.length ? ` (${reposts.length})` : ""}</button>`;
            })() : ""}
            ${isOwner ? `<button type="button" class="btn btn-primary" data-action="add-track">${state.projUploadOpen ? "Hide uploader" : "+ Add tracks"}</button>` : ""}
            ${isOwner ? `<button type="button" class="btn btn-secondary" data-action="edit-proj">Edit</button>` : ""}
            ${isOwner ? `<button type="button" class="btn btn-secondary" data-action="del-proj">Delete</button>` : ""}
            ${!isOwner && state.account ? `<button type="button" class="btn btn-secondary" data-action="report-proj">Report</button>` : ""}
          </div>
          ${modBarHtml}
        </div>
      </section>

      ${deckHtml}

      ${inlineProjUploadHtml}

      ${(p.tracks.length > 1 || (isOwner && p.tracks.length)) ? `<div class="section-head"><h2 class="section-title">Tracklist</h2><span class="mono-small" id="proj-preload-status">${esc(getPreloadStatusLabel(p, canReorderTracks))}</span></div><div class="tracklist" id="proj-tracklist">${tracksHtml}</div>` : ""}

      ${notesAndComments}
    `;

    // Wire dynamic inline track uploader & tracklist drag-reorder
    if (isOwner) {
      const renderProjQueue = () => {
        const listEl = $("#proj-up-list");
        const wrapEl = $("#proj-up-wrap");
        const sumEl = $("#proj-up-summary");
        const subBtn = $("#proj-up-submit");
        const footEl = $("#proj-up-foot");
        if (footEl) footEl.hidden = state.projUploadQueue.length === 0;
        renderTrackQueueDOM(listEl, wrapEl, sumEl, state.projUploadQueue, subBtn, (q) => {
          const n = q.filter((x) => x.status === "ready").length;
          return n ? `Add ${n} ${n === 1 ? "track" : "tracks"}` : "Add tracks";
        });
      };

      const handleProjAudioFiles = (files) => {
        if (!files?.length) return;
        state.projUploadOpen = true;
        const rejected = [];
        const added = [];
        for (const f of files) {
          const ext = f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".")).toLowerCase() : "";
          if (ext !== ".mp3") {
            rejected.push(`${f.name} (not .mp3)`);
            continue;
          }
          if (f.size > MAX_MP3) {
            rejected.push(`${f.name} (> 25 MB)`);
            continue;
          }
          const item = makeQueueItem(f, state.projUploadQueue.length + added.length);
          state.projUploadQueue.push(item);
          added.push(item);
        }
        if (!$("#proj-inline-upload")) {
          renderProject();
        } else {
          renderProjQueue();
        }
        const errEl = $("#proj-up-error");
        if (rejected.length && errEl) {
          errEl.hidden = false;
          errEl.textContent = `Skipped: ${rejected.join(", ")}. Only .mp3 files up to 25 MB are supported.`;
        }
        if (added.length) {
          processAudioQueue(
            state.projUploadQueue,
            $("#proj-up-list"),
            $("#proj-up-summary"),
            $("#proj-up-submit"),
            (q) => {
              const n = q.filter((x) => x.status === "ready").length;
              return n ? `Add ${n} ${n === 1 ? "track" : "tracks"}` : "Add tracks";
            }
          );
        }
      };

      if ($("#proj-inline-upload")) {
        renderProjQueue();
        const zone = $("#proj-audio-zone");
        const inp = $("#proj-audio-input");
        zone?.addEventListener("click", (e) => { if (!e.target.closest("button")) inp?.click(); });
        inp?.addEventListener("change", () => {
          const files = [...(inp.files || [])];
          inp.value = "";
          handleProjAudioFiles(files);
        });
        bindDropzone(zone, handleProjAudioFiles, { onActivate: () => inp?.click() });
        wireQueueInteractions($("#proj-up-list"), () => state.projUploadQueue, renderProjQueue, () => {
          processAudioQueue(
            state.projUploadQueue,
            $("#proj-up-list"),
            $("#proj-up-summary"),
            $("#proj-up-submit"),
            (q) => {
              const n = q.filter((x) => x.status === "ready").length;
              return n ? `Add ${n} ${n === 1 ? "track" : "tracks"}` : "Add tracks";
            }
          );
        });
        const closeProjUpload = () => {
          state.projUploadOpen = false;
          state.projUploadQueue = [];
          renderProject();
        };
        $("#proj-up-close")?.addEventListener("click", closeProjUpload);
        $("#proj-up-cancel")?.addEventListener("click", closeProjUpload);
        $("#proj-up-clear")?.addEventListener("click", () => {
          state.projUploadQueue = [];
          renderProjQueue();
        });
        $("#proj-up-submit")?.addEventListener("click", async () => {
          const errEl = $("#proj-up-error");
          if (errEl) errEl.hidden = true;
          const busy = state.projUploadQueue.some((x) => x.status === "uploading" || x.status === "queued");
          if (busy) return;
          if (state.projUploadQueue.some((x) => x.status === "error")) {
            if (errEl) { errEl.hidden = false; errEl.textContent = "Retry or remove failed tracks first."; }
            return;
          }
          const ready = state.projUploadQueue.filter((x) => x.status === "ready" && x.uploaded);
          if (!ready.length) return;
          const btn = $("#proj-up-submit");
          if (btn) { btn.disabled = true; btn.textContent = `Adding ${ready.length}…`; }
          try {
            let latestProj = p;
            let lastTrackId = null;
            for (const item of ready) {
              const res = await api(`/api/projects/${p.id}/tracks`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  user: state.user,
                  title: item.title.trim() || cleanTrackTitleFromFile(item.file.name),
                  bpm: item.bpm.trim(),
                  key: item.key.trim(),
                  versionLabel: item.versionLabel.trim() || "v1 · Initial mix",
                  audio: item.uploaded,
                }),
              });
              if (res?.project) latestProj = res.project;
              if (res?.track) lastTrackId = res.track.id;
            }
            state.activeProject = latestProj;
            if (!state.activeTrackId || p.tracks.length === 0) state.activeTrackId = lastTrackId || latestProj.tracks[0]?.id || null;
            state.projUploadQueue = [];
            state.projUploadOpen = false;
            toast(`Added ${ready.length} ${ready.length === 1 ? "track" : "tracks"}`);
            if (activeTrack()) loadTrackAudio(activeTrack(), false, 0);
            renderProject();
            preloadProjectAudio(state.activeProject);
          } catch (err) {
            if (errEl) { errEl.hidden = false; errEl.textContent = err.message; }
            if (btn) { btn.disabled = false; btn.textContent = `Add ${ready.length} ${ready.length === 1 ? "track" : "tracks"}`; }
          }
        });
      }

      const commitTrackOrder = async (fromIdx, toIdx) => {
        if (!p.tracks || fromIdx === toIdx) return;
        const prevTracks = p.tracks.slice();
        const [moved] = p.tracks.splice(fromIdx, 1);
        if (!moved) return;
        p.tracks.splice(toIdx, 0, moved);
        state.queuedNextTrackId = null;
        renderProject();
        try {
          const res = await api(`/api/projects/${p.id}/tracks/reorder`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user: state.user, order: p.tracks.map((t) => t.id) }),
          });
          state.activeProject = res.project;
          state.queuedNextTrackId = null;
          preloadNextTrack();
          toast("Track order saved");
        } catch (err) {
          p.tracks = prevTracks;
          renderProject();
          toast(err.message);
        }
      };

      const tlEl = $("#proj-tracklist");
      if (tlEl) {
        bindDropzone(tlEl, handleProjAudioFiles);
        if (canReorderTracks) {
          bindSortableList(tlEl, ".track-row", ".track-drag-handle", commitTrackOrder);
          tlEl.addEventListener("keydown", (e) => {
            const handle = e.target.closest(".track-drag-handle");
            if (!handle || !e.altKey) return;
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            const row = handle.closest(".track-row");
            const idx = p.tracks.findIndex((t) => t.id === row?.dataset.tid);
            const nextIdx = e.key === "ArrowUp" ? idx - 1 : idx + 1;
            if (idx >= 0 && nextIdx >= 0 && nextIdx < p.tracks.length) {
              commitTrackOrder(idx, nextIdx);
            }
          });
        }
      }
      bindDropzone($("#proj-empty-tracks"), handleProjAudioFiles);

      // Inline + Version uploader inside Player Deck
      if (state.verUploadOpen && $("#deck-ver-upload") && tr) {
        const dvZone = $("#deck-ver-zone");
        const dvInp = $("#deck-ver-input");
        const dvProg = $("#deck-ver-progress");
        const dvEmpty = $("#deck-ver-empty");
        const dvFilled = $("#deck-ver-filled");
        const dvName = $("#deck-ver-name");
        const dvErr = $("#deck-ver-error");
        const dvSave = $("#deck-ver-save");
        const dvLabel = $("#deck-ver-label");

        const handleDeckVerFile = async (f) => {
          if (!f) return;
          if (dvErr) dvErr.hidden = true;
          if (dvEmpty) dvEmpty.hidden = true;
          if (dvFilled) dvFilled.hidden = true;
          if (dvSave) dvSave.disabled = true;
          try {
            const [uploaded, analyzed] = await Promise.all([
              uploadFile(f, "audio", (pct, total, loaded) => {
                const mb = (b) => (b / (1024 * 1024)).toFixed(1);
                const lbl = pct >= 100 ? "Processing & saving…" : `Uploading ${mb(loaded)} / ${mb(total)} MB`;
                setUploadProgress(dvProg, pct, lbl);
              }),
              extractAudioPeaks(f, 64),
            ]);
            setUploadProgress(dvProg, null);
            if (analyzed?.peaks?.length >= 16) uploaded.peaks = analyzed.peaks;
            if (analyzed?.duration > 0 && !uploaded.duration) uploaded.duration = analyzed.duration;
            state.verUploadDraft = uploaded;
            if (dvName) dvName.textContent = uploaded.originalName;
            if (dvFilled) dvFilled.hidden = false;
            if (dvSave) dvSave.disabled = false;
          } catch (err) {
            setUploadProgress(dvProg, null);
            if (dvEmpty) dvEmpty.hidden = false;
            if (dvErr) { dvErr.hidden = false; dvErr.textContent = err.message; }
          }
        };

        dvZone?.addEventListener("click", (e) => { if (!e.target.closest("button")) dvInp?.click(); });
        dvInp?.addEventListener("change", () => {
          const f = dvInp.files?.[0];
          dvInp.value = "";
          handleDeckVerFile(f);
        });
        bindDropzone(dvZone, (files) => { if (files[0]) handleDeckVerFile(files[0]); }, { onActivate: () => dvInp?.click() });
        $("#deck-ver-remove")?.addEventListener("click", (e) => {
          e.stopPropagation();
          state.verUploadDraft = null;
          if (dvFilled) dvFilled.hidden = true;
          if (dvEmpty) dvEmpty.hidden = false;
          if (dvSave) dvSave.disabled = true;
        });
        dvLabel?.addEventListener("input", () => { state.verUploadLabel = dvLabel.value; });
        const closeVerUp = () => {
          state.verUploadOpen = false;
          state.verUploadDraft = null;
          renderProject();
        };
        $("#deck-ver-close")?.addEventListener("click", closeVerUp);
        $("#deck-ver-cancel")?.addEventListener("click", closeVerUp);
        dvSave?.addEventListener("click", async () => {
          if (!state.verUploadDraft) return;
          if (dvErr) dvErr.hidden = true;
          dvSave.disabled = true;
          try {
            const res = await api(`/api/projects/${p.id}/tracks/${tr.id}/versions`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                user: state.user,
                label: (dvLabel?.value || state.verUploadLabel || "").trim(),
                audio: state.verUploadDraft,
              }),
            });
            state.activeProject = res.project;
            state.verUploadOpen = false;
            state.verUploadDraft = null;
            toast("Mix version added");
            loadTrackAudio(activeTrack(), false, 0);
            renderProject();
            preloadProjectAudio(state.activeProject);
          } catch (err) {
            if (dvErr) { dvErr.hidden = false; dvErr.textContent = err.message; }
            dvSave.disabled = false;
          }
        });
      }
    }

    // Wire dynamic handlers
    $("#speed-select")?.addEventListener("change", (e) => {
      setPlayerSpeed(Number(e.target.value) || 1);
    });
    $("#deck-vol")?.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      applyVolume(val, val === 0);
    });
    $("#main-wave")?.addEventListener("click", (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const d = getPlayerDuration(ver);
      if (d > 0) loadTrackAudio(tr, true, ratio * d);
    });
    $("#pin-comment-ts")?.addEventListener("click", () => {
      state.pinnedTs = state.pinnedTs !== null ? null : Math.floor(getPlayerCurTime());
      renderProject();
    });
    $("#save-notes-btn")?.addEventListener("click", async () => {
      const notes = $("#track-notes-input").value;
      try {
        const res = await api(`/api/projects/${p.id}/tracks/${tr.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user: state.user, notes }),
        });
        state.activeProject = res.project;
        toast("Notes saved");
      } catch (err) { toast(err.message); }
    });
    $("#comment-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!requireSignedIn("Sign in to leave a timestamped note.")) return;
      const text = $("#comment-input").value.trim();
      if (!text) return;
      try {
        const res = await api(`/api/projects/${p.id}/tracks/${tr.id}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ author: state.user, body: text, timestamp: state.pinnedTs, key: state.activeShareKey }),
        });
        state.activeProject = res.project;
        state.pinnedTs = null;
        renderProject();
        toast("Note added");
      } catch (err) { toast(err.message); }
    });
    $$(".reply-form-wrap", el.projectContent).forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!requireSignedIn("Sign in to reply to a note.")) return;
        const parentId = form.dataset.replyFor;
        const input = $(".reply-input", form);
        const text = input?.value.trim() || "";
        if (!text) return;
        try {
          const res = await api(`/api/projects/${p.id}/tracks/${tr.id}/comments`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ author: state.user, body: text, parentId, key: state.activeShareKey }),
          });
          state.activeProject = res.project;
          renderProject();
          toast("Reply added");
        } catch (err) { toast(err.message); }
      });
    });
  }

  function syncPipWindow() {
    const win = state.pipWindow;
    if (!win || win.closed) {
      state.pipWindow = null;
      el.miniPip?.classList.remove("active");
      return;
    }
    const doc = win.document;
    const pp = state.playingProject;
    const pt = pp ? (pp.tracks || []).find((t) => t.id === state.playingTrackId) || pp.tracks?.[0] : null;
    const pv = activeVersion(pt);
    const titleEl = doc.getElementById("pip-title");
    const subEl = doc.getElementById("pip-sub");
    const coverEl = doc.getElementById("pip-cover");
    const playEl = doc.getElementById("pip-play");
    const shufEl = doc.getElementById("pip-shuffle");
    const barEl = doc.getElementById("pip-progress-bar");
    const timeEl = doc.getElementById("pip-time");
    const volEl = doc.getElementById("pip-vol");
    if (!titleEl) return;
    if (!pp || !pt || !pv) {
      titleEl.textContent = "Nothing playing";
      if (subEl) subEl.textContent = "ephoria";
      if (coverEl) coverEl.textContent = "♪";
      if (barEl) barEl.style.width = "0%";
      if (timeEl) timeEl.textContent = "0:00 / 0:00";
      return;
    }
    titleEl.textContent = pt.title || "Untitled";
    if (subEl) subEl.textContent = `${pp.title} · ${pp.artist || pp.owner}`;
    if (coverEl) {
      if (pp.cover?.url) coverEl.innerHTML = `<img src="${esc(pp.cover.url)}" alt="${esc(pp.title)}" />`;
      else coverEl.textContent = (pp.title || "♪").slice(0, 1).toUpperCase();
    }
    if (shufEl) shufEl.classList.toggle("active", state.shuffle);
    if (playEl) {
      playEl.innerHTML = state.isPlaying
        ? `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>`
        : `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
    }
    const cur = getPlayerCurTime();
    const dur = getPlayerDuration(pv);
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
    if (barEl) barEl.style.width = `${pct.toFixed(2)}%`;
    if (timeEl) timeEl.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    if (volEl) volEl.value = String(state.muted ? 0 : state.volume);
  }

  async function openPipMiniPlayer() {
    if (!("documentPictureInPicture" in window)) {
      toast("Floating mini player is not supported in this browser.");
      return;
    }
    if (state.pipWindow && !state.pipWindow.closed) {
      state.pipWindow.close();
      state.pipWindow = null;
      el.miniPip?.classList.remove("active");
      return;
    }
    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({ width: 380, height: 158 });
      state.pipWindow = pipWin;
      el.miniPip?.classList.add("active");
      const doc = pipWin.document;
      doc.title = "ephoria · Now Playing";
      doc.documentElement.setAttribute("data-theme", state.theme);
      doc.head.innerHTML = `
        <style>
          :root {
            --bg: #F9F9F9; --surface: #FFFFFF; --subtle: #EFEFEF; --border: #E0E0E0;
            --ink: #111111; --muted: #6B6B6B; --accent: #111111; --accent-ink: #FFFFFF;
            --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
          }
          [data-theme="dark"] {
            --bg: #0D0D0D; --surface: #161616; --subtle: #222222; --border: #2D2D2D;
            --ink: #F5F5F5; --muted: #949494; --accent: #F5F5F5; --accent-ink: #0D0D0D;
          }
          * { box-sizing: border-box; }
          body {
            margin: 0; background: var(--surface); color: var(--ink); font-family: var(--font-sans);
            display: flex; flex-direction: column; height: 100vh; overflow: hidden; user-select: none;
          }
          .prog { height: 4px; width: 100%; background: var(--subtle); cursor: pointer; flex-shrink: 0; }
          .prog-bar { height: 100%; width: 0%; background: var(--ink); transition: width 0.08s linear; }
          .wrap {
            flex: 1; padding: 12px 14px; display: flex; flex-direction: column; justify-content: space-between; gap: 10px;
          }
          .top { display: flex; align-items: center; gap: 10px; min-width: 0; }
          .cover {
            width: 44px; height: 44px; border-radius: 4px; background: var(--subtle); border: 1px solid var(--border);
            display: flex; align-items: center; justify-content: center; font-family: var(--font-mono);
            font-size: 0.85rem; flex-shrink: 0; overflow: hidden;
          }
          .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
          .meta { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
          .title { font-size: 0.9rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .sub { font-size: 0.75rem; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .time { font-family: var(--font-mono); font-size: 0.72rem; color: var(--muted); flex-shrink: 0; }
          .bottom { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
          .controls { display: flex; align-items: center; gap: 4px; }
          .icon-btn {
            width: 30px; height: 30px; border: 0; border-radius: 6px; background: transparent; color: var(--muted);
            display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
          }
          .icon-btn:hover { background: var(--subtle); color: var(--ink); }
          .icon-btn.active { color: var(--ink); background: var(--subtle); }
          .play-btn {
            width: 34px; height: 34px; border: 0; border-radius: 999px; background: var(--accent); color: var(--accent-ink);
            display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
          }
          .vol { display: flex; align-items: center; gap: 6px; }
          .vol input[type="range"] {
            -webkit-appearance: none; appearance: none; width: 78px; height: 4px; border-radius: 999px;
            background: var(--border); outline: none; cursor: pointer;
          }
          .vol input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none; appearance: none; width: 12px; height: 12px; border-radius: 50%;
            background: var(--ink); border: 2px solid var(--surface);
          }
          .vol input[type="range"]::-moz-range-thumb {
            width: 12px; height: 12px; border-radius: 50%; background: var(--ink); border: 2px solid var(--surface);
          }
        </style>
      `;
      doc.body.innerHTML = `
        <div class="prog" id="pip-progress-wrap"><div class="prog-bar" id="pip-progress-bar"></div></div>
        <div class="wrap">
          <div class="top">
            <div class="cover" id="pip-cover">♪</div>
            <div class="meta">
              <div class="title" id="pip-title">—</div>
              <div class="sub" id="pip-sub">—</div>
            </div>
            <div class="time" id="pip-time">0:00 / 0:00</div>
          </div>
          <div class="bottom">
            <div class="controls">
              <button type="button" class="icon-btn" id="pip-shuffle" title="Shuffle">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
              </button>
              <button type="button" class="icon-btn" id="pip-prev" title="Previous">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>
              </button>
              <button type="button" class="play-btn" id="pip-play" title="Play or pause">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
              </button>
              <button type="button" class="icon-btn" id="pip-next" title="Next">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>
              </button>
            </div>
            <div class="vol">
              <button type="button" class="icon-btn" id="pip-mute" title="Mute">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
              </button>
              <input type="range" id="pip-vol" min="0" max="1" step="0.02" value="1" aria-label="Volume" />
            </div>
          </div>
        </div>
      `;
      doc.getElementById("pip-play")?.addEventListener("click", () => {
        if (!state.playingProject) return;
        togglePlayer();
      });
      doc.getElementById("pip-prev")?.addEventListener("click", () => stepTrack(-1, true));
      doc.getElementById("pip-next")?.addEventListener("click", () => stepTrack(1, true));
      doc.getElementById("pip-shuffle")?.addEventListener("click", () => {
        state.shuffle = !state.shuffle;
        state.queuedNextTrackId = null;
        save("ephoria_proj_shuffle", state.shuffle ? "1" : "0");
        preloadNextTrack();
        if (waState.active && waState.playing) scheduleWebAudioNext(true);
        syncMiniPlayer();
        if (state.activeProject && state.playingProject && state.activeProject.id === state.playingProject.id) renderProject();
      });
      doc.getElementById("pip-mute")?.addEventListener("click", () => applyVolume(state.volume || 1, !state.muted));
      doc.getElementById("pip-vol")?.addEventListener("input", (e) => {
        const val = Number(e.target.value);
        applyVolume(val, val === 0);
      });
      doc.getElementById("pip-progress-wrap")?.addEventListener("click", (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const d = getPlayerDuration();
        if (d > 0) seekPlayerTo(ratio * d);
      });
      pipWin.addEventListener("pagehide", () => {
        state.pipWindow = null;
        el.miniPip?.classList.remove("active");
      });
      syncPipWindow();
    } catch {
      toast("Could not open floating mini player.");
    }
  }

  function syncMiniPlayer() {
    if (!el.miniPlayer) return;
    const pp = state.playingProject;
    const pt = pp ? (pp.tracks || []).find((t) => t.id === state.playingTrackId) || pp.tracks?.[0] : null;
    const pv = activeVersion(pt);
    const isDesktop = window.innerWidth > 640;
    const viewingSame = state.activeProject && pp && state.activeProject.id === pp.id && !el.viewProject.hidden;
    const show = Boolean(pp && pt && pv && !state.miniClosed && (isDesktop || !viewingSame));
    el.miniPlayer.hidden = !show;
    document.body.classList.toggle("has-mini-player", show);
    if (el.miniPip) {
      el.miniPip.hidden = !("documentPictureInPicture" in window);
      el.miniPip.classList.toggle("active", Boolean(state.pipWindow && !state.pipWindow.closed));
    }
    syncPipWindow();
    if (!show) return;

    el.miniTrackLink.href = `/p/${encodeURIComponent(pp.id)}`;
    el.miniTitle.textContent = pt.title || "Untitled";
    el.miniSub.textContent = `${pp.title} · ${pp.artist || pp.owner}`;
    if (pp.cover?.url) {
      el.miniCover.innerHTML = `<img src="${esc(pp.cover.url)}" alt="${esc(pp.title)}" />`;
    } else {
      el.miniCover.textContent = (pp.title || "♪").slice(0, 1).toUpperCase();
    }
    el.miniShuffle?.classList.toggle("active", state.shuffle);
    el.miniPlay.innerHTML = state.isPlaying
      ? `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>`
      : `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
    const cur = getPlayerCurTime();
    const dur = getPlayerDuration(pv);
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
    el.miniProgressBar.style.width = `${pct.toFixed(2)}%`;
    if (el.miniTime) el.miniTime.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    if (el.miniVol) el.miniVol.value = String(state.muted ? 0 : state.volume);
  }

  function syncPlayerUI() {
    const tr = activeTrack();
    const ver = activeVersion(tr);
    const same = ver && state.playingSrcUrl === ver.url;
    const cur = same ? getPlayerCurTime() : 0;
    const dur = same ? getPlayerDuration(ver) : (ver?.duration || 0);
    const pct = dur > 0 ? cur / dur : 0;

    const timeEl = $("#deck-time");
    if (timeEl) timeEl.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
    const bars = $$("#main-wave .wave-bar");
    bars.forEach((b, i) => b.classList.toggle("played", i / bars.length <= pct));
    $$(".wave-pins .wave-pin").forEach((pin) => {
      const sec = Number(pin.dataset.sec);
      pin.classList.toggle("is-active", same && Number.isFinite(sec) && Math.abs(cur - sec) <= 1.5);
    });
    const playBtn = $("#deck-play");
    if (playBtn) {
      playBtn.innerHTML = state.isPlaying && same
        ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>`
        : `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
    }
    const pinBtn = $("#pin-comment-ts");
    if (pinBtn && state.pinnedTs === null) pinBtn.textContent = `Pin ${fmtTime(cur)}`;
    $$(".feed-play-btn").forEach((btn) => {
      const playingThis = state.isPlaying && state.playingProject?.id === btn.dataset.feedPlay;
      btn.classList.toggle("is-playing", playingThis);
      btn.innerHTML = playingThis
        ? `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>`
        : `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;
    });
    $$(".feed-wave").forEach((wave) => {
      const loadedThis = state.playingProject?.id === wave.dataset.feedPlay && state.playingSrcUrl;
      const fd = loadedThis ? getPlayerDuration() : 0;
      const fp = fd > 0 ? getPlayerCurTime() / fd : 0;
      const wbars = $$(".feed-wave-bar", wave);
      wbars.forEach((b, i) => b.classList.toggle("played", Boolean(loadedThis && i / wbars.length <= fp)));
    });
    syncMiniPlayer();
  }

  let transitionRaf = 0;
  let outgoingPauseTimer = 0;
  let transitionInFlight = false;

  function stopTransitionLoop() {
    if (transitionRaf) {
      cancelAnimationFrame(transitionRaf);
      transitionRaf = 0;
    }
  }

  function clearOutgoingDeckTimer() {
    if (outgoingPauseTimer) {
      clearTimeout(outgoingPauseTimer);
      outgoingPauseTimer = 0;
    }
  }

  function handoffToPreloadedTrack(nextTr, nextVer) {
    if (!nextTr || !nextVer?.url || transitionInFlight) return false;
    const decodedBuf = audioBufferCache.get(nextVer.url)?.buffer;
    if (decodedBuf) {
      transitionInFlight = true;
      stopTransitionLoop();
      clearOutgoingDeckTimer();
      const proj = state.playingProject || state.activeProject;
      state.playingProject = proj;
      state.playingTrackId = nextTr.id;
      state.playingSrcUrl = nextVer.url;
      state.queuedNextTrackId = null;
      state.miniClosed = false;
      if (state.activeProject && proj && state.activeProject.id === proj.id) {
        state.activeTrackId = nextTr.id;
        state.pinnedTs = null;
      }
      waState.active = true;
      try { if (el.audio && !el.audio.paused) el.audio.pause(); } catch {}
      try { if (el.preloadAudio && !el.preloadAudio.paused) el.preloadAudio.pause(); } catch {}
      startWebAudioPlayback(nextVer.url, decodedBuf, 0, true);
      transitionInFlight = false;
      if (state.activeProject && proj && state.activeProject.id === proj.id) {
        renderProject();
      } else {
        syncPlayerUI();
      }
      return true;
    }
    if (!el.preloadAudio || el.preloadAudio.dataset.srcUrl !== nextVer.url || el.preloadAudio.readyState < 2) {
      return false;
    }
    transitionInFlight = true;
    stopTransitionLoop();
    clearOutgoingDeckTimer();

    const prevAudio = el.audio;
    const nextAudio = el.preloadAudio;
    const proj = state.playingProject || state.activeProject;

    try { nextAudio.currentTime = 0; } catch {}
    nextAudio.volume = state.muted ? 0 : state.volume;
    nextAudio.playbackRate = state.speed;
    nextAudio.muted = state.muted;

    el.audio = nextAudio;
    el.preloadAudio = prevAudio;

    state.playingProject = proj;
    state.playingTrackId = nextTr.id;
    state.playingSrcUrl = nextVer.url;
    state.queuedNextTrackId = null;
    state.miniClosed = false;
    if (state.activeProject && proj && state.activeProject.id === proj.id) {
      state.activeTrackId = nextTr.id;
      state.pinnedTs = null;
    }

    const playPromise = nextAudio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {});
    }

    outgoingPauseTimer = setTimeout(() => {
      outgoingPauseTimer = 0;
      if (prevAudio === el.preloadAudio) {
        try { prevAudio.pause(); } catch {}
        preloadNextTrack();
      }
      transitionInFlight = false;
    }, 85);

    if (state.activeProject && proj && state.activeProject.id === proj.id) {
      renderProject();
    } else {
      syncPlayerUI();
    }
    startTransitionLoop();
    return true;
  }

  function startTransitionLoop() {
    stopTransitionLoop();
    const tick = () => {
      transitionRaf = 0;
      if (waState.active || !el.audio || el.audio.paused) return;
      const dur = Number.isFinite(el.audio.duration) ? el.audio.duration : 0;
      const cur = el.audio.currentTime || 0;
      if (dur > 0) {
        const remaining = dur - cur;
        if (!state.loop && remaining <= 0.06 && remaining > -0.25) {
          const nextTr = nextTrackCandidate();
          const nextVer = activeVersion(nextTr);
          if (nextTr && nextVer && handoffToPreloadedTrack(nextTr, nextVer)) {
            return;
          }
        }
        if (remaining <= 1.5 && !el.audio.paused) {
          transitionRaf = requestAnimationFrame(tick);
        }
      }
    };
    if (!waState.active && el.audio && !el.audio.paused) {
      const dur = Number.isFinite(el.audio.duration) ? el.audio.duration : 0;
      const cur = el.audio.currentTime || 0;
      if (dur > 0 && dur - cur <= 1.5) {
        transitionRaf = requestAnimationFrame(tick);
      }
    }
  }

  function bindAudioDeckEvents(aud) {
    if (!aud || aud.dataset.deckBound === "1") return;
    aud.dataset.deckBound = "1";
    aud.addEventListener("play", (e) => {
      if (e.currentTarget !== el.audio || waState.active) return;
      state.isPlaying = true;
      syncPlayerUI();
      startTransitionLoop();
    });
    aud.addEventListener("pause", (e) => {
      if (e.currentTarget !== el.audio || waState.active) return;
      state.isPlaying = false;
      stopTransitionLoop();
      syncPlayerUI();
    });
    aud.addEventListener("timeupdate", (e) => {
      if (e.currentTarget !== el.audio || waState.active) return;
      syncPlayerUI();
      const dur = Number.isFinite(el.audio.duration) ? el.audio.duration : 0;
      const cur = el.audio.currentTime || 0;
      if (!el.audio.paused && dur > 0 && dur - cur <= 1.5 && !transitionRaf) {
        startTransitionLoop();
      }
    });
    aud.addEventListener("loadedmetadata", (e) => {
      if (e.currentTarget !== el.audio || waState.active) return;
      const tr = activeTrack();
      const ver = activeVersion(tr);
      const same = ver && state.playingSrcUrl === ver.url;
      if (same && ver && !ver.duration && Number.isFinite(el.audio.duration) && el.audio.duration > 0) {
        ver.duration = Math.round(el.audio.duration);
        const pinsWrap = $(".wave-pins");
        if (pinsWrap && !pinsWrap.children.length && (tr.comments || []).some((c) => c.timestamp !== null && c.timestamp !== undefined)) {
          renderProject();
          return;
        }
      }
      syncPlayerUI();
    });
    aud.addEventListener("ended", (e) => {
      if (e.currentTarget !== el.audio || waState.active) return;
      stopTransitionLoop();
      if (state.loop) { el.audio.currentTime = 0; el.audio.play().catch(() => {}); return; }
      stepTrack(1, true);
    });
  }

  bindAudioDeckEvents(el.audio);
  bindAudioDeckEvents(el.preloadAudio);

  function stepTrack(dir, autoPlay = true) {
    const proj = state.playingProject || state.activeProject;
    const tracks = proj?.tracks || [];
    if (!tracks.length) return;
    const curId = state.playingTrackId || state.activeTrackId;
    const idx = tracks.findIndex((t) => t.id === curId);
    let chosen = null;
    if (dir === 1 && state.queuedNextTrackId) {
      chosen = tracks.find((t) => t.id === state.queuedNextTrackId) || null;
    }
    if (!chosen) {
      if (state.shuffle && tracks.length > 1) {
        const others = tracks.filter((t) => t.id !== curId);
        chosen = others[Math.floor(Math.random() * others.length)] || tracks[0];
      } else {
        const next = idx + dir;
        if (next < 0 || next >= tracks.length) {
          if (dir === 1 && !state.loop) { state.isPlaying = false; syncPlayerUI(); return; }
        }
        chosen = tracks[(next + tracks.length) % tracks.length];
      }
    }
    state.queuedNextTrackId = null;
    state.playingProject = proj;
    state.playingTrackId = chosen.id;
    if (state.activeProject && state.activeProject.id === proj.id) {
      state.activeTrackId = chosen.id;
      state.pinnedTs = null;
    }
    loadTrackAudio(chosen, autoPlay, 0, proj);
    if (state.activeProject && state.activeProject.id === proj.id) renderProject();
  }

  // Project content click delegation
  el.projectContent.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-action]");
    const row = e.target.closest(".track-row");
    const p = state.activeProject;
    if (!p) return;

    if (act) {
      const a = act.dataset.action;
      if (a === "play-all") {
        const tr = activeTrack();
        if (tr) { loadTrackAudio(tr, true); renderProject(); }
      } else if (a === "toggle-play") {
        const tr = activeTrack();
        if (!tr) return;
        const ver = activeVersion(tr);
        unlockStandbyDeck();
        ensureAudioCtx();
        if (state.playingSrcUrl !== ver.url) loadTrackAudio(tr, true);
        else togglePlayer();
      } else if (a === "prev-track") stepTrack(-1, true);
      else if (a === "next-track") stepTrack(1, true);
      else if (a === "preview-transition") {
        const tr = activeTrack();
        if (tr) previewTransition(tr, 8);
      } else if (a === "toggle-loop") {
        state.loop = !state.loop;
        syncWebAudioLoop();
        renderProject();
      } else if (a === "toggle-shuffle") {
        state.shuffle = !state.shuffle;
        state.queuedNextTrackId = null;
        save("ephoria_proj_shuffle", state.shuffle ? "1" : "0");
        preloadNextTrack();
        if (waState.active && waState.playing) scheduleWebAudioNext(true);
        renderProject();
        syncMiniPlayer();
      } else if (a === "toggle-mute") {
        applyVolume(state.volume || 1, !state.muted);
      }
      else if (a === "jump") {
        const tr = activeTrack();
        if (tr) loadTrackAudio(tr, true, Number(act.dataset.sec));
        if (act.dataset.cid) {
          const row = $(`.comment-row[data-cid="${CSS.escape(act.dataset.cid)}"]`);
          if (row) {
            row.scrollIntoView({ behavior: "smooth", block: "nearest" });
            row.classList.add("is-flash");
            setTimeout(() => row.classList.remove("is-flash"), 1400);
          }
        }
      }
      else if (a === "switch-ver" || a === "ab-toggle") {
        const tr = activeTrack();
        if (!tr) return;
        const versions = tr.versions || [];
        let vid = a === "switch-ver" ? act.dataset.vid : "";
        if (a === "ab-toggle") {
          if (versions.length < 2) return;
          const curId = activeVersion(tr)?.id;
          const prevId = state.prevVersionByTrack[tr.id];
          if (prevId && prevId !== curId && versions.some((v) => v.id === prevId)) {
            vid = prevId;
          } else {
            const idx = versions.findIndex((v) => v.id === curId);
            vid = versions[(idx + 1) % versions.length].id;
          }
        }
        if (!vid || vid === tr.activeVersionId) return;
        state.prevVersionByTrack[tr.id] = tr.activeVersionId || activeVersion(tr)?.id;
        const sameTrackPlaying = state.playingTrackId === tr.id;
        const wasPlaying = sameTrackPlaying && !isPlayerPaused();
        const at = sameTrackPlaying ? getPlayerCurTime() : 0;
        tr.activeVersionId = vid;
        loadTrackAudio(tr, wasPlaying, at, state.activeProject, { smoothSwitch: wasPlaying });
        renderProject();
        const isOwner = (p.owner || "").toLowerCase() === state.user.toLowerCase();
        if (isOwner) {
          api(`/api/projects/${p.id}/tracks/${tr.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user: state.user, activeVersionId: vid }),
          }).catch(() => {});
        }
      } else if (a === "share") {
        const suffix = p.visibility === "unlisted" ? `?key=${p.shareKey}` : "";
        const url = `${window.location.origin}/p/${p.id}${suffix}`;
        if (await copyText(url)) toast("Share link copied");
        else window.prompt("Copy this link:", url);
      } else if (a === "edit-proj") openProjectModal(p);
      else if (a === "del-proj") {
        if (!window.confirm("Delete this project?")) return;
        await api(`/api/projects/${p.id}?user=${encodeURIComponent(state.user)}`, { method: "DELETE" });
        toast("Project deleted");
        navigate("#/");
      } else if (a === "add-track") {
        state.projUploadOpen = !state.projUploadOpen;
        renderProject();
        if (state.projUploadOpen) $("#proj-audio-zone")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else if (a === "add-ver") {
        const tr = activeTrack();
        state.verUploadOpen = !state.verUploadOpen;
        state.verUploadDraft = null;
        state.verUploadLabel = `v${(tr?.versions?.length || 1) + 1} · Mix update`;
        renderProject();
      } else if (a === "edit-track") {
        e.stopPropagation();
        openTrackModal("edit", act.dataset.tid);
      } else if (a === "move-up" || a === "move-down") {
        e.stopPropagation();
        const ids = p.tracks.map((t) => t.id);
        const idx = ids.indexOf(act.dataset.tid);
        const target = a === "move-up" ? idx - 1 : idx + 1;
        if (target < 0 || target >= ids.length) return;
        [ids[idx], ids[target]] = [ids[target], ids[idx]];
        const res = await api(`/api/projects/${p.id}/tracks/reorder`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user: state.user, order: ids }),
        });
        state.activeProject = res.project;
        renderProject();
      } else if (a === "del-track") {
        e.stopPropagation();
        if (!window.confirm("Remove this track?")) return;
        const res = await api(`/api/projects/${p.id}/tracks/${act.dataset.tid}?user=${encodeURIComponent(state.user)}`, { method: "DELETE" });
        state.activeProject = res.project;
        if (state.activeTrackId === act.dataset.tid) state.activeTrackId = p.tracks[0]?.id || null;
        renderProject();
        toast("Track removed");
      } else if (a === "vote-ver") {
        if (!requireSignedIn("Sign in to vote on a mix version.")) return;
        const tr = activeTrack();
        if (!tr) return;
        try {
          const res = await api(`/api/projects/${p.id}/tracks/${tr.id}/versions/${act.dataset.vid}/vote`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key: state.activeShareKey }),
          });
          state.activeProject = res.project;
          renderProject();
          toast(res.voted ? "Vote added" : "Vote removed");
        } catch (err) { toast(err.message); }
      } else if (a === "repost-proj") {
        if (!requireSignedIn("Sign in to repost projects.")) return;
        try {
          const res = await api(`/api/projects/${p.id}/repost`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          });
          state.activeProject = res.project;
          renderProject();
          toast(res.reposted ? "Reposted to your followers" : "Repost removed");
        } catch (err) { toast(err.message); }
      } else if (a === "reply-comment") {
        if (!requireSignedIn("Sign in to reply to a note.")) return;
        $$(".reply-form-wrap", el.projectContent).forEach((f) => { f.hidden = f.dataset.replyFor !== act.dataset.cid; });
        const form = $(`.reply-form-wrap[data-reply-for="${CSS.escape(act.dataset.cid)}"]`, el.projectContent);
        if (form) {
          form.hidden = false;
          $(".reply-input", form)?.focus();
        }
      } else if (a === "reply-cancel") {
        const form = $(`.reply-form-wrap[data-reply-for="${CSS.escape(act.dataset.cid)}"]`, el.projectContent);
        if (form) form.hidden = true;
      } else if (a === "del-comment") {
        const tr = activeTrack();
        const res = await api(`/api/projects/${p.id}/tracks/${tr.id}/comments/${act.dataset.cid}?user=${encodeURIComponent(state.user)}`, { method: "DELETE" });
        state.activeProject = res.project;
        renderProject();
      } else if (a === "report-comment") {
        const tr = activeTrack();
        openReportModal({
          targetType: "comment",
          targetId: act.dataset.cid,
          projectId: p.id,
          trackId: tr?.id || "",
          targetLabel: `Note by @${act.dataset.author || "user"} on "${p.title}"`,
        });
      } else if (a === "report-proj") {
        openReportModal({
          targetType: "project",
          targetId: p.id,
          projectId: p.id,
          targetLabel: `Project "${p.title}" by @${p.owner || p.artist}`,
        });
      } else if (a === "mod-feature" || a === "mod-unfeature" || a === "mod-potd" || a === "mod-clear-potd" || a === "mod-del-proj") {
        const actionMap = {
          "mod-feature": "feature",
          "mod-unfeature": "unfeature",
          "mod-potd": "set_potd",
          "mod-clear-potd": "clear_potd",
          "mod-del-proj": "delete",
        };
        const apiAction = actionMap[a];
        if (apiAction === "delete" && !window.confirm(`Remove "${p.title}" as a moderator?`)) return;
        try {
          await api(`/api/mod/projects/${p.id}/action`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: apiAction }),
          });
          if (apiAction === "delete") {
            toast("Project removed");
            navigate("#/");
          } else {
            await loadProject(p.id, state.activeShareKey);
            toast(apiAction === "feature" ? "Featured on feeds" : apiAction === "unfeature" ? "Removed from featured" : apiAction === "set_potd" ? "Pinned as Project of the Day" : "POTD unpinned");
          }
        } catch (err) { toast(err.message); }
      }
      return;
    }

    if (row) {
      state.activeTrackId = row.dataset.tid;
      state.pinnedTs = null;
      const tr = activeTrack();
      if (tr) loadTrackAudio(tr, true, 0);
      renderProject();
    }
  });

  // Upload helper (XHR for real upload progress)
  function setUploadProgress(box, pct, label = "") {
    if (!box) return;
    if (pct === null) {
      box.hidden = true;
      box.classList.remove("is-processing");
      return;
    }
    box.hidden = false;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    box.classList.toggle("is-processing", clamped >= 100);
    const lblEl = $(".up-label", box);
    const pctEl = $(".up-pct", box);
    const fillEl = $(".upload-progress-fill", box);
    if (lblEl) lblEl.textContent = label || (clamped >= 100 ? "Processing…" : "Uploading…");
    if (pctEl) pctEl.textContent = `${clamped}%`;
    if (fillEl) fillEl.style.width = `${clamped}%`;
  }

  function uploadFile(file, kind, onProgress = null) {
    const ext = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")).toLowerCase() : "";
    if (kind === "audio") {
      if (ext !== ".mp3") return Promise.reject(new Error(`Only .mp3 files allowed (got "${ext || "unknown"}"). Link WAVs externally.`));
      if (file.size > MAX_MP3) return Promise.reject(new Error("Max .mp3 size is 25 MB."));
    } else {
      if (!IMAGE_EXTS.includes(ext)) return Promise.reject(new Error(`Only JPG/PNG/WebP/GIF images allowed (got "${ext || "unknown"}").`));
      if (file.size > MAX_IMG) return Promise.reject(new Error("Max image size is 5 MB."));
    }
    const fd = new FormData();
    fd.append(kind, file);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/upload", true);
      xhr.withCredentials = true;
      if (onProgress) {
        onProgress(0, file.size, 0);
        xhr.upload.addEventListener("progress", (e) => {
          if (e.lengthComputable && e.total > 0) {
            onProgress((e.loaded / e.total) * 100, e.total, e.loaded);
          }
        });
        xhr.upload.addEventListener("load", () => onProgress(100, file.size, file.size));
      }
      xhr.addEventListener("load", () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || "{}"); } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && data[kind]) {
          resolve(data[kind]);
        } else {
          reject(new Error(data.error || `Upload failed (${xhr.status})`));
        }
      });
      xhr.addEventListener("error", () => reject(new Error("Network error during upload.")));
      xhr.addEventListener("abort", () => reject(new Error("Upload canceled.")));
      xhr.send(fd);
    });
  }

  // Global drag-and-drop safety (prevent accidental navigation on stray drops)
  window.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types && [...e.dataTransfer.types].includes("Files")) {
      e.preventDefault();
    }
  });
  window.addEventListener("drop", (e) => {
    if (e.dataTransfer?.types && [...e.dataTransfer.types].includes("Files")) {
      e.preventDefault();
    }
  });

  function isFileDrag(e) {
    const types = e.dataTransfer?.types;
    return Boolean(types && [...types].includes("Files"));
  }

  function bindDropzone(zoneEl, onFiles, opts = {}) {
    if (!zoneEl || zoneEl.dataset.dzBound === "1") return;
    zoneEl.dataset.dzBound = "1";
    let depth = 0;

    zoneEl.addEventListener("dragenter", (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth += 1;
      zoneEl.classList.add("dragover");
    });
    zoneEl.addEventListener("dragover", (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      zoneEl.classList.add("dragover");
    });
    zoneEl.addEventListener("dragleave", (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth = Math.max(0, depth - 1);
      if (depth === 0) zoneEl.classList.remove("dragover");
    });
    zoneEl.addEventListener("drop", (e) => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      zoneEl.classList.remove("dragover");
      const files = [...(e.dataTransfer?.files || [])];
      if (files.length && onFiles) onFiles(files);
    });
    if (opts.onActivate) {
      zoneEl.addEventListener("keydown", (e) => {
        if ((e.key === "Enter" || e.key === " ") && e.target === zoneEl) {
          e.preventDefault();
          opts.onActivate();
        }
      });
    }
  }

  function bindSortableList(containerEl, rowSelector, handleSelector, onReorder) {
    if (!containerEl || containerEl.dataset.sortBound === "1") return;
    containerEl.dataset.sortBound = "1";
    let dragIdx = -1;
    let overIdx = -1;
    let overAfter = false;

    const clearMarkers = () => {
      $$(rowSelector, containerEl).forEach((r) => {
        r.classList.remove("is-dragging", "drag-over-top", "drag-over-bottom");
      });
    };

    const getRowIndex = (row) => $$(rowSelector, containerEl).indexOf(row);

    containerEl.addEventListener("dragstart", (e) => {
      if (isFileDrag(e)) return;
      const row = e.target.closest(rowSelector);
      if (!row || !row.hasAttribute("draggable")) return;
      if (e.target.closest("input, textarea, select, button:not(" + handleSelector + "), a")) {
        e.preventDefault();
        return;
      }
      dragIdx = getRowIndex(row);
      if (dragIdx < 0) return;
      row.classList.add("is-dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(dragIdx));
      }
    });

    containerEl.addEventListener("dragover", (e) => {
      if (dragIdx < 0 || isFileDrag(e)) return;
      e.preventDefault();
      const row = e.target.closest(rowSelector);
      if (!row) return;
      const idx = getRowIndex(row);
      if (idx < 0) return;
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      overIdx = idx;
      overAfter = after;
      $$(rowSelector, containerEl).forEach((r, i) => {
        r.classList.toggle("drag-over-top", i === idx && !after && i !== dragIdx);
        r.classList.toggle("drag-over-bottom", i === idx && after && i !== dragIdx);
      });
    });

    containerEl.addEventListener("drop", (e) => {
      if (dragIdx < 0 || isFileDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const from = dragIdx;
      let to = overIdx;
      if (to >= 0 && overAfter) to += 1;
      if (to > from) to -= 1;
      clearMarkers();
      dragIdx = -1;
      overIdx = -1;
      if (to >= 0 && to !== from) onReorder(from, to);
    });

    containerEl.addEventListener("dragend", () => {
      dragIdx = -1;
      overIdx = -1;
      clearMarkers();
    });

    // Touch / Pen pointer drag fallback on drag handles
    containerEl.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      const handle = e.target.closest(handleSelector);
      if (!handle) return;
      const row = handle.closest(rowSelector);
      if (!row) return;
      const rows = $$(rowSelector, containerEl);
      if (rows.length < 2) return;
      const from = rows.indexOf(row);
      if (from < 0) return;
      e.preventDefault();
      handle.setPointerCapture?.(e.pointerId);
      row.classList.add("is-dragging");
      let pTarget = from;
      let pAfter = false;

      const onMove = (ev) => {
        const curRows = $$(rowSelector, containerEl);
        for (let i = 0; i < curRows.length; i++) {
          const rect = curRows[i].getBoundingClientRect();
          if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
            pTarget = i;
            pAfter = ev.clientY > rect.top + rect.height / 2;
            break;
          }
        }
        curRows.forEach((r, i) => {
          r.classList.toggle("drag-over-top", i === pTarget && !pAfter && i !== from);
          r.classList.toggle("drag-over-bottom", i === pTarget && pAfter && i !== from);
        });
      };

      const finish = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        let to = pTarget;
        if (pAfter) to += 1;
        if (to > from) to -= 1;
        clearMarkers();
        if (to >= 0 && to !== from) onReorder(from, to);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    });
  }

  function cleanTrackTitleFromFile(name = "") {
    return String(name || "")
      .replace(/\.mp3$/i, "")
      .replace(/^\d{1,2}[\s._-]+/, "")
      .trim() || String(name || "").replace(/\.mp3$/i, "") || "Untitled track";
  }

  function makeQueueItem(file, idx = 0) {
    return {
      id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}_${idx}`,
      file,
      title: cleanTrackTitleFromFile(file.name),
      bpm: "",
      key: "",
      versionLabel: "v1 · Initial mix",
      status: "queued", // "queued" | "uploading" | "ready" | "error"
      pct: 0,
      progressLabel: "Queued…",
      error: "",
      uploaded: null,
    };
  }

  function syncQueueItemDOM(listEl, item, summaryEl, queue, submitBtn, defaultSubmitText) {
    if (listEl) {
      const row = $(`.up-track-row[data-qid="${CSS.escape(item.id)}"]`, listEl);
      if (row) {
        const progBox = $(".upload-progress", row);
        const statusEl = $(".up-track-status", row);
        const retryBtn = $('[data-q-action="retry"]', row);
        if (item.status === "uploading" || item.status === "queued") {
          setUploadProgress(progBox, item.pct, item.progressLabel);
          if (statusEl) {
            statusEl.textContent = item.progressLabel || "Uploading…";
            statusEl.classList.remove("is-error");
          }
          if (retryBtn) retryBtn.hidden = true;
        } else if (item.status === "ready") {
          setUploadProgress(progBox, null);
          const dur = item.uploaded?.duration ? fmtTime(item.uploaded.duration) : "";
          const mb = `${(item.file.size / (1024 * 1024)).toFixed(1)} MB`;
          if (statusEl) {
            statusEl.textContent = [dur, mb, "Ready"].filter(Boolean).join(" · ");
            statusEl.classList.remove("is-error");
          }
          if (retryBtn) retryBtn.hidden = true;
        } else {
          setUploadProgress(progBox, null);
          if (statusEl) {
            statusEl.textContent = item.error || "Upload failed";
            statusEl.classList.add("is-error");
          }
          if (retryBtn) retryBtn.hidden = false;
        }
      }
    }
    if (summaryEl) {
      const total = queue.length;
      const readyCount = queue.filter((x) => x.status === "ready").length;
      const activeCount = queue.filter((x) => x.status === "uploading" || x.status === "queued").length;
      const errCount = queue.filter((x) => x.status === "error").length;
      if (!total) summaryEl.textContent = "";
      else if (activeCount > 0) summaryEl.textContent = `${readyCount}/${total} uploaded…`;
      else if (errCount > 0) summaryEl.textContent = `${readyCount}/${total} ready · ${errCount} failed`;
      else {
        const totalDur = queue.reduce((sum, x) => sum + (Number(x.uploaded?.duration) || 0), 0);
        summaryEl.textContent = `${total} ${total === 1 ? "track" : "tracks"}${totalDur ? ` · ${fmtTime(totalDur)}` : ""} · Ready`;
      }
    }
    if (submitBtn) {
      const busy = queue.some((x) => x.status === "uploading" || x.status === "queued");
      submitBtn.disabled = busy;
      if (busy) {
        const activeCount = queue.filter((x) => x.status === "uploading" || x.status === "queued").length;
        submitBtn.textContent = `Uploading (${activeCount} left)…`;
      } else {
        submitBtn.textContent = typeof defaultSubmitText === "function" ? defaultSubmitText(queue) : defaultSubmitText;
      }
    }
  }

  async function processAudioQueue(queue, listEl, summaryEl, submitBtn, defaultSubmitText, onAllSettled = null) {
    const pending = queue.filter((x) => x.status === "queued");
    if (!pending.length) return;
    const workers = Math.min(2, pending.length);
    const runNext = async () => {
      while (true) {
        const nextItem = queue.find((x) => x.status === "queued");
        if (!nextItem) break;
        nextItem.status = "uploading";
        nextItem.pct = 0;
        nextItem.progressLabel = "Starting upload…";
        nextItem.error = "";
        syncQueueItemDOM(listEl, nextItem, summaryEl, queue, submitBtn, defaultSubmitText);
        try {
          const mb = (b) => (b / (1024 * 1024)).toFixed(1);
          const [uploaded, analyzed] = await Promise.all([
            uploadFile(nextItem.file, "audio", (pct, total, loaded) => {
              nextItem.pct = pct;
              nextItem.progressLabel = pct >= 100
                ? "Processing & saving…"
                : `Uploading ${mb(loaded)} / ${mb(total)} MB`;
              syncQueueItemDOM(listEl, nextItem, summaryEl, queue, submitBtn, defaultSubmitText);
            }),
            extractAudioPeaks(nextItem.file, 64),
          ]);
          if (analyzed?.peaks?.length >= 16) uploaded.peaks = analyzed.peaks;
          if (analyzed?.duration > 0 && !uploaded.duration) uploaded.duration = analyzed.duration;
          nextItem.uploaded = uploaded;
          nextItem.status = "ready";
          nextItem.pct = 100;
        } catch (err) {
          nextItem.status = "error";
          nextItem.error = err.message || "Upload failed";
        }
        syncQueueItemDOM(listEl, nextItem, summaryEl, queue, submitBtn, defaultSubmitText);
      }
    };
    await Promise.all(Array.from({ length: workers }, () => runNext()));
    if (onAllSettled) onAllSettled();
  }

  function renderTrackQueueDOM(listEl, wrapEl, summaryEl, queue, submitBtn, defaultSubmitText) {
    if (!listEl) return;
    if (wrapEl) wrapEl.hidden = queue.length === 0;
    listEl.innerHTML = queue.map((item, idx) => `
      <div class="up-track-row" data-qid="${esc(item.id)}" draggable="${queue.length > 1 ? "true" : "false"}">
        <button type="button" class="drag-handle" title="Drag to reorder" aria-label="Drag track ${idx + 1} to reorder"${queue.length <= 1 ? " disabled" : ""}>⋮⋮</button>
        <div class="up-track-num">${String(idx + 1).padStart(2, "0")}</div>
        <div class="up-track-body">
          <div class="up-track-fields">
            <input type="text" class="input up-t-title" data-q-field="title" value="${esc(item.title)}" placeholder="Track title" maxlength="100" aria-label="Track title" />
            <input type="text" class="input up-t-bpm" data-q-field="bpm" value="${esc(item.bpm)}" placeholder="BPM" maxlength="12" aria-label="BPM" />
            <input type="text" class="input up-t-key" data-q-field="key" value="${esc(item.key)}" placeholder="Key" maxlength="16" aria-label="Musical key" />
            <input type="text" class="input up-t-ver" data-q-field="versionLabel" value="${esc(item.versionLabel)}" placeholder="v1 · Initial mix" maxlength="60" aria-label="Version label" />
          </div>
          <div class="upload-progress" hidden>
            <div class="upload-progress-meta"><span class="up-label">Queued…</span><span class="mono-small up-pct">0%</span></div>
            <div class="upload-progress-track"><div class="upload-progress-fill"></div></div>
          </div>
          <div class="up-track-meta">
            <span class="up-track-file">${esc(item.file.name)}</span>
            <span class="up-track-status"></span>
          </div>
        </div>
        <div class="up-track-actions">
          <button type="button" class="text-btn" data-q-action="retry" hidden>Retry</button>
          <button type="button" class="icon-btn" data-q-action="remove" aria-label="Remove track">×</button>
        </div>
      </div>
    `).join("");

    queue.forEach((item) => syncQueueItemDOM(listEl, item, summaryEl, queue, submitBtn, defaultSubmitText));
  }

  function wireQueueInteractions(listEl, getQueue, rerenderFn, retryFn) {
    if (!listEl || listEl.dataset.qWired === "1") return;
    listEl.dataset.qWired = "1";
    listEl.addEventListener("input", (e) => {
      const inp = e.target.closest("[data-q-field]");
      if (!inp) return;
      const row = inp.closest(".up-track-row");
      const q = getQueue();
      const item = q.find((x) => x.id === row?.dataset.qid);
      if (item) item[inp.dataset.qField] = inp.value;
    });
    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-q-action]");
      if (!btn) return;
      const row = btn.closest(".up-track-row");
      const q = getQueue();
      const idx = q.findIndex((x) => x.id === row?.dataset.qid);
      if (idx < 0) return;
      if (btn.dataset.qAction === "remove") {
        q.splice(idx, 1);
        rerenderFn();
      } else if (btn.dataset.qAction === "retry") {
        q[idx].status = "queued";
        q[idx].error = "";
        rerenderFn();
        retryFn();
      }
    });
    bindSortableList(listEl, ".up-track-row", ".drag-handle", (from, to) => {
      const q = getQueue();
      const [moved] = q.splice(from, 1);
      if (moved) q.splice(to, 0, moved);
      rerenderFn();
    });
  }

  // Current-Tab Project Upload Page (#/new)
  function addUpLinkRow(label = "", url = "") {
    if (!el.upLinksList) return;
    const r = document.createElement("div");
    r.className = "link-edit-row";
    r.innerHTML = `<input class="input l-lbl" placeholder="Label" value="${esc(label)}" /><input class="input l-url" type="url" placeholder="https://drive.google.com/…" value="${esc(url)}" /><button type="button" class="icon-btn l-rm">×</button>`;
    r.querySelector(".l-rm").addEventListener("click", () => r.remove());
    el.upLinksList.appendChild(r);
  }

  function updateUpCoverPreview() {
    if (!el.upCoverEmpty || !el.upCoverFilled) return;
    el.upCoverEmpty.hidden = Boolean(state.upCover);
    el.upCoverFilled.hidden = !state.upCover;
    if (state.upCover) {
      if (el.upCoverPreview) el.upCoverPreview.src = state.upCover.url;
      if (el.upCoverName) el.upCoverName.textContent = state.upCover.originalName;
    }
  }

  function renderMainUploadQueue() {
    renderTrackQueueDOM(el.upTrackList, el.upQueueWrap, el.upQueueSummary, state.uploadQueue, el.upSubmit, "Create project");
  }

  function handleMainAudioFiles(files) {
    if (!files?.length) return;
    if (el.upError) el.upError.hidden = true;
    const rejected = [];
    const added = [];
    for (const f of files) {
      const ext = f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".")).toLowerCase() : "";
      if (ext !== ".mp3") {
        rejected.push(`${f.name} (not .mp3)`);
        continue;
      }
      if (f.size > MAX_MP3) {
        rejected.push(`${f.name} (> 25 MB)`);
        continue;
      }
      const item = makeQueueItem(f, state.uploadQueue.length + added.length);
      state.uploadQueue.push(item);
      added.push(item);
    }
    if (added.length && el.upName && !el.upName.value.trim()) {
      el.upName.value = added[0].title;
    }
    if (rejected.length && el.upError) {
      el.upError.hidden = false;
      el.upError.textContent = `Skipped: ${rejected.join(", ")}. Only .mp3 files up to 25 MB are supported.`;
    }
    if (added.length) {
      renderMainUploadQueue();
      processAudioQueue(state.uploadQueue, el.upTrackList, el.upQueueSummary, el.upSubmit, "Create project");
    }
  }

  async function handleMainCoverFile(f) {
    if (!f) return;
    if (el.upError) el.upError.hidden = true;
    const progBox = $("#up-cover-progress");
    if (el.upCoverEmpty) el.upCoverEmpty.hidden = true;
    if (el.upSubmit) el.upSubmit.disabled = true;
    try {
      state.upCover = await uploadFile(f, "image", (pct) => {
        setUploadProgress(progBox, pct, pct >= 100 ? "Processing…" : `Uploading ${f.name}…`);
      });
      setUploadProgress(progBox, null);
      updateUpCoverPreview();
    } catch (err) {
      setUploadProgress(progBox, null);
      updateUpCoverPreview();
      if (el.upError) {
        el.upError.hidden = false;
        el.upError.textContent = err.message;
      }
    } finally {
      if (el.upSubmit && !state.uploadQueue.some((x) => x.status === "uploading" || x.status === "queued")) {
        el.upSubmit.disabled = false;
      }
    }
  }

  function openUploadPage() {
    if (!requireSignedIn("Sign in to upload a project.")) return;
    navigate("#/new");
  }

  function openUploadView() {
    setActiveView("upload");
    if (!state.account) {
      state.uploadQueue = [];
      state.upCover = null;
      if (el.upForm) el.upForm.hidden = true;
      toast("Sign in to upload a project.");
      openAuthModal("login");
      return;
    }
    if (el.upForm) el.upForm.hidden = false;
    state.uploadQueue = [];
    state.upCover = null;
    updateUpCoverPreview();
    if (el.upName) el.upName.value = "";
    if (el.upArtist) el.upArtist.value = state.user;
    if (el.upVis) el.upVis.value = "public";
    if (el.upContributors) el.upContributors.value = "";
    if (el.upDesc) el.upDesc.value = "";
    if (el.upDl) el.upDl.checked = true;
    if (el.upLinksList) {
      el.upLinksList.innerHTML = "";
      addUpLinkRow("", "");
    }
    if (el.upError) el.upError.hidden = true;
    renderMainUploadQueue();
  }

  el.upAddLink?.addEventListener("click", () => addUpLinkRow("", ""));
  el.upClearTracks?.addEventListener("click", () => {
    state.uploadQueue = [];
    renderMainUploadQueue();
  });
  el.upAudioZone?.addEventListener("click", (e) => {
    if (!e.target.closest("button")) el.upAudioInput?.click();
  });
  el.upAudioInput?.addEventListener("change", () => {
    const files = [...(el.upAudioInput.files || [])];
    el.upAudioInput.value = "";
    handleMainAudioFiles(files);
  });
  bindDropzone(el.upAudioZone, handleMainAudioFiles, { onActivate: () => el.upAudioInput?.click() });

  el.upCoverZone?.addEventListener("click", (e) => {
    if (!e.target.closest("button")) el.upCoverInput?.click();
  });
  el.upCoverRemove?.addEventListener("click", (e) => {
    e.stopPropagation();
    state.upCover = null;
    updateUpCoverPreview();
  });
  el.upCoverInput?.addEventListener("change", () => {
    const f = el.upCoverInput.files?.[0];
    el.upCoverInput.value = "";
    handleMainCoverFile(f);
  });
  bindDropzone(el.upCoverZone, (files) => {
    if (files[0]) handleMainCoverFile(files[0]);
  }, { onActivate: () => el.upCoverInput?.click() });

  wireQueueInteractions(el.upTrackList, () => state.uploadQueue, renderMainUploadQueue, () => {
    processAudioQueue(state.uploadQueue, el.upTrackList, el.upQueueSummary, el.upSubmit, "Create project");
  });

  el.upForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireSignedIn("Sign in to upload a project.")) return;
    if (el.upError) el.upError.hidden = true;
    const stillUploading = state.uploadQueue.some((x) => x.status === "uploading" || x.status === "queued");
    if (stillUploading) {
      if (el.upError) {
        el.upError.hidden = false;
        el.upError.textContent = "Wait for all tracks to finish uploading.";
      }
      return;
    }
    const failedCount = state.uploadQueue.filter((x) => x.status === "error").length;
    if (failedCount > 0) {
      if (el.upError) {
        el.upError.hidden = false;
        el.upError.textContent = "Retry or remove failed tracks before creating the project.";
      }
      return;
    }

    const links = $$(".link-edit-row", el.upLinksList)
      .map((r) => ({ label: $(".l-lbl", r).value.trim(), url: $(".l-url", r).value.trim() }))
      .filter((l) => l.url);
    const payload = {
      title: el.upName.value.trim() || "untitled project",
      artist: el.upArtist.value.trim() || state.user,
      user: state.user,
      owner: state.user,
      visibility: el.upVis.value,
      contributors: el.upContributors ? el.upContributors.value.trim() : "",
      description: el.upDesc.value.trim(),
      allowDownload: el.upDl.checked,
      cover: state.upCover,
      links,
    };
    const readyTracks = state.uploadQueue.filter((x) => x.status === "ready" && x.uploaded);
    if (el.upSubmit) {
      el.upSubmit.disabled = true;
      el.upSubmit.textContent = readyTracks.length ? `Saving ${readyTracks.length} track${readyTracks.length === 1 ? "" : "s"}…` : "Creating…";
    }
    try {
      const res = await api("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const finalProject = res.project;
      for (const item of readyTracks) {
        await api(`/api/projects/${finalProject.id}/tracks`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user: state.user,
            title: item.title.trim() || cleanTrackTitleFromFile(item.file.name),
            bpm: item.bpm.trim(),
            key: item.key.trim(),
            versionLabel: item.versionLabel.trim() || "v1 · Initial mix",
            audio: item.uploaded,
          }),
        });
      }
      state.uploadQueue = [];
      state.upCover = null;
      toast("Project created");
      navigate(`#/p/${finalProject.id}`);
    } catch (err) {
      if (el.upError) {
        el.upError.hidden = false;
        el.upError.textContent = err.message;
      }
    } finally {
      if (el.upSubmit) {
        el.upSubmit.disabled = false;
        el.upSubmit.textContent = "Create project";
      }
    }
  });

  // Edit Project Modal (window kept & improved for editing)
  function addPmLinkRow(label = "", url = "") {
    const r = document.createElement("div");
    r.className = "link-edit-row";
    r.innerHTML = `<input class="input l-lbl" placeholder="Label" value="${esc(label)}" /><input class="input l-url" type="url" placeholder="https://drive.google.com/…" value="${esc(url)}" /><button type="button" class="icon-btn l-rm">×</button>`;
    r.querySelector(".l-rm").addEventListener("click", () => r.remove());
    el.pmLinksList.appendChild(r);
  }
  function updateCoverPreview() {
    el.pmCoverEmpty.hidden = Boolean(state.draftCover);
    el.pmCoverFilled.hidden = !state.draftCover;
    if (state.draftCover) {
      el.pmCoverPreview.src = state.draftCover.url;
      el.pmCoverName.textContent = state.draftCover.originalName;
    }
  }
  function openProjectModal(proj = null) {
    if (!proj) {
      openUploadPage();
      return;
    }
    if (!requireSignedIn("Sign in to edit projects.")) return;
    state.editingProjectId = proj.id;
    el.pmTitle.textContent = "Edit project";
    el.pmSubmit.textContent = "Save changes";
    el.pmName.value = proj.title || "";
    el.pmArtist.value = proj.artist || state.user;
    el.pmVis.value = proj.visibility || "private";
    if (el.pmContributors) {
      const contribsList = Array.isArray(proj.contributors) ? proj.contributors : [];
      el.pmContributors.value = contribsList.map((c) => {
        const r = proj.contributorRoles?.[String(c).toLowerCase()];
        return r ? `${c} (${r})` : c;
      }).join(", ");
    }
    el.pmDesc.value = proj.description || "";
    el.pmDl.checked = proj.allowDownload !== false;
    state.draftCover = proj.cover ? { ...proj.cover } : null;
    updateCoverPreview();
    el.pmLinksList.innerHTML = "";
    if (proj.links?.length) proj.links.forEach((l) => addPmLinkRow(l.label, l.url));
    else addPmLinkRow("", "");
    el.pmError.hidden = true;
    el.projectModal.hidden = false;
  }
  el.pmAddLink.addEventListener("click", () => addPmLinkRow("", ""));
  el.pmClose.addEventListener("click", () => { el.projectModal.hidden = true; });
  el.pmCancel.addEventListener("click", () => { el.projectModal.hidden = true; });
  el.pmCoverZone.addEventListener("click", (e) => { if (!e.target.closest("button")) el.pmCoverInput.click(); });
  el.pmCoverRemove.addEventListener("click", (e) => { e.stopPropagation(); state.draftCover = null; updateCoverPreview(); });
  async function handlePmCoverFile(f) {
    if (!f) return;
    el.pmError.hidden = true;
    const progBox = $("#pm-cover-progress");
    el.pmCoverEmpty.hidden = true;
    el.pmSubmit.disabled = true;
    try {
      state.draftCover = await uploadFile(f, "image", (pct) => {
        setUploadProgress(progBox, pct, pct >= 100 ? "Processing…" : `Uploading ${f.name}…`);
      });
      setUploadProgress(progBox, null);
      updateCoverPreview();
    } catch (err) {
      setUploadProgress(progBox, null);
      updateCoverPreview();
      el.pmError.hidden = false;
      el.pmError.textContent = err.message;
    } finally {
      el.pmSubmit.disabled = false;
    }
  }
  el.pmCoverInput.addEventListener("change", () => {
    const f = el.pmCoverInput.files?.[0];
    el.pmCoverInput.value = "";
    handlePmCoverFile(f);
  });
  bindDropzone(el.pmCoverZone, (files) => {
    if (files[0]) handlePmCoverFile(files[0]);
  }, { onActivate: () => el.pmCoverInput?.click() });

  el.pmForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.editingProjectId) return;
    el.pmError.hidden = true;
    const links = $$(".link-edit-row", el.pmLinksList)
      .map((r) => ({ label: $(".l-lbl", r).value.trim(), url: $(".l-url", r).value.trim() }))
      .filter((l) => l.url);
    const payload = {
      title: el.pmName.value.trim() || "untitled project",
      artist: el.pmArtist.value.trim() || state.user,
      user: state.user,
      owner: state.user,
      visibility: el.pmVis.value,
      contributors: el.pmContributors ? el.pmContributors.value.trim() : "",
      description: el.pmDesc.value.trim(),
      allowDownload: el.pmDl.checked,
      cover: state.draftCover,
      links,
    };
    el.pmSubmit.disabled = true;
    try {
      const res = await api(`/api/projects/${state.editingProjectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      el.projectModal.hidden = true;
      toast("Project updated");
      if (res?.project) {
        state.activeProject = res.project;
        const pidx = state.projects.findIndex((x) => x.id === res.project.id);
        if (pidx >= 0) state.projects[pidx] = res.project;
        renderProject();
      }
    } catch (err) {
      el.pmError.hidden = false;
      el.pmError.textContent = err.message;
    } finally {
      el.pmSubmit.disabled = false;
    }
  });

  // Edit Track Modal (window improved for editing track metadata, notes & active version)
  function updateAudioPreview() {
    el.tmAudioEmpty.hidden = Boolean(state.draftAudio);
    el.tmAudioFilled.hidden = !state.draftAudio;
    if (state.draftAudio) {
      el.tmAudioName.textContent = state.draftAudio.originalName;
      el.tmAudioPreview.src = state.draftAudio.url;
    } else {
      el.tmAudioPreview.pause();
      el.tmAudioPreview.removeAttribute("src");
    }
  }
  function openTrackModal(mode, trackId = null) {
    const p = state.activeProject;
    const tr = (p?.tracks || []).find((t) => t.id === trackId) || activeTrack();
    state.trackModalMode = mode || "edit";
    state.targetTrackId = tr?.id || trackId;
    state.draftAudio = null;
    updateAudioPreview();
    el.tmError.hidden = true;

    if (state.trackModalMode === "edit" && tr) {
      el.tmTitle.textContent = "Edit track";
      el.tmSubmit.textContent = "Save changes";
      el.tmMetaFields.hidden = false;
      if (el.tmNotesField) el.tmNotesField.hidden = false;
      if (el.tmAudioField) el.tmAudioField.hidden = true;
      if (el.tmVerLabelField) el.tmVerLabelField.hidden = true;
      el.tmName.required = true;
      el.tmName.value = tr.title || "";
      el.tmBpm.value = tr.bpm || "";
      el.tmKey.value = tr.key || "";
      if (el.tmNotes) el.tmNotes.value = tr.notes || "";
      if (el.tmActiveVerField && el.tmActiveVer) {
        const vers = tr.versions || [];
        el.tmActiveVerField.hidden = vers.length < 2;
        el.tmActiveVer.innerHTML = vers.map((v) =>
          `<option value="${esc(v.id)}"${v.id === (tr.activeVersionId || vers[0]?.id) ? " selected" : ""}>${esc(v.label || v.originalName || "Version")}</option>`
        ).join("");
      }
    } else {
      el.tmTitle.textContent = mode === "version" ? "Add mix version (.mp3)" : "Add .mp3 track";
      el.tmSubmit.textContent = mode === "version" ? "Upload version" : "Save track";
      el.tmMetaFields.hidden = mode === "version";
      el.tmName.required = false;
      if (el.tmNotesField) el.tmNotesField.hidden = true;
      if (el.tmActiveVerField) el.tmActiveVerField.hidden = true;
      if (el.tmAudioField) el.tmAudioField.hidden = false;
      if (el.tmVerLabelField) el.tmVerLabelField.hidden = false;
      el.tmName.value = "";
      el.tmBpm.value = "";
      el.tmKey.value = "";
      el.tmVerLabel.value = mode === "version" ? `v${(tr?.versions?.length || 1) + 1} · Mix update` : "v1 · Initial mix";
    }
    el.trackModal.hidden = false;
  }
  el.tmClose.addEventListener("click", () => { el.trackModal.hidden = true; });
  el.tmCancel.addEventListener("click", () => { el.trackModal.hidden = true; });
  el.tmAudioZone?.addEventListener("click", (e) => { if (!e.target.closest("button") && !e.target.closest("audio")) el.tmAudioInput.click(); });
  el.tmAudioRemove?.addEventListener("click", (e) => { e.stopPropagation(); state.draftAudio = null; updateAudioPreview(); });
  el.tmAudioPreview?.addEventListener("loadedmetadata", () => {
    if (state.draftAudio && Number.isFinite(el.tmAudioPreview.duration)) {
      state.draftAudio.duration = Number(el.tmAudioPreview.duration.toFixed(2));
    }
  });
  async function extractAudioPeaks(file, count = 64) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || !file) return null;
    let ctx = null;
    try {
      ctx = new AudioCtx();
      const buf = await file.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(buf.slice(0));
      const chCount = audioBuf.numberOfChannels || 1;
      const totalSamples = audioBuf.length || 0;
      if (!totalSamples) return null;
      const blockSize = Math.max(1, Math.floor(totalSamples / count));
      const raw = [];
      for (let i = 0; i < count; i++) {
        const start = i * blockSize;
        const end = Math.min(totalSamples, start + blockSize);
        let peak = 0;
        const step = Math.max(1, Math.floor((end - start) / 256));
        for (let c = 0; c < chCount; c++) {
          const data = audioBuf.getChannelData(c);
          for (let j = start; j < end; j += step) {
            const v = Math.abs(data[j]);
            if (v > peak) peak = v;
          }
        }
        raw.push(peak);
      }
      const maxPeak = Math.max(0.01, ...raw);
      const peaks = raw.map((v) => Number(Math.max(0.12, Math.min(1, v / maxPeak)).toFixed(3)));
      const duration = Number.isFinite(audioBuf.duration) ? Number(audioBuf.duration.toFixed(2)) : 0;
      return { peaks, duration };
    } catch {
      return null;
    } finally {
      try { await ctx?.close(); } catch {}
    }
  }

  async function handleTmAudioFile(f) {
    if (!f) return;
    el.tmError.hidden = true;
    const progBox = $("#tm-audio-progress");
    const submitBtn = $("#tm-submit");
    el.tmAudioEmpty.hidden = true;
    if (submitBtn) submitBtn.disabled = true;
    try {
      const [uploaded, analyzed] = await Promise.all([
        uploadFile(f, "audio", (pct, total, loaded) => {
          const mb = (b) => (b / (1024 * 1024)).toFixed(1);
          const lbl = pct >= 100
            ? "Processing & saving…"
            : `Uploading ${mb(loaded)} / ${mb(total)} MB`;
          setUploadProgress(progBox, pct, lbl);
        }),
        extractAudioPeaks(f, 64),
      ]);
      setUploadProgress(progBox, null);
      state.draftAudio = uploaded;
      if (analyzed?.peaks?.length >= 16) state.draftAudio.peaks = analyzed.peaks;
      if (analyzed?.duration > 0 && !state.draftAudio.duration) state.draftAudio.duration = analyzed.duration;
      if (!el.tmName.value.trim()) el.tmName.value = f.name.replace(/\.mp3$/i, "");
      updateAudioPreview();
    } catch (err) {
      setUploadProgress(progBox, null);
      updateAudioPreview();
      el.tmError.hidden = false;
      el.tmError.textContent = err.message;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }
  el.tmAudioInput?.addEventListener("change", () => {
    const f = el.tmAudioInput.files?.[0];
    el.tmAudioInput.value = "";
    handleTmAudioFile(f);
  });
  bindDropzone(el.tmAudioZone, (files) => {
    if (files[0]) handleTmAudioFile(files[0]);
  });

  el.tmForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.tmError.hidden = true;
    const p = state.activeProject;
    if (!p) return;
    if (state.trackModalMode === "edit") {
      try {
        const body = {
          user: state.user,
          title: el.tmName.value.trim(),
          bpm: el.tmBpm.value.trim(),
          key: el.tmKey.value.trim(),
          notes: el.tmNotes ? el.tmNotes.value : undefined,
        };
        if (el.tmActiveVerField && !el.tmActiveVerField.hidden && el.tmActiveVer?.value) {
          body.activeVersionId = el.tmActiveVer.value;
        }
        const res = await api(`/api/projects/${p.id}/tracks/${state.targetTrackId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        state.activeProject = res.project;
        el.trackModal.hidden = true;
        toast("Track updated");
        if (state.activeTrackId === state.targetTrackId && body.activeVersionId) {
          loadTrackAudio(activeTrack(), false, 0);
        }
        renderProject();
      } catch (err) {
        el.tmError.hidden = false;
        el.tmError.textContent = err.message;
      }
      return;
    }

    if (!state.draftAudio) { el.tmError.hidden = false; el.tmError.textContent = "Upload an .mp3 file first."; return; }
    try {
      const res = state.trackModalMode === "version"
        ? await api(`/api/projects/${p.id}/tracks/${state.targetTrackId}/versions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user: state.user, label: el.tmVerLabel.value.trim(), audio: state.draftAudio }),
          })
        : await api(`/api/projects/${p.id}/tracks`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              user: state.user,
              title: el.tmName.value.trim(),
              bpm: el.tmBpm.value.trim(),
              key: el.tmKey.value.trim(),
              versionLabel: el.tmVerLabel.value.trim(),
              audio: state.draftAudio,
            }),
          });
      state.activeProject = res.project;
      if (res.track) state.activeTrackId = res.track.id;
      el.trackModal.hidden = true;
      toast(state.trackModalMode === "version" ? "Mix version added" : "Track added");
      loadTrackAudio(activeTrack(), false, 0);
      renderProject();
    } catch (err) { el.tmError.hidden = false; el.tmError.textContent = err.message; }
  });

  // Producer Directory (#/members)
  function memberRowHtml(m) {
    const isSelf = (m.handle || "").toLowerCase() === state.user.toLowerCase();
    const metaParts = [
      m.location ? m.location : "",
      m.gear ? m.gear : "",
    ].filter(Boolean);
    return `<div class="member-row" data-handle="${esc(m.handle)}">
      <a href="#/u/${encodeURIComponent(m.handle)}" class="avatar-lg" aria-label="${esc(m.displayName || m.handle)}">${avatarInner(m, m.handle)}</a>
      <div class="member-info">
        <div class="member-name-row">
          <a href="#/u/${encodeURIComponent(m.handle)}" class="member-display">${esc(m.displayName || m.handle)}</a>
          <a href="#/u/${encodeURIComponent(m.handle)}" class="member-handle">@${esc(m.handle)}</a>
        </div>
        ${m.bio ? `<p class="member-bio">${esc(m.bio)}</p>` : ""}
        <div class="member-stats">${[
          `${m.publicProjectCount} ${m.publicProjectCount === 1 ? "public project" : "public projects"}`,
          `${m.followerCount} ${m.followerCount === 1 ? "follower" : "followers"}`,
          ...metaParts,
        ].map(esc).join(" · ")}</div>
      </div>
      <div class="member-actions">
        ${isSelf
          ? `<a href="#/u/${encodeURIComponent(m.handle)}" class="btn btn-secondary btn-sm">View profile</a>`
          : `<a href="#/dm/${encodeURIComponent(m.handle)}" class="btn btn-secondary btn-sm">Message</a><button type="button" class="btn ${m.isFollowing ? "btn-secondary" : "btn-primary"} btn-sm" data-follow-handle="${esc(m.handle)}">${m.isFollowing ? "Following" : "Follow"}</button>`}
      </div>
    </div>`;
  }

  async function fetchMembers(q = "") {
    try {
      const qs = new URLSearchParams({ user: state.user });
      if (q.trim()) qs.set("q", q.trim());
      const data = await api(`/api/profiles?${qs.toString()}`);
      const list = data.profiles || [];
      if (!q.trim()) state.profiles = list;
      if (!list.length) {
        el.membersList.innerHTML = `<div class="empty-state"><p class="empty-title">No producers matched</p><p class="empty-desc">Try searching a different handle, name, location, or DAW.</p></div>`;
        return;
      }
      el.membersList.innerHTML = list.map(memberRowHtml).join("");
    } catch (err) { toast(err.message); }
  }

  async function toggleFollow(handle) {
    if (!requireSignedIn("Sign in to follow producers.")) return null;
    try {
      const res = await api(`/api/profiles/${encodeURIComponent(handle)}/follow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: state.user }),
      });
      toast(res.isFollowing ? `Following @${handle}` : `Unfollowed @${handle}`);
      return res;
    } catch (err) {
      toast(err.message);
      return null;
    }
  }

  // Producer Profile Page (#/u/:handle)
  async function loadProfile(handle) {
    try {
      const data = await api(`/api/profiles/${encodeURIComponent(handle)}?user=${encodeURIComponent(state.user)}`);
      state.activeProfileData = data;
      if (data.profile.isSelf) {
        state.currentProfile = data.profile;
        syncHeaderAvatar(data.profile);
      }
      renderProfile();
    } catch (err) {
      el.profileContent.innerHTML = `<div class="empty-state"><p class="empty-title">Cannot load profile</p><p class="empty-desc">${esc(err.message)}</p><a href="#/members" class="btn btn-secondary">All producers</a></div>`;
    }
  }

  function renderFollowListModal() {
    if (!el.followListModal || !state.activeProfileData) return;
    const data = state.activeProfileData;
    const p = data.profile || {};
    const followers = Array.isArray(data.followersList) ? data.followersList : [];
    const following = Array.isArray(data.followingList) ? data.followingList : (Array.isArray(data.followingProfiles) ? data.followingProfiles : []);
    const mode = state.followModalMode === "following" ? "following" : "followers";

    if (el.flmTitle) el.flmTitle.textContent = `@${p.handle}`;
    if (el.flmFollowersCount) el.flmFollowersCount.textContent = String(followers.length);
    if (el.flmFollowingCount) el.flmFollowingCount.textContent = String(following.length);
    for (const b of $$("[data-flm-tab]", el.flmTabs)) {
      b.classList.toggle("active", b.dataset.flmTab === mode);
    }

    const list = mode === "following" ? following : followers;
    if (!list.length) {
      el.flmList.innerHTML = `<p class="modal-note" style="padding:16px 0;">${mode === "following" ? "Not following anyone yet." : "No followers yet."}</p>`;
      return;
    }

    const meKey = state.user.toLowerCase();
    el.flmList.innerHTML = list.map((m) => {
      const isSelf = (m.handle || "").toLowerCase() === meKey;
      return `
        <div class="follow-modal-row">
          <a href="#/u/${encodeURIComponent(m.handle)}" class="avatar-lg follow-modal-avatar profile-link" aria-label="${esc(m.displayName || m.handle)}">${avatarInner(m, m.handle)}</a>
          <div class="follow-modal-info">
            <a href="#/u/${encodeURIComponent(m.handle)}" class="follow-modal-name profile-link">${esc(m.displayName || m.handle)}</a>
            <a href="#/u/${encodeURIComponent(m.handle)}" class="follow-modal-handle profile-link">@${esc(m.handle)}</a>
          </div>
          ${isSelf ? "" : `<button type="button" class="btn ${m.isFollowing ? "btn-secondary" : "btn-primary"} btn-sm" data-follow-handle="${esc(m.handle)}">${m.isFollowing ? "Following" : "Follow"}</button>`}
        </div>
      `;
    }).join("");
  }

  function openFollowListModal(mode = "followers") {
    if (!el.followListModal || !state.activeProfileData) return;
    state.followModalMode = mode === "following" ? "following" : "followers";
    renderFollowListModal();
    el.followListModal.hidden = false;
  }

  function renderProfile() {
    const data = state.activeProfileData;
    if (!data) return;
    const { profile: p, projects = [], featuredProject = null } = data;
    const isSelf = typeof p.isSelf === "boolean"
      ? p.isSelf
      : (Boolean(state.user) && (p.handle || "").toLowerCase() === state.user.toLowerCase());
    const projCount = Number.isFinite(Number(p.projectCount)) ? Number(p.projectCount) : projects.length;
    const trackCount = Number.isFinite(Number(p.trackCount))
      ? Number(p.trackCount)
      : projects.reduce((sum, pr) => sum + (Number(pr.trackCount) || (pr.tracks || []).length || 0), 0);
    const followerCount = Number.isFinite(Number(p.followerCount)) ? Number(p.followerCount) : 0;
    const followingCount = Number.isFinite(Number(p.followingCount)) ? Number(p.followingCount) : 0;

    const badges = [];
    if (p.location) {
      badges.push(`<span class="prof-badge"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z"/><circle cx="12" cy="10" r="3"/></svg>${esc(p.location)}</span>`);
    }
    if (p.gear) {
      badges.push(`<span class="prof-badge"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg>${esc(p.gear)}</span>`);
    }
    const badgesHtml = badges.length ? `<div class="prof-badges">${badges.join("")}</div>` : "";

    const linksHtml = (p.links || []).length
      ? `<div class="links-row">${p.links.map((l) => `<a class="ext-pill" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.label || l.platform)}</a>`).join("")}</div>`
      : "";

    const orderedProjects = featuredProject
      ? [featuredProject, ...projects.filter((pr) => pr.id !== featuredProject.id)]
      : projects;

    const projectsBody = orderedProjects.length
      ? `<section class="project-grid">${orderedProjects.map((pr) => projectCardHtml(pr, { pinned: Boolean(featuredProject && pr.id === featuredProject.id) })).join("")}</section>`
      : `<div class="empty-state"><p class="empty-title">${isSelf ? "No projects yet" : "No public projects yet"}</p><p class="empty-desc">${isSelf ? "Create a project to start sharing .mp3 tracks." : `@${esc(p.handle)} hasn't published a public project yet.`}</p>${isSelf ? `<button type="button" class="btn btn-primary" data-prof-action="new-project">New project</button>` : ""}</div>`;

    const rolePillHtml = p.role === "admin"
      ? `<span class="mod-tag is-solid">Admin</span>`
      : p.role === "moderator"
        ? `<span class="mod-tag is-solid">Moderator</span>`
        : "";
    const suspendedBannerHtml = p.suspended
      ? `<div class="prof-suspended-banner">Account suspended${p.suspendedReason ? `: ${esc(p.suspendedReason)}` : ""}. Hidden from public feeds and directory.</div>`
      : "";
    const canModSuspend = isModUser() && !isSelf && (isAdminUser() || !p.role || p.role === "member");
    const modSuspendBtnHtml = canModSuspend
      ? `<button type="button" class="btn ${p.suspended ? "btn-secondary" : "btn-danger"} btn-sm" data-mod-suspend-handle="${esc(p.handle)}" data-suspend="${p.suspended ? "0" : "1"}">${p.suspended ? "Unsuspend" : "Suspend"}</button>`
      : "";
    const reportBtnHtml = !isSelf
      ? `<button type="button" class="btn btn-secondary btn-sm" data-prof-action="report">Report</button>`
      : "";

    el.profileContent.innerHTML = `
      ${suspendedBannerHtml}
      <section class="prof-hero">
        <div class="avatar-lg avatar-xl">${avatarInner(p, p.handle)}</div>
        <div class="prof-hero-main">
          <div class="prof-title-row">
            <h1 class="prof-display">${esc(p.displayName || p.handle)}</h1>
            <span class="prof-handle">@${esc(p.handle)}</span>
            ${rolePillHtml}
          </div>
          ${badgesHtml}
          ${p.bio ? `<p class="prof-bio">${esc(p.bio)}</p>` : ""}
          ${linksHtml}
          <div class="prof-stats-bar">
            <span><strong>${projCount}</strong> ${projCount === 1 ? "project" : "projects"}</span>
            <span><strong>${trackCount}</strong> ${trackCount === 1 ? "track" : "tracks"}</span>
            <button type="button" class="prof-stat-btn" data-follow-modal="followers"><strong>${followerCount}</strong> ${followerCount === 1 ? "follower" : "followers"}</button>
            <button type="button" class="prof-stat-btn" data-follow-modal="following"><strong>${followingCount}</strong> following</button>
          </div>
        </div>
        <div class="prof-hero-actions">
          ${isSelf
            ? `<button type="button" class="btn btn-primary btn-sm" data-prof-action="edit">Edit profile</button><button type="button" class="btn btn-secondary btn-sm" data-prof-action="settings">Account</button>`
            : `<button type="button" class="btn ${p.isFollowing ? "btn-secondary" : "btn-primary"} btn-sm" data-follow-handle="${esc(p.handle)}">${p.isFollowing ? "Following" : "Follow"}</button><a href="#/dm/${encodeURIComponent(p.handle)}" class="btn btn-secondary btn-sm">Message</a>`}
          <button type="button" class="btn btn-secondary btn-sm" data-prof-action="share">Copy link</button>
          ${reportBtnHtml}
          ${modSuspendBtnHtml}
        </div>
      </section>

      <div class="section-head" style="margin-top:26px;">
        <h2 class="section-title">Projects (${projects.length})</h2>
        ${isSelf && projects.length ? `<button type="button" class="text-btn" data-prof-action="change-pin">${featuredProject ? "Change pinned" : "Pin a project"}</button>` : ""}
      </div>

      <div class="prof-tab-body">${projectsBody}</div>
    `;

    if (el.followListModal && !el.followListModal.hidden) {
      renderFollowListModal();
    }
  }

  // Edit Profile Modal
  function updateEpAvatarPreview() {
    if (state.draftAvatar?.url) {
      const scale = Number.isFinite(Number(state.draftAvatar.scale)) ? Math.min(2.5, Math.max(1, Number(state.draftAvatar.scale))) : 1;
      const posX = Number.isFinite(Number(state.draftAvatar.posX)) ? Math.min(100, Math.max(0, Number(state.draftAvatar.posX))) : 50;
      const posY = Number.isFinite(Number(state.draftAvatar.posY)) ? Math.min(100, Math.max(0, Number(state.draftAvatar.posY))) : 50;
      state.draftAvatar.scale = Number(scale.toFixed(2));
      state.draftAvatar.posX = Math.round(posX);
      state.draftAvatar.posY = Math.round(posY);
      const html = avatarImgHtml(state.draftAvatar, state.user);
      el.epAvatarPreview.innerHTML = html;
      if (el.epAvatarStageImg) el.epAvatarStageImg.innerHTML = html;
      el.epAvatarRemove.hidden = false;
      el.epAvatarAdjust.hidden = false;
      el.epAvatarScale.value = String(state.draftAvatar.scale);
      el.epAvatarScaleVal.textContent = `${state.draftAvatar.scale.toFixed(2)}×`;
    } else {
      const label = (el.epDisplay.value.trim() || state.user || "Y").slice(0, 1).toUpperCase();
      el.epAvatarPreview.textContent = label;
      if (el.epAvatarStageImg) el.epAvatarStageImg.innerHTML = "";
      el.epAvatarRemove.hidden = true;
      el.epAvatarAdjust.hidden = true;
    }
  }

  function addEpLinkRow(label = "", url = "") {
    if ($$(".link-edit-row", el.epLinksList).length >= 6) {
      toast("Maximum 6 links");
      return;
    }
    const r = document.createElement("div");
    r.className = "link-edit-row";
    r.innerHTML = `<input class="input ep-l-lbl" placeholder="Label" value="${esc(label)}" maxlength="60" /><input class="input ep-l-url" type="url" placeholder="https://soundcloud.com/…" value="${esc(url)}" /><button type="button" class="icon-btn ep-l-rm" aria-label="Remove link">×</button>`;
    r.querySelector(".ep-l-rm").addEventListener("click", () => r.remove());
    el.epLinksList.appendChild(r);
  }

  async function openEditProfileModal() {
    el.epError.hidden = true;
    try {
      const data = await api(`/api/profiles/${encodeURIComponent(state.user)}?user=${encodeURIComponent(state.user)}`);
      const p = data.profile;
      const owned = data.projects || [];
      el.epDisplay.value = p.displayName || p.handle;
      el.epLocation.value = p.location || "";
      el.epBio.value = p.bio || "";
      el.epGear.value = p.gear || "";
      if (el.epGearPreset) {
        const opts = [...el.epGearPreset.options].map((o) => o.value);
        if (!p.gear) el.epGearPreset.value = "";
        else if (opts.includes(p.gear)) el.epGearPreset.value = p.gear;
        else el.epGearPreset.value = "custom";
      }
      state.draftAvatar = p.avatar ? { ...p.avatar } : null;
      updateEpAvatarPreview();

      if (el.epHandleLabel) el.epHandleLabel.textContent = `@${p.handle}`;
      el.epFeatured.innerHTML = `<option value="">None</option>` + owned
        .map((pr) => `<option value="${esc(pr.id)}">${esc(pr.title)} (${esc(pr.visibility)})</option>`)
        .join("");
      el.epFeatured.value = p.featuredProjectId || "";

      el.epLinksList.innerHTML = "";
      if (p.links?.length) p.links.forEach((l) => addEpLinkRow(l.label, l.url));
      else addEpLinkRow("", "");

      el.editProfileModal.hidden = false;
    } catch (err) {
      toast(err.message);
    }
  }

  function openAccountMenu() {
    if (!requireSignedIn("Sign in to manage your account.")) return;
    syncAuthUI();
    el.profileModal.hidden = false;
  }

  function renderActiveSessions(sessions = []) {
    if (!sessions.length) {
      el.acctSessionsList.innerHTML = `<p class="modal-note">No active sessions found.</p>`;
      return;
    }
    el.acctSessionsList.innerHTML = sessions.map((s) => {
      const seen = s.lastSeenAt ? new Date(s.lastSeenAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
      const exp = s.expiresAt ? new Date(s.expiresAt).toLocaleDateString() : "";
      return `
        <div class="session-row">
          <div class="session-info">
            <div class="session-title-row">
              <span class="session-device">${esc(s.device || "Browser")}</span>
              ${s.isCurrent ? `<span class="badge">Current</span>` : ""}
            </div>
            <span class="session-meta">Active ${esc(seen)} · Expires ${esc(exp)}</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-revoke-session="${esc(s.id)}">${s.isCurrent ? "Sign out" : "Revoke"}</button>
        </div>
      `;
    }).join("");
  }

  async function loadActiveSessions() {
    el.acctSessionsError.hidden = true;
    el.acctSessionsList.innerHTML = `<p class="modal-note">Loading sessions…</p>`;
    try {
      const data = await api("/api/auth/sessions");
      renderActiveSessions(data.sessions || []);
    } catch (err) {
      el.acctSessionsList.innerHTML = "";
      el.acctSessionsError.hidden = false;
      el.acctSessionsError.textContent = err.message;
    }
  }

  function openAccountSettingsModal(focusHandle = false) {
    if (!requireSignedIn("Sign in to access account settings.")) return;
    const acc = state.account;
    el.acctHandleMeta.textContent = `@${acc.handle}`;
    el.acctJoinedMeta.textContent = acc.createdAt ? `Joined ${new Date(acc.createdAt).toLocaleDateString()}` : "";
    if (el.acctHandle) el.acctHandle.value = acc.handle || "";
    if (el.acctHandleError) el.acctHandleError.hidden = true;
    el.acctEmail.value = acc.email || "";
    el.acctCurPw.value = "";
    el.acctNewPw.value = "";
    el.acctDelPw.value = "";
    el.acctEmailError.hidden = true;
    el.acctPwError.hidden = true;
    el.acctSessionsError.hidden = true;
    el.acctDelError.hidden = true;
    el.acctDelForm.hidden = true;
    el.acctDelToggle.hidden = false;
    const role = String(acc.role || "member").toLowerCase();
    const roleLabel = role === "admin" ? "Admin" : role === "moderator" ? "Moderator" : "Member";
    if (el.acctRoleMeta) el.acctRoleMeta.textContent = `Role: ${roleLabel}`;
    if (el.acctModLinkRow) el.acctModLinkRow.hidden = !(role === "admin" || role === "moderator");
    if (el.acctClaimCode) el.acctClaimCode.value = "";
    if (el.acctClaimError) el.acctClaimError.hidden = true;
    el.acctModal.hidden = false;
    if (focusHandle) el.acctHandle?.focus();
    loadActiveSessions();
  }

  // Members & Profile events
  el.membersSearch.addEventListener("input", () => {
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => fetchMembers(el.membersSearch.value), 160);
  });

  el.membersList.addEventListener("click", async (e) => {
    const fb = e.target.closest("[data-follow-handle]");
    if (!fb) return;
    const res = await toggleFollow(fb.dataset.followHandle);
    if (res) fetchMembers(el.membersSearch.value);
  });

  el.profileContent.addEventListener("click", async (e) => {
    const playBtn = e.target.closest("[data-feed-play]");
    if (playBtn) {
      e.stopPropagation();
      const pid = playBtn.dataset.feedPlay;
      const pool = [
        ...(state.activeProfileData?.projects || []),
        ...(state.activeProfileData?.featuredProject ? [state.activeProfileData.featuredProject] : []),
        ...state.projects,
      ];
      const proj = pool.find((p) => p.id === pid);
      if (!proj) return;
      if (state.playingProject?.id === pid && state.playingSrcUrl) {
        togglePlayer();
      } else {
        const firstPlayable = (proj.tracks || []).find((t) => activeVersion(t)?.url);
        if (firstPlayable) loadTrackAudio(firstPlayable, true, 0, proj);
      }
      return;
    }
    if (e.target.closest(".profile-link")) return;
    const fb = e.target.closest("[data-follow-handle]");
    if (fb) {
      const target = fb.dataset.followHandle;
      const res = await toggleFollow(target);
      if (res && state.activeProfileHandle) loadProfile(state.activeProfileHandle);
      return;
    }
    const fm = e.target.closest("[data-follow-modal]");
    if (fm) {
      openFollowListModal(fm.dataset.followModal);
      return;
    }
    const tab = e.target.closest("[data-prof-tab]");
    if (tab) {
      state.profileTab = tab.dataset.profTab;
      renderProfile();
      return;
    }
    const susp = e.target.closest("[data-mod-suspend-handle]");
    if (susp) {
      const target = susp.dataset.modSuspendHandle;
      const suspended = susp.dataset.suspend === "1";
      let reason = "";
      if (suspended) {
        const input = window.prompt(`Reason for suspending @${target} (optional):`, "");
        if (input === null) return;
        reason = input.trim();
      }
      try {
        await api(`/api/mod/users/${encodeURIComponent(target)}/suspend`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ suspended, reason }),
        });
        toast(suspended ? `Suspended @${target}` : `Unsuspended @${target}`);
        if (state.activeProfileHandle) loadProfile(state.activeProfileHandle);
      } catch (err) { toast(err.message); }
      return;
    }
    const act = e.target.closest("[data-prof-action]");
    if (act) {
      if (act.dataset.profAction === "edit") openEditProfileModal();
      else if (act.dataset.profAction === "change-pin") {
        await openEditProfileModal();
        el.epFeatured?.focus();
      }
      else if (act.dataset.profAction === "settings") openAccountSettingsModal();
      else if (act.dataset.profAction === "new-project") openUploadPage();
      else if (act.dataset.profAction === "report") {
        const targetHandle = state.activeProfileData?.profile?.handle || state.activeProfileHandle || "";
        if (!targetHandle) return;
        openReportModal({
          targetType: "profile",
          targetId: targetHandle,
          targetLabel: `@${targetHandle}`,
        });
      } else if (act.dataset.profAction === "share") {
        const url = `${window.location.origin}/u/${encodeURIComponent(state.activeProfileHandle || state.user)}`;
        if (await copyText(url)) toast("Profile link copied");
        else window.prompt("Copy this link:", url);
      }
      return;
    }
    const pinned = e.target.closest("[data-open-pid]");
    if (pinned) { navigate(`#/p/${pinned.dataset.openPid}`); return; }
    const card = e.target.closest(".project-card");
    if (card) navigate(`#/p/${card.dataset.pid}`);
  });

  el.flmClose?.addEventListener("click", () => { el.followListModal.hidden = true; });
  el.followListModal?.addEventListener("click", (e) => {
    if (e.target === el.followListModal) el.followListModal.hidden = true;
  });
  el.flmTabs?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-flm-tab]");
    if (!b) return;
    state.followModalMode = b.dataset.flmTab === "following" ? "following" : "followers";
    renderFollowListModal();
  });
  el.flmList?.addEventListener("click", async (e) => {
    const fb = e.target.closest("[data-follow-handle]");
    if (fb) {
      e.stopPropagation();
      const target = fb.dataset.followHandle;
      const res = await toggleFollow(target);
      if (res && state.activeProfileHandle) loadProfile(state.activeProfileHandle);
      return;
    }
    if (e.target.closest(".profile-link")) {
      el.followListModal.hidden = true;
    }
  });

  el.profileContent.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("a, button")) return;
    const pinned = e.target.closest("[data-open-pid]");
    if (pinned) { e.preventDefault(); navigate(`#/p/${pinned.dataset.openPid}`); return; }
    const card = e.target.closest(".project-card");
    if (card) { e.preventDefault(); navigate(`#/p/${card.dataset.pid}`); }
  });

  // Top controls
  el.galleryTabs.addEventListener("click", (e) => {
    const b = e.target.closest(".tab-btn");
    if (!b) return;
    state.view = b.dataset.view;
    fetchGallery();
  });
  el.feedSort?.addEventListener("change", () => {
    state.sort = el.feedSort.value || "latest";
    renderGallery();
  });
  el.feedSearch?.addEventListener("input", () => {
    state.feedQuery = el.feedSearch.value || "";
    renderGallery();
  });
  el.feedChips?.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-feed-filter]");
    if (!chip) return;
    state.feedFilter = chip.dataset.feedFilter || "all";
    renderGallery();
  });
  el.feedLayoutTabs?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-layout]");
    if (!btn) return;
    state.feedLayout = btn.dataset.layout === "list" ? "list" : "cards";
    save("ephoria_feed_layout", state.feedLayout);
    renderGallery();
  });
  el.feedShelves?.addEventListener("click", (e) => {
    const navBtn = e.target.closest("[data-shelf-dir]");
    if (navBtn) {
      const block = navBtn.closest(".shelf-block");
      const track = $(".shelf-track", block);
      if (track) {
        const dir = Number(navBtn.dataset.shelfDir) || 1;
        track.scrollBy({ left: dir * Math.max(240, track.clientWidth * 0.72), behavior: "smooth" });
      }
      return;
    }
    const playBtn = e.target.closest("[data-feed-play]");
    if (playBtn) {
      e.stopPropagation();
      const pid = playBtn.dataset.feedPlay;
      const proj = state.projects.find((p) => p.id === pid);
      if (!proj) return;
      if (state.playingProject?.id === pid && state.playingSrcUrl) {
        togglePlayer();
      } else {
        const firstPlayable = (proj.tracks || []).find((t) => activeVersion(t)?.url);
        if (firstPlayable) loadTrackAudio(firstPlayable, true, 0, proj);
      }
      return;
    }
    if (e.target.closest(".profile-link")) return;
    const card = e.target.closest(".shelf-card");
    if (card) navigate(`#/p/${card.dataset.pid}`);
  });
  el.feedShelves?.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.target.closest("a, button")) {
      const card = e.target.closest(".shelf-card");
      if (card) { e.preventDefault(); navigate(`#/p/${card.dataset.pid}`); }
    }
  });
  el.projectGrid.addEventListener("click", (e) => {
    const playBtn = e.target.closest("[data-feed-play]");
    if (playBtn) {
      e.stopPropagation();
      const pid = playBtn.dataset.feedPlay;
      const proj = state.projects.find((p) => p.id === pid);
      if (!proj) return;
      if (state.playingProject?.id === pid && state.playingSrcUrl) {
        togglePlayer();
      } else {
        const firstPlayable = (proj.tracks || []).find((t) => activeVersion(t)?.url);
        if (firstPlayable) loadTrackAudio(firstPlayable, true, 0, proj);
      }
      return;
    }
    if (e.target.closest(".profile-link")) return;
    const c = e.target.closest(".ledger-row, .project-card");
    if (c) navigate(`#/p/${c.dataset.pid}`);
  });
  el.projectGrid.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.target.closest("a, button")) {
      const c = e.target.closest(".ledger-row, .project-card");
      if (c) { e.preventDefault(); navigate(`#/p/${c.dataset.pid}`); }
    }
  });
  el.newProjectBtn.addEventListener("click", () => openUploadPage());
  el.emptyNewBtn.addEventListener("click", () => {
    if (state.projects.length && (state.feedQuery.trim() || state.feedFilter !== "all")) {
      state.feedQuery = "";
      state.feedFilter = "all";
      if (el.feedSearch) el.feedSearch.value = "";
      renderGallery();
      return;
    }
    if ((state.view === "mine" || state.view === "following") && !state.account) openAuthModal("login");
    else if (state.view === "following") navigate("#/members");
    else openUploadPage();
  });
  el.themeToggle.addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));
  el.signinBtn.addEventListener("click", () => openAuthModal("login"));
  el.profileBtn.addEventListener("click", openAccountMenu);
  el.profClose.addEventListener("click", () => { el.profileModal.hidden = true; });
  el.profViewBtn.addEventListener("click", () => {
    el.profileModal.hidden = true;
    navigate(`#/u/${encodeURIComponent(state.user)}`);
  });
  el.profEditBtn.addEventListener("click", () => {
    el.profileModal.hidden = true;
    openEditProfileModal();
  });
  el.profSettingsBtn.addEventListener("click", () => {
    el.profileModal.hidden = true;
    openAccountSettingsModal();
  });
  el.profModBtn?.addEventListener("click", () => {
    el.profileModal.hidden = true;
    navigate("#/mod");
  });
  el.profLogoutBtn.addEventListener("click", async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    setAuthSession(null, null);
    el.profileModal.hidden = true;
    toast("Signed out");
    handleHash();
  });

  // Auth modal events
  el.authClose.addEventListener("click", () => { el.authModal.hidden = true; });
  el.authCancelLogin.addEventListener("click", () => { el.authModal.hidden = true; });
  el.authCancelReg.addEventListener("click", () => { el.authModal.hidden = true; });
  el.authTabLogin.addEventListener("click", () => openAuthModal("login"));
  el.authTabRegister.addEventListener("click", () => openAuthModal("register"));

  el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.loginError.hidden = true;
    try {
      const data = await api("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: el.loginId.value.trim(),
          password: el.loginPw.value,
        }),
      });
      setAuthSession(data.user, data.profile);
      el.loginPw.value = "";
      el.authModal.hidden = true;
      toast(`Signed in as @${data.user.handle}`);
      handleHash();
    } catch (err) {
      el.loginError.hidden = false;
      el.loginError.textContent = err.message;
    }
  });

  el.registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.regError.hidden = true;
    if (el.regPw.value !== el.regPw2.value) {
      el.regError.hidden = false;
      el.regError.textContent = "Passwords do not match.";
      return;
    }
    try {
      const data = await api("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle: el.regHandle.value.trim(),
          email: el.regEmail.value.trim(),
          displayName: el.regDisplay.value.trim(),
          password: el.regPw.value,
        }),
      });
      setAuthSession(data.user, data.profile);
      el.regPw.value = "";
      el.regPw2.value = "";
      el.authModal.hidden = true;
      toast(`Welcome, @${data.user.handle}`);
      handleHash();
    } catch (err) {
      el.regError.hidden = false;
      el.regError.textContent = err.message;
    }
  });

  // Account settings modal events
  el.acctClose.addEventListener("click", () => { el.acctModal.hidden = true; });
  el.acctModOpenBtn?.addEventListener("click", () => {
    el.acctModal.hidden = true;
    navigate("#/mod");
  });
  el.acctClaimForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (el.acctClaimError) el.acctClaimError.hidden = true;
    const code = (el.acctClaimCode?.value || "").trim();
    if (!code) return;
    try {
      const data = await api("/api/mod/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      setAuthSession(data.user, state.currentProfile);
      openAccountSettingsModal();
      refreshBadges();
      toast(`Role updated: ${data.user.role === "admin" ? "Admin" : "Moderator"}`);
    } catch (err) {
      if (el.acctClaimError) {
        el.acctClaimError.hidden = false;
        el.acctClaimError.textContent = err.message;
      } else {
        toast(err.message);
      }
    }
  });
  el.epChangeHandleBtn?.addEventListener("click", () => {
    el.editProfileModal.hidden = true;
    openAccountSettingsModal(true);
  });
  el.acctHandleForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (el.acctHandleError) el.acctHandleError.hidden = true;
    const raw = (el.acctHandle?.value || "").trim().replace(/^@+/, "");
    if (!raw) return;
    const prevHandle = state.user;
    if (el.acctHandleSave) el.acctHandleSave.disabled = true;
    try {
      const data = await api("/api/auth/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle: raw }),
      });
      setAuthSession(data.user, data.profile || state.currentProfile);
      el.acctHandleMeta.textContent = `@${data.user.handle}`;
      if (el.acctHandle) el.acctHandle.value = data.user.handle;
      toast("Handle updated");
      if (!el.viewProfile.hidden && state.activeProfileHandle && state.activeProfileHandle.toLowerCase() === prevHandle.toLowerCase()) {
        state.activeProfileHandle = data.user.handle;
        navigate(`#/u/${encodeURIComponent(data.user.handle)}`);
      } else {
        handleHash();
      }
    } catch (err) {
      if (el.acctHandleError) {
        el.acctHandleError.hidden = false;
        el.acctHandleError.textContent = err.message;
      }
    } finally {
      if (el.acctHandleSave) el.acctHandleSave.disabled = false;
    }
  });
  el.acctEmailForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.acctEmailError.hidden = true;
    try {
      const data = await api("/api/auth/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: el.acctEmail.value.trim() }),
      });
      setAuthSession(data.user, state.currentProfile);
      toast("Email updated");
    } catch (err) {
      el.acctEmailError.hidden = false;
      el.acctEmailError.textContent = err.message;
    }
  });

  el.acctPwForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.acctPwError.hidden = true;
    try {
      await api("/api/auth/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: el.acctCurPw.value,
          newPassword: el.acctNewPw.value,
        }),
      });
      el.acctCurPw.value = "";
      el.acctNewPw.value = "";
      toast("Password updated");
      loadActiveSessions();
    } catch (err) {
      el.acctPwError.hidden = false;
      el.acctPwError.textContent = err.message;
    }
  });

  el.acctSessionsList.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-revoke-session]");
    if (!btn) return;
    const id = btn.dataset.revokeSession;
    el.acctSessionsError.hidden = true;
    try {
      const res = await api(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (res.revokedCurrent) {
        setAuthSession(null, null);
        el.acctModal.hidden = true;
        toast("Signed out");
        handleHash();
      } else {
        toast("Session revoked");
        loadActiveSessions();
      }
    } catch (err) {
      el.acctSessionsError.hidden = false;
      el.acctSessionsError.textContent = err.message;
    }
  });

  el.acctLogoutAllBtn.addEventListener("click", async () => {
    el.acctSessionsError.hidden = true;
    try {
      await api("/api/auth/sessions", { method: "DELETE" });
      setAuthSession(null, null);
      el.acctModal.hidden = true;
      toast("Signed out of all devices");
      handleHash();
    } catch (err) {
      el.acctSessionsError.hidden = false;
      el.acctSessionsError.textContent = err.message;
    }
  });

  el.acctDelToggle.addEventListener("click", () => {
    el.acctDelToggle.hidden = true;
    el.acctDelForm.hidden = false;
    el.acctDelPw.focus();
  });
  el.acctDelCancel.addEventListener("click", () => {
    el.acctDelForm.hidden = true;
    el.acctDelToggle.hidden = false;
    el.acctDelError.hidden = true;
    el.acctDelPw.value = "";
  });
  el.acctDelForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.acctDelError.hidden = true;
    try {
      await api("/api/auth/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: el.acctDelPw.value }),
      });
      setAuthSession(null, null);
      el.acctModal.hidden = true;
      toast("Account deleted");
      navigate("#/");
      handleHash();
    } catch (err) {
      el.acctDelError.hidden = false;
      el.acctDelError.textContent = err.message;
    }
  });

  // Edit Profile modal events
  el.epClose.addEventListener("click", () => { el.editProfileModal.hidden = true; });
  el.epCancel.addEventListener("click", () => { el.editProfileModal.hidden = true; });
  el.epDisplay.addEventListener("input", () => { if (!state.draftAvatar) updateEpAvatarPreview(); });
  el.epAvatarUpload.addEventListener("click", () => el.epAvatarInput.click());
  el.epAvatarRemove.addEventListener("click", () => { state.draftAvatar = null; updateEpAvatarPreview(); });
  async function handleAvatarFile(f) {
    if (!f) return;
    el.epError.hidden = true;
    const progBox = $("#ep-avatar-progress");
    el.epSubmit.disabled = true;
    try {
      const uploaded = await uploadFile(f, "image", (pct) => {
        setUploadProgress(progBox, pct, pct >= 100 ? "Processing…" : "Uploading avatar…");
      });
      setUploadProgress(progBox, null);
      state.draftAvatar = { ...uploaded, scale: 1, posX: 50, posY: 50 };
      updateEpAvatarPreview();
    } catch (err) {
      setUploadProgress(progBox, null);
      el.epError.hidden = false;
      el.epError.textContent = err.message;
    } finally {
      el.epSubmit.disabled = false;
    }
  }

  el.epAvatarInput.addEventListener("change", () => {
    const f = el.epAvatarInput.files?.[0];
    el.epAvatarInput.value = "";
    handleAvatarFile(f);
  });
  bindDropzone($(".avatar-edit-row", el.editProfileModal), (files) => {
    if (files[0]) handleAvatarFile(files[0]);
  });

  const setAvatarZoom = (nextScale) => {
    if (!state.draftAvatar) return;
    state.draftAvatar.scale = Math.min(2.5, Math.max(1, Number(nextScale) || 1));
    updateEpAvatarPreview();
  };
  el.epAvatarScale.addEventListener("input", () => setAvatarZoom(el.epAvatarScale.value));
  el.epAvatarZoomOut?.addEventListener("click", () => setAvatarZoom((state.draftAvatar?.scale || 1) - 0.15));
  el.epAvatarZoomIn?.addEventListener("click", () => setAvatarZoom((state.draftAvatar?.scale || 1) + 0.15));
  el.epAvatarReset.addEventListener("click", () => {
    if (!state.draftAvatar) return;
    state.draftAvatar.scale = 1;
    state.draftAvatar.posX = 50;
    state.draftAvatar.posY = 50;
    updateEpAvatarPreview();
  });

  // Drag-to-reposition & wheel-to-zoom on avatar crop stage
  if (el.epAvatarStage) {
    let dragState = null;
    el.epAvatarStage.addEventListener("pointerdown", (e) => {
      if (!state.draftAvatar || e.button !== 0) return;
      el.epAvatarStage.setPointerCapture(e.pointerId);
      el.epAvatarStage.classList.add("is-dragging");
      dragState = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: Number(state.draftAvatar.posX ?? 50),
        origY: Number(state.draftAvatar.posY ?? 50),
      };
    });
    el.epAvatarStage.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.id || !state.draftAvatar) return;
      const rect = el.epAvatarStage.getBoundingClientRect();
      const sens = 100 / Math.max(120, rect.width);
      const dx = (e.clientX - dragState.startX) * sens;
      const dy = (e.clientY - dragState.startY) * sens;
      state.draftAvatar.posX = Math.min(100, Math.max(0, Math.round(dragState.origX - dx)));
      state.draftAvatar.posY = Math.min(100, Math.max(0, Math.round(dragState.origY - dy)));
      updateEpAvatarPreview();
    });
    const endDrag = (e) => {
      if (!dragState || e.pointerId !== dragState.id) return;
      dragState = null;
      el.epAvatarStage.classList.remove("is-dragging");
    };
    el.epAvatarStage.addEventListener("pointerup", endDrag);
    el.epAvatarStage.addEventListener("pointercancel", endDrag);
    el.epAvatarStage.addEventListener("wheel", (e) => {
      if (!state.draftAvatar) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setAvatarZoom((state.draftAvatar.scale || 1) + delta);
    }, { passive: false });
  }

  [el.epAvatarStage, el.epAvatarPreview].forEach((zone) => {
    if (!zone) return;
    zone.addEventListener("dragover", (e) => {
      if (e.dataTransfer?.types?.includes("Files")) {
        e.preventDefault();
        zone.classList.add("is-drop-over");
      }
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-drop-over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("is-drop-over");
      const f = e.dataTransfer?.files?.[0];
      if (f && f.type.startsWith("image/")) handleAvatarFile(f);
    });
  });
  el.epAddLink.addEventListener("click", () => addEpLinkRow("", ""));
  el.epForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireSignedIn("Sign in to edit your profile.")) return;
    el.epError.hidden = true;
    const links = $$(".link-edit-row", el.epLinksList)
      .map((r) => ({ label: $(".ep-l-lbl", r).value.trim(), url: $(".ep-l-url", r).value.trim() }))
      .filter((l) => l.url);
    const payload = {
      displayName: el.epDisplay.value.trim() || state.user,
      location: el.epLocation.value.trim(),
      bio: el.epBio.value.trim(),
      gear: el.epGear.value.trim(),
      avatar: state.draftAvatar,
      featuredProjectId: el.epFeatured.value || null,
      links,
    };
    try {
      const res = await api(`/api/profiles/${encodeURIComponent(state.user)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      state.currentProfile = res.profile;
      syncAuthUI();
      el.editProfileModal.hidden = true;
      toast("Profile updated");
      if (state.activeProfileHandle && state.activeProfileHandle.toLowerCase() === state.user.toLowerCase()) {
        loadProfile(state.activeProfileHandle);
      } else if (!el.viewMembers.hidden) {
        fetchMembers(el.membersSearch.value);
      }
    } catch (err) {
      el.epError.hidden = false;
      el.epError.textContent = err.message;
    }
  });

  // Notifications & Direct Messages
  function syncBadgesUI() {
    if (el.notifDot) {
      el.notifDot.textContent = String(state.unreadNotifs || 0);
      el.notifDot.hidden = !state.account || !state.unreadNotifs;
    }
    if (el.dmBadge) {
      el.dmBadge.textContent = String(state.dmUnread || 0);
      el.dmBadge.hidden = !state.account || !state.dmUnread;
    }
    if (el.modBadge) {
      el.modBadge.textContent = String(state.modOpenReports || 0);
      el.modBadge.hidden = !state.account || !isModUser() || !state.modOpenReports;
    }
  }

  async function refreshBadges() {
    if (!state.account) return;
    try {
      const [nd, dd] = await Promise.all([
        api("/api/notifications").catch(() => null),
        api("/api/dm/threads").catch(() => null),
      ]);
      if (nd) {
        state.notifications = nd.notifications || [];
        state.unreadNotifs = nd.unreadCount || 0;
        state.modOpenReports = Number(nd.modOpenReports) || 0;
      }
      if (dd) {
        state.dmThreads = dd.threads || [];
        state.dmUnread = dd.unreadCount || 0;
      }
      syncBadgesUI();
    } catch {}
  }

  function renderNotifications() {
    if (!state.notifications.length) {
      el.notifList.innerHTML = `<p class="modal-note">No notifications yet.</p>`;
      return;
    }
    el.notifList.innerHTML = state.notifications.map((n) => {
      const dt = n.createdAt ? new Date(n.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
      return `
        <button type="button" class="notif-item${n.read ? "" : " unread"}" data-notif-id="${esc(n.id)}" data-notif-link="${esc(n.link || "#/")}">
          <span class="notif-item-title">${esc(n.title)}</span>
          ${n.body ? `<span class="notif-item-body">${esc(n.body)}</span>` : ""}
          <span class="notif-item-time">${esc(dt)}</span>
        </button>
      `;
    }).join("");
  }

  async function openNotificationsModal() {
    if (!requireSignedIn("Sign in to view notifications.")) return;
    el.notifList.innerHTML = `<p class="modal-note">Loading…</p>`;
    el.notifModal.hidden = false;
    await refreshBadges();
    renderNotifications();
  }

  el.notifBtn?.addEventListener("click", openNotificationsModal);
  el.notifClose?.addEventListener("click", () => { el.notifModal.hidden = true; });
  el.notifMarkAll?.addEventListener("click", async () => {
    try {
      await api("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      state.notifications.forEach((n) => { n.read = true; });
      state.unreadNotifs = 0;
      syncBadgesUI();
      renderNotifications();
    } catch (err) { toast(err.message); }
  });
  el.notifList?.addEventListener("click", async (e) => {
    const item = e.target.closest("[data-notif-id]");
    if (!item) return;
    const id = item.dataset.notifId;
    const link = item.dataset.notifLink || "#/";
    try {
      const res = await api("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const target = state.notifications.find((n) => n.id === id);
      if (target) target.read = true;
      state.unreadNotifs = res.unreadCount ?? 0;
      syncBadgesUI();
    } catch {}
    el.notifModal.hidden = true;
    navigate(link);
  });

  function renderDmThreads() {
    if (!el.dmThreadsList) return;
    if (!state.dmThreads.length) {
      el.dmThreadsList.innerHTML = `<p class="modal-note" style="padding:12px 0;">No messages yet.</p>`;
      return;
    }
    el.dmThreadsList.innerHTML = state.dmThreads.map((t) => {
      const isAct = state.activeDmHandle && t.handle.toLowerCase() === state.activeDmHandle.toLowerCase();
      return `
        <button type="button" class="dm-thread-row${isAct ? " active" : ""}" data-dm-peer="${esc(t.handle)}">
          <span class="dm-thread-avatar">${avatarInner(t, t.handle)}</span>
          <span class="dm-thread-info">
            <span class="dm-thread-name">@${esc(t.handle)}</span>
            <span class="dm-thread-preview">${esc(t.lastMessage || "")}</span>
          </span>
          ${t.unreadCount ? `<span class="nav-badge">${t.unreadCount}</span>` : ""}
        </button>
      `;
    }).join("");
  }

  function renderDmMessages(peer) {
    if (!el.dmMessagesList) return;
    if (!peer) {
      el.dmThreadHead.innerHTML = `<span class="mono-small">Select a thread or open one by handle above.</span>`;
      el.dmComposeForm.hidden = true;
      el.dmMessagesList.innerHTML = "";
      return;
    }
    el.dmThreadHead.innerHTML = `
      <a href="#/u/${encodeURIComponent(peer.handle)}" class="profile-link">@${esc(peer.handle)}</a>
      <span class="mono-small">${esc(peer.displayName || peer.handle)}</span>
    `;
    el.dmComposeForm.hidden = false;
    if (!state.dmMessages.length) {
      el.dmMessagesList.innerHTML = `<p class="modal-note">No messages with @${esc(peer.handle)} yet. Say hello below.</p>`;
      return;
    }
    const meKey = state.user.toLowerCase();
    el.dmMessagesList.innerHTML = state.dmMessages.map((m) => {
      const mine = (m.from || "").toLowerCase() === meKey;
      const dt = m.createdAt ? new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      return `
        <div class="dm-msg${mine ? " mine" : ""}">
          <span class="dm-msg-text">${esc(m.text)}</span>
          <span class="dm-msg-time">${esc(dt)}</span>
        </div>
      `;
    }).join("");
    el.dmMessagesList.scrollTop = el.dmMessagesList.scrollHeight;
  }

  async function loadDmConversation(handle) {
    if (!state.account || !handle) return;
    try {
      const data = await api(`/api/dm/messages/${encodeURIComponent(handle)}`);
      state.activeDmHandle = data.peer?.handle || handle;
      state.dmMessages = data.messages || [];
      renderDmMessages(data.peer || { handle });
      await refreshBadges();
      renderDmThreads();
    } catch (err) {
      toast(err.message);
    }
  }

  async function openDmView(peerHandle = null) {
    if (!requireSignedIn("Sign in to use Direct Messages.")) {
      navigate("#/");
      return;
    }
    if (state.dmTimer) { clearInterval(state.dmTimer); state.dmTimer = null; }
    state.activeDmHandle = peerHandle || state.activeDmHandle;
    await refreshBadges();
    renderDmThreads();
    if (state.activeDmHandle) {
      await loadDmConversation(state.activeDmHandle);
    } else if (state.dmThreads.length) {
      await loadDmConversation(state.dmThreads[0].handle);
    } else {
      renderDmMessages(null);
    }
    state.dmTimer = setInterval(() => {
      if (state.account && !el.viewDm.hidden && state.activeDmHandle) {
        loadDmConversation(state.activeDmHandle);
      }
    }, 6000);
  }

  el.dmNewForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const h = el.dmNewHandle.value.trim().replace(/^@+/, "");
    if (!h) return;
    el.dmNewHandle.value = "";
    navigate(`#/dm/${encodeURIComponent(h)}`);
  });

  el.dmThreadsList?.addEventListener("click", (e) => {
    const row = e.target.closest("[data-dm-peer]");
    if (!row) return;
    navigate(`#/dm/${encodeURIComponent(row.dataset.dmPeer)}`);
  });

  el.dmComposeForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.activeDmHandle) return;
    const text = el.dmInput.value.trim();
    if (!text) return;
    el.dmInput.value = "";
    try {
      await api(`/api/dm/messages/${encodeURIComponent(state.activeDmHandle)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      await loadDmConversation(state.activeDmHandle);
    } catch (err) {
      el.dmInput.value = text;
      toast(err.message);
    }
  });

  // Reporting Modal & Moderation Console (#/mod)
  function fmtModTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function openReportModal(target) {
    if (!requireSignedIn("Sign in to submit a report.")) return;
    state.reportDraft = target;
    if (el.reportTitle) {
      const kind = target.targetType === "comment" ? "note" : target.targetType === "profile" ? "account" : "project";
      el.reportTitle.textContent = `Report ${kind}`;
    }
    if (el.reportTargetLabel) el.reportTargetLabel.textContent = target.targetLabel || "";
    if (el.reportReason) el.reportReason.value = "spam";
    if (el.reportDetails) el.reportDetails.value = "";
    if (el.reportError) {
      el.reportError.hidden = true;
      el.reportError.textContent = "";
    }
    if (el.reportModal) el.reportModal.hidden = false;
  }

  el.reportClose?.addEventListener("click", () => { if (el.reportModal) el.reportModal.hidden = true; });
  el.reportCancel?.addEventListener("click", () => { if (el.reportModal) el.reportModal.hidden = true; });
  el.reportModal?.addEventListener("click", (e) => {
    if (e.target === el.reportModal) el.reportModal.hidden = true;
  });
  el.reportForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.reportDraft) return;
    if (el.reportError) el.reportError.hidden = true;
    const submitBtn = $("#report-submit");
    if (submitBtn) submitBtn.disabled = true;
    try {
      await api("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: state.reportDraft.targetType,
          targetId: state.reportDraft.targetId,
          projectId: state.reportDraft.projectId || "",
          trackId: state.reportDraft.trackId || "",
          reason: el.reportReason?.value || "other",
          details: el.reportDetails?.value?.trim() || "",
        }),
      });
      if (el.reportModal) el.reportModal.hidden = true;
      state.reportDraft = null;
      toast("Report submitted to moderators");
    } catch (err) {
      if (el.reportError) {
        el.reportError.hidden = false;
        el.reportError.textContent = err.message;
      } else {
        toast(err.message);
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  async function openModView() {
    setActiveView("mod");
    if (!state.account || !isModUser()) {
      el.modContent.innerHTML = `<div class="empty-state"><p class="empty-title">Moderation access required</p><p class="empty-desc">Sign in with a moderator or admin account (or enter a code in Account settings) to open this console.</p><a href="#/" class="btn btn-secondary">Back to feed</a></div>`;
      return;
    }
    if (el.modRolePill) el.modRolePill.textContent = isAdminUser() ? "Admin" : "Moderator";
    $$("[data-mod-tab]", el.modTabs).forEach((b) => {
      b.classList.toggle("active", b.dataset.modTab === state.modTab);
    });
    await loadModOverview();
  }

  async function loadModOverview() {
    if (!el.modContent) return;
    if (!state.modData) {
      el.modContent.innerHTML = `<p class="mono-small">Loading moderation queue…</p>`;
    }
    try {
      const data = await api("/api/mod/overview");
      state.modData = data;
      state.modOpenReports = Number(data.openReportCount) || 0;
      syncBadgesUI();
      renderModView();
    } catch (err) {
      el.modContent.innerHTML = `<div class="empty-state"><p class="empty-title">Could not load moderation queue</p><p class="empty-desc">${esc(err.message)}</p></div>`;
    }
  }

  function renderModView() {
    const d = state.modData;
    if (!d || !el.modContent) return;
    if (el.modRolePill) el.modRolePill.textContent = isAdminUser() ? "Admin" : "Moderator";
    $$("[data-mod-tab]", el.modTabs).forEach((b) => {
      const tab = b.dataset.modTab;
      b.classList.toggle("active", tab === state.modTab);
      if (tab === "reports") {
        b.textContent = d.openReportCount ? `Reports (${d.openReportCount})` : "Reports";
      }
    });

    const q = (state.modSearch || "").trim().toLowerCase();
    const tab = state.modTab;

    if (tab === "reports") {
      const all = d.reports || [];
      const openCount = all.filter((r) => r.status === "open").length;
      const resolvedCount = all.filter((r) => r.status === "resolved").length;
      const dismissedCount = all.filter((r) => r.status === "dismissed").length;
      const filtered = all.filter((r) => {
        if (state.modReportFilter !== "all" && r.status !== state.modReportFilter) return false;
        if (!q) return true;
        return [r.targetLabel, r.targetHandle, r.reason, r.details, r.reporter, r.targetType]
          .some((v) => String(v || "").toLowerCase().includes(q));
      });
      const rows = filtered.length
        ? filtered.map((r) => `
          <article class="mod-row">
            <div class="mod-row-main">
              <div class="mod-row-head">
                <span class="mod-tag${r.status === "open" ? " is-solid" : ""}">${esc(r.status)}</span>
                <span class="mod-tag">${esc(r.targetType)}</span>
                <span class="mod-tag">${esc(r.reason.replace(/_/g, " "))}</span>
                <h3 class="mod-row-title">${esc(r.targetLabel || r.targetId)}</h3>
              </div>
              ${r.details ? `<p class="mod-row-sub">${esc(r.details)}</p>` : ""}
              <div class="mod-row-meta">
                <span>Reported by @${esc(r.reporter)}</span>
                <span>${esc(fmtModTime(r.createdAt))}</span>
                ${r.resolvedBy ? `<span>${esc(r.status)} by @${esc(r.resolvedBy)}</span>` : ""}
              </div>
            </div>
            <div class="mod-row-actions">
              ${r.link ? `<a href="${esc(r.link)}" class="btn btn-secondary btn-sm">Open</a>` : ""}
              ${r.status === "open"
                ? `<button type="button" class="btn btn-primary btn-sm" data-mod-report="${esc(r.id)}" data-status="resolved">Resolve</button>
                   <button type="button" class="btn btn-secondary btn-sm" data-mod-report="${esc(r.id)}" data-status="dismissed">Dismiss</button>`
                : `<button type="button" class="btn btn-secondary btn-sm" data-mod-report="${esc(r.id)}" data-status="open">Reopen</button>`}
              ${r.targetType === "project" && r.projectId
                ? `<button type="button" class="btn btn-danger btn-sm" data-mod-proj="${esc(r.projectId)}" data-action="delete" data-report-id="${esc(r.id)}">Remove project</button>`
                : ""}
              ${r.targetType === "comment" && r.projectId && r.trackId
                ? `<button type="button" class="btn btn-danger btn-sm" data-mod-del-comment="${esc(r.targetId)}" data-pid="${esc(r.projectId)}" data-tid="${esc(r.trackId)}" data-report-id="${esc(r.id)}">Remove note</button>`
                : ""}
              ${r.targetHandle
                ? `<button type="button" class="btn btn-secondary btn-sm" data-mod-suspend="${esc(r.targetHandle)}" data-suspend="1" data-report-id="${esc(r.id)}">Suspend @${esc(r.targetHandle)}</button>`
                : ""}
            </div>
          </article>
        `).join("")
        : `<div class="empty-state"><p class="empty-title">No matching reports</p><p class="empty-desc">Nothing in this queue right now.</p></div>`;

      el.modContent.innerHTML = `
        <div class="mod-toolbar">
          <div class="feed-chips">
            <button type="button" class="feed-chip${state.modReportFilter === "open" ? " active" : ""}" data-mod-rfilter="open">Open (${openCount})</button>
            <button type="button" class="feed-chip${state.modReportFilter === "resolved" ? " active" : ""}" data-mod-rfilter="resolved">Resolved (${resolvedCount})</button>
            <button type="button" class="feed-chip${state.modReportFilter === "dismissed" ? " active" : ""}" data-mod-rfilter="dismissed">Dismissed (${dismissedCount})</button>
            <button type="button" class="feed-chip${state.modReportFilter === "all" ? " active" : ""}" data-mod-rfilter="all">All (${all.length})</button>
          </div>
          <input type="search" id="mod-search-input" class="input mod-search" placeholder="Search reports…" value="${esc(state.modSearch)}" aria-label="Search reports" />
        </div>
        <div class="mod-list">${rows}</div>
      `;
    } else if (tab === "projects") {
      const list = (d.projects || []).filter((pr) => {
        if (!q) return true;
        return [pr.title, pr.owner, pr.visibility, pr.description].some((v) => String(v || "").toLowerCase().includes(q));
      });
      const rows = list.length
        ? list.map((pr) => `
          <article class="mod-row">
            <div class="mod-row-main">
              <div class="mod-row-head">
                ${pr.isPotd ? `<span class="mod-tag is-solid">POTD</span>` : ""}
                ${pr.featured ? `<span class="mod-tag is-solid">Featured</span>` : ""}
                <span class="mod-tag">${esc(pr.visibility)}</span>
                <h3 class="mod-row-title"><a href="#/p/${esc(pr.id)}" class="text-link">${esc(pr.title)}</a></h3>
              </div>
              ${pr.description ? `<p class="mod-row-sub">${esc(pr.description)}</p>` : ""}
              <div class="mod-row-meta">
                <span>by <a href="#/u/${encodeURIComponent(pr.owner)}" class="text-link">@${esc(pr.owner)}</a></span>
                <span>${pr.trackCount} ${pr.trackCount === 1 ? "track" : "tracks"}</span>
                <span>${pr.commentCount} ${pr.commentCount === 1 ? "note" : "notes"}</span>
                <span>${esc(fmtModTime(pr.updatedAt || pr.createdAt))}</span>
              </div>
            </div>
            <div class="mod-row-actions">
              ${pr.visibility === "public"
                ? `<button type="button" class="btn btn-secondary btn-sm" data-mod-proj="${esc(pr.id)}" data-action="${pr.featured ? "unfeature" : "feature"}">${pr.featured ? "Unfeature" : "Feature"}</button>
                   <button type="button" class="btn btn-secondary btn-sm" data-mod-proj="${esc(pr.id)}" data-action="${pr.isPotd ? "clear_potd" : "set_potd"}">${pr.isPotd ? "Unpin POTD" : "Set POTD"}</button>
                   <button type="button" class="btn btn-secondary btn-sm" data-mod-proj="${esc(pr.id)}" data-action="set_visibility" data-vis="private">Hide</button>`
                : `<button type="button" class="btn btn-secondary btn-sm" data-mod-proj="${esc(pr.id)}" data-action="set_visibility" data-vis="public">Make public</button>`}
              <button type="button" class="btn btn-danger btn-sm" data-mod-proj="${esc(pr.id)}" data-action="delete">Delete</button>
            </div>
          </article>
        `).join("")
        : `<div class="empty-state"><p class="empty-title">No matching projects</p></div>`;

      el.modContent.innerHTML = `
        <div class="mod-toolbar">
          <span class="mono-small">${list.length} ${list.length === 1 ? "project" : "projects"} · ${(d.featuredIds || []).length} featured</span>
          <input type="search" id="mod-search-input" class="input mod-search" placeholder="Search title or @handle…" value="${esc(state.modSearch)}" aria-label="Search projects" />
        </div>
        <div class="mod-list">${rows}</div>
      `;
    } else if (tab === "comments") {
      const list = (d.recentComments || []).filter((c) => {
        if (!q) return true;
        return [c.body, c.author, c.projectTitle, c.trackTitle].some((v) => String(v || "").toLowerCase().includes(q));
      });
      const rows = list.length
        ? list.map((c) => `
          <article class="mod-row">
            <div class="mod-row-main">
              <div class="mod-row-head">
                <a href="#/u/${encodeURIComponent(c.author)}" class="text-link"><strong>@${esc(c.author)}</strong></a>
                <span class="mono-small">on <a href="#/p/${esc(c.projectId)}" class="text-link">${esc(c.projectTitle)}</a> · ${esc(c.trackTitle)}</span>
              </div>
              <p class="mod-row-sub">${esc(c.body)}</p>
              <div class="mod-row-meta">
                <span>${esc(fmtModTime(c.createdAt))}</span>
              </div>
            </div>
            <div class="mod-row-actions">
              <a href="#/p/${esc(c.projectId)}" class="btn btn-secondary btn-sm">Open</a>
              <button type="button" class="btn btn-danger btn-sm" data-mod-del-comment="${esc(c.id)}" data-pid="${esc(c.projectId)}" data-tid="${esc(c.trackId)}">Delete</button>
            </div>
          </article>
        `).join("")
        : `<div class="empty-state"><p class="empty-title">No recent notes</p></div>`;

      el.modContent.innerHTML = `
        <div class="mod-toolbar">
          <span class="mono-small">Latest ${list.length} feedback notes</span>
          <input type="search" id="mod-search-input" class="input mod-search" placeholder="Search note text or @handle…" value="${esc(state.modSearch)}" aria-label="Search notes" />
        </div>
        <div class="mod-list">${rows}</div>
      `;
    } else if (tab === "users") {
      const list = (d.accounts || []).filter((u) => {
        if (!q) return true;
        return [u.handle, u.displayName, u.role, u.suspendedReason].some((v) => String(v || "").toLowerCase().includes(q));
      });
      const rows = list.map((u) => {
        const isSelf = state.user && u.handle.toLowerCase() === state.user.toLowerCase();
        const roleTag = u.role !== "member" ? `<span class="mod-tag is-solid">${esc(u.role)}</span>` : `<span class="mod-tag">member</span>`;
        const suspTag = u.suspended ? `<span class="mod-tag is-solid">Suspended</span>` : "";
        const canSuspend = !isSelf && (isAdminUser() || u.role === "member");
        const roleCtrl = isAdminUser() && !isSelf
          ? `<select class="input sort-select" data-mod-role-select="${esc(u.handle)}" aria-label="Role for @${esc(u.handle)}">
              <option value="member"${u.role === "member" ? " selected" : ""}>Member</option>
              <option value="moderator"${u.role === "moderator" ? " selected" : ""}>Moderator</option>
              <option value="admin"${u.role === "admin" ? " selected" : ""}>Admin</option>
            </select>`
          : "";
        const suspBtn = canSuspend
          ? `<button type="button" class="btn ${u.suspended ? "btn-secondary" : "btn-danger"} btn-sm" data-mod-suspend="${esc(u.handle)}" data-suspend="${u.suspended ? "0" : "1"}">${u.suspended ? "Unsuspend" : "Suspend"}</button>`
          : "";
        return `
          <article class="mod-row">
            <div class="mod-row-main">
              <div class="mod-row-head">
                <h3 class="mod-row-title"><a href="#/u/${encodeURIComponent(u.handle)}" class="text-link">@${esc(u.handle)}</a></h3>
                ${roleTag}
                ${suspTag}
              </div>
              <p class="mod-row-sub">${esc(u.displayName)}${u.suspended && u.suspendedReason ? ` · Reason: ${esc(u.suspendedReason)}` : ""}</p>
              <div class="mod-row-meta">
                <span>${u.projectCount} ${u.projectCount === 1 ? "project" : "projects"}</span>
                <span>Joined ${esc(fmtModTime(u.createdAt))}</span>
              </div>
            </div>
            <div class="mod-row-actions">
              ${roleCtrl}
              ${suspBtn}
            </div>
          </article>
        `;
      }).join("");

      const inviteCard = isAdminUser()
        ? `<div class="mod-panel-card">
            <div class="field-label-row">
              <span class="field-label">Moderator invite code</span>
              <span class="mono-small">${d.modCode ? "Active" : "Disabled"}</span>
            </div>
            <p class="modal-note">Share this code with trusted users so they can claim Moderator status in Account settings. Leave blank to disable.</p>
            <form id="mod-code-form" class="mod-word-form">
              <input type="text" id="mod-code-input" class="input" maxlength="64" placeholder="Set or clear invite code…" value="${esc(d.modCode || "")}" />
              <button type="submit" class="btn btn-secondary btn-sm">Save code</button>
            </form>
          </div>`
        : "";

      el.modContent.innerHTML = `
        ${inviteCard}
        <div class="mod-toolbar">
          <span class="mono-small">${list.length} ${list.length === 1 ? "account" : "accounts"}</span>
          <input type="search" id="mod-search-input" class="input mod-search" placeholder="Search @handle or role…" value="${esc(state.modSearch)}" aria-label="Search accounts" />
        </div>
        <div class="mod-list">${rows || `<div class="empty-state"><p class="empty-title">No matching accounts</p></div>`}</div>
      `;
    } else if (tab === "words") {
      const wf = d.wordFilter || { activeCount: 0, customWords: [], defaultWords: [] };
      const customChips = (wf.customWords || []).length
        ? (wf.customWords || []).map((w) => `<button type="button" class="mod-word-chip" data-mod-word="${esc(w)}" data-word-action="remove" title="Click to remove">${esc(w)} ×</button>`).join("")
        : `<span class="mono-small">No custom terms added yet.</span>`;
      const defaultChips = (wf.defaultWords || []).map((item) => `
        <button type="button" class="mod-word-chip${item.enabled ? "" : " is-disabled"}" data-mod-word="${esc(item.word)}" data-word-action="${item.enabled ? "remove" : "restore_default"}" title="${item.enabled ? "Click to disable" : "Click to re-enable"}">${esc(item.word)} ${item.enabled ? "×" : "+"}</button>
      `).join("");

      el.modContent.innerHTML = `
        <div class="mod-panel-card">
          <div class="field-label-row">
            <h2 class="section-title">Word filter (${wf.activeCount} active)</h2>
          </div>
          <p class="modal-note">Blocked terms are automatically censored across projects, tracks, notes, profiles, and messages.</p>
          <form id="mod-word-form" class="mod-word-form">
            <input type="text" id="mod-word-input" class="input" maxlength="64" placeholder="Add blocked word or phrase…" required />
            <button type="submit" class="btn btn-primary btn-sm">Add term</button>
          </form>
        </div>
        <div class="mod-panel-card">
          <h3 class="section-title">Custom blocked terms (${(wf.customWords || []).length})</h3>
          <div class="mod-word-grid">${customChips}</div>
        </div>
        <div class="mod-panel-card">
          <h3 class="section-title">Built-in terms</h3>
          <p class="modal-note">Click a term to toggle it off or restore it.</p>
          <div class="mod-word-grid">${defaultChips}</div>
        </div>
      `;
    } else if (tab === "audit") {
      const logs = (d.auditLog || []).filter((a) => {
        if (!q) return true;
        return [a.actor, a.action, a.target, a.details].some((v) => String(v || "").toLowerCase().includes(q));
      });
      const rows = logs.length
        ? logs.map((a) => `
          <article class="mod-row">
            <div class="mod-row-main">
              <div class="mod-row-head">
                <span class="mod-tag">${esc(a.action.replace(/_/g, " "))}</span>
                <h3 class="mod-row-title">${esc(a.target || "—")}</h3>
              </div>
              ${a.details ? `<p class="mod-row-sub">${esc(a.details)}</p>` : ""}
              <div class="mod-row-meta">
                <span>by @${esc(a.actor)}</span>
                <span>${esc(fmtModTime(a.createdAt))}</span>
              </div>
            </div>
          </article>
        `).join("")
        : `<div class="empty-state"><p class="empty-title">No audit events yet</p></div>`;

      el.modContent.innerHTML = `
        <div class="mod-toolbar">
          <span class="mono-small">Latest ${logs.length} moderation actions</span>
          <input type="search" id="mod-search-input" class="input mod-search" placeholder="Filter audit log…" value="${esc(state.modSearch)}" aria-label="Search audit log" />
        </div>
        <div class="mod-list">${rows}</div>
      `;
    }
  }

  el.modTabs?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mod-tab]");
    if (!btn) return;
    state.modTab = btn.dataset.modTab || "reports";
    state.modSearch = "";
    renderModView();
  });

  el.modContent?.addEventListener("input", (e) => {
    if (e.target?.id === "mod-search-input") {
      state.modSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderModView();
      const next = $("#mod-search-input");
      if (next) {
        next.focus();
        if (typeof pos === "number") next.setSelectionRange(pos, pos);
      }
    }
  });

  el.modContent?.addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-mod-role-select]");
    if (!sel) return;
    const handle = sel.dataset.modRoleSelect;
    const role = sel.value;
    try {
      await api(`/api/mod/users/${encodeURIComponent(handle)}/role`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      toast(`Updated @${handle} to ${role}`);
      await loadModOverview();
    } catch (err) {
      toast(err.message);
      await loadModOverview();
    }
  });

  el.modContent?.addEventListener("submit", async (e) => {
    if (e.target?.id === "mod-word-form") {
      e.preventDefault();
      const inp = $("#mod-word-input");
      const word = (inp?.value || "").trim();
      if (!word) return;
      try {
        await api("/api/mod/words", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "add", word }),
        });
        toast(`Added "${word}" to filter`);
        await loadModOverview();
      } catch (err) { toast(err.message); }
    } else if (e.target?.id === "mod-code-form") {
      e.preventDefault();
      const modCode = ($("#mod-code-input")?.value || "").trim();
      try {
        await api("/api/mod/code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ modCode }),
        });
        toast(modCode ? "Moderator invite code saved" : "Moderator invite code cleared");
        await loadModOverview();
      } catch (err) { toast(err.message); }
    }
  });

  el.modContent?.addEventListener("click", async (e) => {
    const rf = e.target.closest("[data-mod-rfilter]");
    if (rf) {
      state.modReportFilter = rf.dataset.modRfilter || "open";
      renderModView();
      return;
    }

    const rBtn = e.target.closest("[data-mod-report]");
    if (rBtn) {
      const id = rBtn.dataset.modReport;
      const status = rBtn.dataset.status;
      try {
        await api(`/api/mod/reports/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        toast(`Report ${status}`);
        await loadModOverview();
      } catch (err) { toast(err.message); }
      return;
    }

    const pBtn = e.target.closest("[data-mod-proj]");
    if (pBtn) {
      const pid = pBtn.dataset.modProj;
      const action = pBtn.dataset.action;
      const vis = pBtn.dataset.vis;
      const repId = pBtn.dataset.reportId;
      if (action === "delete" && !window.confirm("Permanently remove this project?")) return;
      try {
        await api(`/api/mod/projects/${encodeURIComponent(pid)}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, visibility: vis }),
        });
        if (repId) {
          await api(`/api/mod/reports/${encodeURIComponent(repId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "resolved", note: `Project ${action}` }),
          }).catch(() => {});
        }
        toast(action === "delete" ? "Project removed" : "Project updated");
        await loadModOverview();
      } catch (err) { toast(err.message); }
      return;
    }

    const cBtn = e.target.closest("[data-mod-del-comment]");
    if (cBtn) {
      if (!window.confirm("Delete this note?")) return;
      const commentId = cBtn.dataset.modDelComment;
      const projectId = cBtn.dataset.pid;
      const trackId = cBtn.dataset.tid;
      const repId = cBtn.dataset.reportId;
      try {
        await api("/api/mod/comments", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId, trackId, commentId }),
        });
        if (repId) {
          await api(`/api/mod/reports/${encodeURIComponent(repId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "resolved", note: "Note removed" }),
          }).catch(() => {});
        }
        toast("Note removed");
        await loadModOverview();
      } catch (err) { toast(err.message); }
      return;
    }

    const sBtn = e.target.closest("[data-mod-suspend]");
    if (sBtn) {
      const handle = sBtn.dataset.modSuspend;
      const suspended = sBtn.dataset.suspend === "1";
      const repId = sBtn.dataset.reportId;
      let reason = "";
      if (suspended) {
        const input = window.prompt(`Reason for suspending @${handle} (optional):`, "");
        if (input === null) return;
        reason = input.trim();
      }
      try {
        await api(`/api/mod/users/${encodeURIComponent(handle)}/suspend`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ suspended, reason }),
        });
        if (repId && suspended) {
          await api(`/api/mod/reports/${encodeURIComponent(repId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "resolved", note: reason || "Account suspended" }),
          }).catch(() => {});
        }
        toast(suspended ? `Suspended @${handle}` : `Unsuspended @${handle}`);
        await loadModOverview();
      } catch (err) { toast(err.message); }
      return;
    }

    const wBtn = e.target.closest("[data-mod-word]");
    if (wBtn) {
      const word = wBtn.dataset.modWord;
      const action = wBtn.dataset.wordAction || "remove";
      try {
        await api("/api/mod/words", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, word }),
        });
        toast(action === "remove" ? `Removed "${word}"` : `Restored "${word}"`);
        await loadModOverview();
      } catch (err) { toast(err.message); }
    }
  });

  el.epGearPreset?.addEventListener("change", () => {
    const v = el.epGearPreset.value;
    if (v === "custom") {
      el.epGear.focus();
    } else if (v) {
      el.epGear.value = v;
    }
  });

  // Mini Player controls
  el.miniPlay?.addEventListener("click", () => {
    if (!state.playingProject) return;
    togglePlayer();
  });
  el.miniPrev?.addEventListener("click", () => stepTrack(-1, true));
  el.miniNext?.addEventListener("click", () => stepTrack(1, true));
  el.miniShuffle?.addEventListener("click", () => {
    state.shuffle = !state.shuffle;
    state.queuedNextTrackId = null;
    save("ephoria_proj_shuffle", state.shuffle ? "1" : "0");
    preloadNextTrack();
    if (waState.active && waState.playing) scheduleWebAudioNext(true);
    syncMiniPlayer();
    if (state.activeProject && state.playingProject && state.activeProject.id === state.playingProject.id) renderProject();
  });
  el.miniMute?.addEventListener("click", () => applyVolume(state.volume || 1, !state.muted));
  el.miniVol?.addEventListener("input", (e) => {
    const val = Number(e.target.value);
    applyVolume(val, val === 0);
  });
  el.miniProgressWrap?.addEventListener("click", (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const d = getPlayerDuration();
    if (d > 0) seekPlayerTo(ratio * d);
  });
  el.miniPip?.addEventListener("click", () => { openPipMiniPlayer(); });
  el.miniClose?.addEventListener("click", () => {
    pausePlayer();
    state.miniClosed = true;
    if (state.pipWindow && !state.pipWindow.closed) state.pipWindow.close();
    syncPlayerUI();
  });
  window.addEventListener("resize", syncMiniPlayer);

  setInterval(() => {
    if (state.account) refreshBadges();
  }, 20000);

  document.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    const typing = ["input", "textarea", "select"].includes(tag) || e.target.isContentEditable;
    if (e.key === "Escape") {
      el.projectModal.hidden = true;
      el.trackModal.hidden = true;
      el.profileModal.hidden = true;
      el.authModal.hidden = true;
      el.acctModal.hidden = true;
      el.editProfileModal.hidden = true;
      if (el.followListModal) el.followListModal.hidden = true;
      if (el.notifModal) el.notifModal.hidden = true;
      if (el.reportModal) el.reportModal.hidden = true;
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const hasAudio = Boolean(state.playingProject || (state.activeProject && activeTrack()));
    const k = e.key.toLowerCase();
    const seekBy = (delta) => {
      if (!state.playingSrcUrl) return;
      seekPlayerTo(getPlayerCurTime() + delta);
    };
    if ((e.code === "Space" || k === "k") && hasAudio) {
      e.preventDefault();
      if (state.playingSrcUrl) togglePlayer();
      else if (activeTrack()) loadTrackAudio(activeTrack(), true);
    } else if (e.key === "ArrowLeft" && state.playingSrcUrl) {
      e.preventDefault();
      seekBy(-5);
    } else if (e.key === "ArrowRight" && state.playingSrcUrl) {
      e.preventDefault();
      seekBy(5);
    } else if (k === "j" && state.playingSrcUrl) {
      e.preventDefault();
      seekBy(-10);
    } else if (k === "l" && state.playingSrcUrl) {
      e.preventDefault();
      seekBy(10);
    } else if (k === "m" && hasAudio) {
      e.preventDefault();
      applyVolume(state.volume || 1, !state.muted);
    } else if (k === "n" && !el.viewProject.hidden && activeTrack()) {
      e.preventDefault();
      state.pinnedTs = Math.floor(getPlayerCurTime());
      const pinBtn = $("#pin-comment-ts");
      if (pinBtn) pinBtn.textContent = `Pinned @ ${fmtTime(state.pinnedTs)} ×`;
      $("#comment-input")?.focus();
    } else if (k === "v" && !el.viewProject.hidden) {
      const abBtn = $('[data-action="ab-toggle"]');
      if (abBtn) { e.preventDefault(); abBtn.click(); }
    }
  });

  // Hero actions & scroll-linked hairline
  el.heroNewBtn?.addEventListener("click", () => openUploadPage());
  el.potdSlot?.addEventListener("click", (e) => {
    const playBtn = e.target.closest("[data-feed-play]");
    if (playBtn) {
      e.stopPropagation();
      const pid = playBtn.dataset.feedPlay;
      const proj = (state.dailyProject?.id === pid ? state.dailyProject : null)
        || state.projects.find((p) => p.id === pid);
      if (!proj) return;
      if (state.playingProject?.id === pid && state.playingSrcUrl) {
        togglePlayer();
      } else {
        const firstPlayable = (proj.tracks || []).find((t) => activeVersion(t)?.url);
        if (firstPlayable) loadTrackAudio(firstPlayable, true, 0, proj);
      }
      return;
    }
    if (e.target.closest(".profile-link")) return;
    const frame = e.target.closest("[data-open-pid]");
    if (frame) navigate(`#/p/${frame.dataset.openPid}`);
  });
  el.potdSlot?.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.target.closest("a, button")) {
      const frame = e.target.closest("[data-open-pid]");
      if (frame) { e.preventDefault(); navigate(`#/p/${frame.dataset.openPid}`); }
    }
  });
  el.heroFeature?.addEventListener("click", (e) => {
    if (e.target.closest(".profile-link")) return;
    const frame = e.target.closest("[data-open-pid]");
    if (frame) navigate(`#/p/${frame.dataset.openPid}`);
  });
  el.heroFeature?.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && !e.target.closest("a, button")) {
      const frame = e.target.closest("[data-open-pid]");
      if (frame) { e.preventDefault(); navigate(`#/p/${frame.dataset.openPid}`); }
    }
  });

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let scrollRaf = 0;
  function updateScrollProgress() {
    scrollRaf = 0;
    if (!el.scrollProgress) return;
    if (reducedMotion?.matches) {
      el.scrollProgress.style.transform = "scaleX(0)";
      return;
    }
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = document.documentElement.scrollHeight <= window.innerHeight + 2
      ? 0
      : Math.max(0, Math.min(1, window.scrollY / max));
    el.scrollProgress.style.transform = `scaleX(${ratio.toFixed(4)})`;
  }
  window.addEventListener("scroll", () => {
    if (!scrollRaf) scrollRaf = window.requestAnimationFrame(updateScrollProgress);
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (!scrollRaf) scrollRaf = window.requestAnimationFrame(updateScrollProgress);
  }, { passive: true });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  // January 1 only monochrome New Year feature
  const nyBanner = $("#ny-banner");
  const nyCanvas = $("#ny-canvas");
  const nyTitle = $("#ny-title");
  const nyDate = $("#ny-date");
  const nyBurstBtn = $("#ny-burst-btn");
  const nyDismissBtn = $("#ny-dismiss-btn");
  let nyBurstTimer = 0;

  function launchMonoSparks() {
    if (!nyCanvas || reducedMotion?.matches) return;
    const ctx = nyCanvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    nyCanvas.width = Math.floor(w * dpr);
    nyCanvas.height = Math.floor(h * dpr);
    nyCanvas.hidden = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const ink = getComputedStyle(document.documentElement).getPropertyValue("--color-ink").trim() || "#111111";
    const particles = [];
    const origins = [
      { x: w * 0.25, y: h * 0.26 },
      { x: w * 0.72, y: h * 0.22 },
      { x: w * 0.5, y: h * 0.18 },
    ];
    origins.forEach((orig, idx) => {
      const delay = idx * 180;
      for (let i = 0; i < 28; i++) {
        const ang = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.14;
        const spd = 1.6 + Math.random() * 2.8;
        particles.push({
          x: orig.x,
          y: orig.y,
          px: orig.x,
          py: orig.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.4,
          life: 1,
          decay: 0.015 + Math.random() * 0.01,
          delay,
        });
      }
    });

    const start = performance.now();
    if (nyBurstTimer) cancelAnimationFrame(nyBurstTimer);
    const tick = (now) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (const p of particles) {
        if (elapsed < p.delay || p.life <= 0) continue;
        alive = true;
        p.px = p.x;
        p.py = p.y;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.045;
        p.life -= p.decay;
        ctx.globalAlpha = Math.max(0, p.life * 0.78);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (alive || elapsed < 500) {
        nyBurstTimer = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
        nyCanvas.hidden = true;
      }
    };
    nyBurstTimer = requestAnimationFrame(tick);
  }

  function syncNewYearFeature() {
    if (!nyBanner) return;
    const now = new Date();
    const isJan1 = now.getMonth() === 0 && now.getDate() === 1;
    const yr = now.getFullYear();
    let dismissed = false;
    try { dismissed = sessionStorage.getItem(`ephoria_ny_dismissed_${yr}`) === "1"; } catch {}
    const show = isJan1 && !dismissed;
    nyBanner.hidden = !show;
    if (!show) return;
    if (nyDate) nyDate.textContent = `01.01.${yr}`;
    if (nyTitle) nyTitle.textContent = `Happy New Year ${yr}`;
    const seenKey = `ephoria_ny_burst_${yr}`;
    if (!load(seenKey, "")) {
      save(seenKey, "1");
      setTimeout(launchMonoSparks, 240);
    }
  }

  nyBurstBtn?.addEventListener("click", launchMonoSparks);
  nyDismissBtn?.addEventListener("click", () => {
    const yr = new Date().getFullYear();
    try { sessionStorage.setItem(`ephoria_ny_dismissed_${yr}`, "1"); } catch {}
    nyBanner.hidden = true;
  });
  setInterval(syncNewYearFeature, 30000);

  function initAmbientShader() {
    const canvas = $("#ambient-shader");
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" })
      || canvas.getContext("experimental-webgl", { alpha: true, antialias: false });
    if (!gl) return;

    const vertSrc = `
      attribute vec2 a_pos;
      void main() {
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fragSrc = `
      precision mediump float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform vec2 u_mouse;
      uniform float u_energy;
      uniform vec3 u_bg;
      uniform vec3 u_ink;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 st = gl_FragCoord.xy / u_res.xy;
        float aspect = u_res.x / max(1.0, u_res.y);
        vec2 uv = (st - 0.5) * vec2(aspect, 1.0);
        vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);

        float t = u_time * (0.28 + u_energy * 0.45);
        float dMouse = length(uv - m);
        float ripple = sin(dMouse * 14.0 - u_time * 1.4) * exp(-dMouse * 2.4) * (0.12 + u_energy * 0.25);

        vec2 warp = vec2(
          fbm(uv * 1.85 + vec2(t * 0.14, -t * 0.09)),
          fbm(uv * 1.85 + vec2(-t * 0.11, t * 0.13) + 4.2)
        );

        float wave1 = sin((uv.x * 2.2 + uv.y * 1.1) * 3.1 + t * 0.6 + warp.x * 3.2);
        float wave2 = cos((uv.y * 2.4 - uv.x * 0.9) * 2.7 - t * 0.45 + warp.y * 3.0);
        float field = (warp.x + warp.y) * 2.8 + (wave1 + wave2) * 0.45 + ripple;

        // Crisp topographic acoustic contour hairlines
        float band = abs(fract(field * 2.2) - 0.5);
        float line = 1.0 - smoothstep(0.015, 0.075, band);

        // Soft secondary harmonic groove
        float fineBand = abs(fract(field * 4.4 + 0.25) - 0.5);
        float fineLine = (1.0 - smoothstep(0.01, 0.05, fineBand)) * 0.35;

        // Calm edge vignette so center text stays effortless to read
        float rad = length(uv);
        float mask = smoothstep(1.35, 0.2, rad);
        float dither = (hash(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.008;

        float strength = (0.048 + u_energy * 0.052) * mask;
        float mixAmt = clamp((line + fineLine) * strength + dither, 0.0, 0.14);
        vec3 col = mix(u_bg, u_ink, mixAmt);
        gl_FragColor = vec4(col, 1.0);
      }
    `;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    const vs = compile(gl.VERTEX_SHADER, vertSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uEnergy = gl.getUniformLocation(prog, "u_energy");
    const uBg = gl.getUniformLocation(prog, "u_bg");
    const uInk = gl.getUniformLocation(prog, "u_ink");

    function parseColorVec(str, fallback) {
      const s = String(str || "").trim();
      if (/^#[0-9a-fA-F]{6}$/.test(s)) {
        return [
          parseInt(s.slice(1, 3), 16) / 255,
          parseInt(s.slice(3, 5), 16) / 255,
          parseInt(s.slice(5, 7), 16) / 255,
        ];
      }
      const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
      return fallback;
    }

    let bgVec = [0.976, 0.976, 0.976];
    let inkVec = [0.067, 0.067, 0.067];

    function refreshColors() {
      const cs = getComputedStyle(document.documentElement);
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      bgVec = parseColorVec(cs.getPropertyValue("--color-bg"), isDark ? [0.051, 0.051, 0.051] : [0.976, 0.976, 0.976]);
      inkVec = parseColorVec(cs.getPropertyValue("--color-ink"), isDark ? [0.961, 0.961, 0.961] : [0.067, 0.067, 0.067]);
      gl.uniform3fv(uBg, bgVec);
      gl.uniform3fv(uInk, inkVec);
    }

    let targetMouse = [0.5, 0.4];
    let smoothMouse = [0.5, 0.4];
    let smoothEnergy = 0;
    let rafId = 0;
    const startTs = performance.now();

    function resize() {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(uRes, w, h);
      }
    }

    function currentAudioEnergy(nowSec) {
      if (!state.isPlaying || !state.playingSrcUrl) return 0;
      const tr = (state.playingProject?.tracks || []).find((t) => t.id === state.playingTrackId);
      const ver = activeVersion(tr);
      const peaks = ver?.peaks;
      const dur = getPlayerDuration(ver);
      if (Array.isArray(peaks) && peaks.length && dur > 0) {
        const ratio = Math.max(0, Math.min(0.999, getPlayerCurTime() / dur));
        const idx = Math.floor(ratio * peaks.length);
        return Math.min(1, Math.max(0.15, Number(peaks[idx]) || 0.4));
      }
      return 0.35 + 0.25 * Math.sin(nowSec * 3.2);
    }

    function drawFrame(now) {
      const t = (now - startTs) * 0.001;
      smoothMouse[0] += (targetMouse[0] - smoothMouse[0]) * 0.06;
      smoothMouse[1] += (targetMouse[1] - smoothMouse[1]) * 0.06;
      const targetEnergy = currentAudioEnergy(t);
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.1;

      gl.uniform1f(uTime, t);
      gl.uniform2f(uMouse, smoothMouse[0], smoothMouse[1]);
      gl.uniform1f(uEnergy, smoothEnergy);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function loop(now) {
      if (document.hidden || reducedMotion?.matches) {
        rafId = 0;
        return;
      }
      drawFrame(now);
      rafId = window.requestAnimationFrame(loop);
    }

    syncShaderColors = () => {
      refreshColors();
      if (reducedMotion?.matches || document.hidden) drawFrame(performance.now());
    };

    window.addEventListener("pointermove", (e) => {
      targetMouse = [
        Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth))),
        Math.max(0, Math.min(1, 1 - e.clientY / Math.max(1, window.innerHeight))),
      ];
    }, { passive: true });

    window.addEventListener("resize", () => {
      resize();
      if (reducedMotion?.matches) drawFrame(performance.now());
    }, { passive: true });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !reducedMotion?.matches && !rafId) {
        rafId = window.requestAnimationFrame(loop);
      }
    });

    resize();
    refreshColors();
    drawFrame(performance.now());
    if (!reducedMotion?.matches) {
      rafId = window.requestAnimationFrame(loop);
    }
  }

  // Boot
  (async () => {
    applyTheme(state.theme);
    initAmbientShader();
    applyVolume(state.volume, false);
    syncNewYearFeature();
    await loadSession();
    handleHash();
    updateScrollProgress();
  })();
})();
