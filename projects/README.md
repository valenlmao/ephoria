# ephoria / projects

Minimal **`[untitled]`-style** listening and project workspace pages for music producers — pure OKLCH monochrome, text-only branding (no logo), and thin `Montserrat` subtitles.

## Features

- **Project Gallery (`#/`)**: Filter by `All`, `Mine`, or `Public`, create blank or cover-art projects (`untitled sketch`, EPs, beat tapes, demo packs).
- **Listening Page (`#/p/:id`)**:
  - Square sleeve cover + title + producer handle + track count & total duration.
  - Interactive **waveform scrubber** with clickable **timestamp comment pin markers**.
  - **Mix version stacking (A/B revisions)**: Add `v2`, `v3`, … `.mp3` bounces onto the same track and switch between them instantaneously without losing playback position.
  - **Transport**: `Prev`, `Play / Pause`, `Next`, `Loop`, playback speed (`0.75×`, `1×`, `1.25×`, `1.5×`), optional `.mp3` Download toggle.
  - **Tracklist**: Add `.mp3` tracks, reorder (`↑` / `↓`), delete, edit inline **Notes / Lyrics**, leave **timestamped feedback notes** (`Pin 0:04`).
  - **Privacy & Share links**: `Public`, `Unlisted` (secret `?key=` share link), or `Private` (owner only), with one-click `Copy link`.
  - **External stems links**: Attach Google Drive, Dropbox, MEGA, SoundCloud, etc. for full WAV stems and ZIP packs.
- **Producer Profile System (`#/members`, `#/u/:handle`)**:
  - **Producer Directory (`#/members`)**: Searchable list of handles by name, bio, location, or DAW/gear, with live project/follower counts and one-click `Follow` / `Following`.
  - **Profile Pages (`#/u/:handle`)**: Circular avatar (uploaded image or monogram initial), display name, `@handle`, location, DAW/gear setup, thin `Montserrat` bio, external links (up to 6), **Pinned project** spotlight, and `Projects` / `Following` tabs.
  - **Edit Profile modal**: Avatar upload, display name, bio, DAW/gear, location, pinned project picker, and external links (authenticated owner only).
  - Clickable producer handles across the gallery cards, listening page hero, and timestamped feedback notes.
- **Real Account & Session System**:
  - Salted `scrypt` password hashing (`crypto.timingSafeEqual`) + SHA-256 hashed session tokens stored in `HttpOnly; SameSite=Lax` cookies (30-day TTL).
  - Sign up (`Create account`), Sign in (handle or email), Sign out, update email, change password (rotates & revokes old sessions), and password-confirmed Account Deletion.
  - All mutations (uploads, projects, tracks, versions, comments, profile edits, follows) enforce server-side session authentication and ownership.
  - Seeded local demo account: handle `you` / email `you@ephoria.local`, password `ephoria-local`. (Seeded handles `nina.wav`, `kaito`, `ravi`, `sora` are reserved.)
- **Strict direct uploads** (client + server magic-byte validated):
  - Audio: `.mp3` only (max **25 MB**).
  - Images (cover art & profile avatars): `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif` (max **5 MB**).

## Run locally

```bash
npm install
npm start
```

Runs on port `3001` by default (override with `PORT=3002 npm start`). Persistent data lives in `data/projects.json`, `data/profiles.json`, `data/accounts.json`, and `data/sessions.json`, and uploads in `uploads/`.
