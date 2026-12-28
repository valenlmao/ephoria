# ephoria (Storyden Edition)

Self-hosted **Storyden** instance (Go API + SQLite + Next.js in one Docker container) configured for **ephoria**, a minimal monochrome forum & resource library for music producers.

## Local Instance

- **Running container**: `ephoria-storyden` (`ghcr.io/southclaws/storyden:latest`)
- **Persistent storage**: `./data/` (SQLite `data.db` + uploaded assets & theme files)
- **OpenAPI interactive docs**: `/api/docs`
- **Local prototype admin account** *(change this password before hosting publicly!)*:
  - Handle: `ephoria`
  - Password: `ephoria-local-dev`

## What's Customized (Zero Core Forking Needed)

Everything is applied cleanly via Storyden's built-in **Admin API + Custom Theme API** so upstream container upgrades stay painless:

- **Theme CSS** ([ephoria-theme.css](file:///home/antigravity/ephoria-storyden/ephoria/ephoria-theme.css)):
  - Locks Storyden's `--colors-accent-light-*` and `--colors-accent-dark-*` Panda CSS ramps to pure neutral **OKLCH monochrome** (`hue 0, chroma 0`).
  - Loads thin **Montserrat (`300`)** for header descriptions and subtitles.
  - Styles inline `.mp3` preview players and upload-policy toasts.
- **Theme Script** ([ephoria-upload-rules.js](file:///home/antigravity/ephoria-storyden/ephoria/ephoria-upload-rules.js)):
  - Intercepts file pickers and drag-and-drop uploads to enforce **`.mp3` audio (≤ 25 MB)** and **JPG/PNG/WebP/GIF images (≤ 5 MB)** only, with a toast explaining to share WAVs, zips, and software via external links.
  - Enhances `.mp3` links inside threads and Library items into inline `<audio controls>` players.
- **Categories** (monochrome hex swatches): `Sample Packs` (`#171717`), `Music Demos` (`#525252`), `Software` (`#8a8a8a`).
- **Seeded Content**: 6 published discussions (1 pinned feedback thread + sample packs, demos, software with grayscale cover art and real `.mp3` preview loops) + 3 curated **Library** pages.

## Common Commands

```bash
# Start / restart
docker compose -f compose.ephoria.yaml up -d

# Stop
docker compose -f compose.ephoria.yaml down

# Re-apply theme / branding / categories (idempotent)
node ephoria/setup.mjs
```

> **Note:** Your earlier standalone prototype is still untouched at `/home/antigravity/ephoria`.
> **Production tip:** Remember to add server-side MIME/extension enforcement (or a reverse-proxy/plugin check) alongside the theme script before opening direct uploads to the public internet.
