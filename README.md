# ephoria

Minimal monochrome music producer forum and `[untitled]`-style project listening platform for sharing **sample packs**, **music demos**, and **software**.

## Design System

- **Pure black & white monochrome** (zero color saturation: `R = G = B` on every token):
  - Light: `#F9F9F9` background, `#FFFFFF` surface, `#111111` ink/accent
  - Dark: `#0D0D0D` background, `#161616` surface, `#F5F5F5` ink/accent
- **Text-only branding** (`ephoria`) — no logo mark or icon dot.
- **Typography:** `Plus Jakarta Sans` (display headings), `Inter` (body), thin `Montserrat` `300` (subtitles), `JetBrains Mono` (metadata & timecodes).
- **Direct upload rules** (client + server magic-byte validated):
  - Audio: `.mp3` only (max **25 MB**)
  - Images (cover art & avatars): `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif` (max **5 MB**)
  - WAV stems, ZIP packs, presets, and installers are shared via external `http://` / `https://` links.

## Repository Structure

| Folder | Description | Default Port |
| --- | --- | --- |
| `projects/` | **Main app (`ephoria / projects`)** — `[untitled]`-style listening pages, waveform scrubber, A/B mix versions, timestamped notes, Producer Profile System (`#/members`, `#/u/:handle`), and real `scrypt` + `HttpOnly` cookie Accounts & Sessions | `3001` |
| `storyden-config/` | Self-hosted **Storyden** forum Docker Compose file, monochrome theme CSS, `.mp3`/image upload helper script (with inline `<audio>` player enhancement), and idempotent setup/seed script | `8000` |
| `forum-prototype/` | Earlier standalone Flarum-inspired local forum prototype (Express + JSON store, scrubber, tags, mentions, notifications, markdown-lite) | `3000` |

## Quick Start (`projects/`)

```bash
cd projects
npm install
npm start
```

Data auto-seeds into `projects/data/` on first run (`projects.json`, `profiles.json`, `accounts.json`, `sessions.json`).

- **Seeded demo account:** handle `you` (or `you@ephoria.local`), password `ephoria-local`
- Reserved seeded handles: `nina.wav`, `kaito`, `ravi`, `sora`

See `PROGRESS.txt` for the full project handoff log, API map, completed verification notes, and suggested next steps.
