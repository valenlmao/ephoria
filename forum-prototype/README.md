# ephoria

A minimal, monochrome **Flarum-inspired** local forum prototype for music producers to share **sample packs**, **music demos**, and **software**.

## What We Learned from Flarum (Applied Here)

Flarum replaces old "filing-cabinet" forum tables with a fast, conversational two-column flow built around focused core extensions:

- **Welcome Hero & `IndexPage`**: Dismissible centered hero banner (`ephoria` + thin `Montserrat` `300` subtitle), left sidebar with **`Start a Discussion`**, `All Discussions`, `Following`, `Tags`, primary tag swatches (`Sample Packs`, `Music Demos`, `Software`), and secondary tags.
- **Scannable `DiscussionList`**: Compact rows with circular author avatars, corner **Pinned** / **Locked** badges, bold unread titles vs. regular read titles, last-activity line (`↩ author replied …`), quick `.mp3` audition pill, tag pills, and reply count.
- **Dedicated `TagsPage` (`#/tags`)**: Primary tag tile grid with descriptions, discussion counts, and latest discussion previews plus secondary tag cloud.
- **Full-Page `DiscussionPage` (`#/d/:id`) + Vertical `PostStreamScrubber`**: Tag hero banner, flat chronological post stream separated by hairlines (`#1`, `#2`, …), sticky right sidebar with `Reply`, `Follow`, `Pin`, `Lock`, `Edit`, `Delete`, and a live draggable **vertical post scrubber** (`1 of 4 posts`).
- **Bottom Slide-Up `Composer`**: Docked drawer with minimize, expand, and close controls for both starting discussions and posting replies—including a Markdown mini-toolbar (`**bold**`, `*italic*`, `` `code` ``, `> quote`, links), `Write` / `Preview` tabs, and `Pin time` for audio timestamps.
- **Core Interactions**: `Likes` on both discussions and individual replies, `@mentions` with auto-linking, live **Notifications** bell dropdown, `Following` subscriptions, `Latest` / `Top` / `Newest` / `Oldest` sorting, and read/unread tracking with `Mark all as read`.

## Music Producer Features Preserved

- **Direct uploads (strictly validated on client and server)**:
  - Audio: `.mp3` only (max 25 MB; extension, MIME, and MP3/ID3 magic bytes verified).
  - Images: `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif` (max 5 MB; extension, MIME, and magic bytes verified).
- **External links (any `http://` or `https://` URL)**: Google Drive, Dropbox, MEGA, SoundCloud, YouTube, GitHub, Gumroad, Bandcamp, etc., with auto-detected platform labels.
- **Audio playback**: Inline waveform player on discussions, quick `.mp3` preview chips on the list, persistent bottom audio dock, and clickable `m:ss` timestamps inside replies.
- **Design**: Pure OKLCH monochrome (`monolith-paper` light / `carbon-pressing` dark), thin `Montserrat` (`300`) subtitles, and Hallmark mobile hard-floor CSS (`320 / 375 / 414 / 768 px`).

## Run locally

```bash
npm install
npm start
```

Override port with `PORT=4000 npm start`.

## Keyboard shortcuts

`/` search · `C` or `N` compose / reply · `Space` play / pause · `Esc` close composer, dropdown, or modal

## Key API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/posts` | List discussions (`category`, `tag`, `q`, `sort=latest\|top\|newest\|oldest`, `bookmarked`, `user`) |
| `GET` | `/api/posts/:id` | Fetch discussion and reply stream |
| `POST` | `/api/posts` | Start a discussion (fires `@mention` notifications) |
| `PATCH` / `DELETE` | `/api/posts/:id` | Edit or delete own discussion |
| `POST` | `/api/posts/:id/sticky` | Toggle pinned (sticky) state |
| `POST` | `/api/posts/:id/lock` | Toggle locked state (blocks new replies when locked) |
| `POST` | `/api/posts/:id/upvote` | Toggle like on discussion OP |
| `POST` | `/api/posts/:id/bookmark` | Toggle Follow (subscription) |
| `POST` | `/api/posts/:id/comments` | Post reply (supports `timestamp`, `@mentions`, notifies OP & followers) |
| `POST` | `/api/posts/:id/comments/:commentId/like` | Toggle like on a reply |
| `DELETE` | `/api/posts/:id/comments/:commentId` | Delete own reply |
| `GET` | `/api/tags` | Primary tag tiles and secondary tag counts |
| `GET` / `POST` | `/api/notifications`, `/api/notifications/read` | Load and mark notifications read |
| `POST` | `/api/upload` | Strict `.mp3` and raster image upload |
| `GET` | `/api/download/:filename` | Safe download for uploaded files |
