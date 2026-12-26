<p align="center">
  <img src="https://teamfreeservices.pages.dev/banner.webp" alt="team FREESERVICES" width="760" />
</p>

<h1 align="center">OneDeck — team FREESERVICES</h1>

> **No ads, no sign-ups, not even a 'Buy Me a Coffee' button. Just fast, clean, open-source web tools.**
>
> 광고, 회원가입, 'Buy Me a Coffee' 버튼조차 없습니다. 오직 빠르고 깔끔한 오픈소스 웹 도구뿐입니다.

OneDeck is the free hub for all your daily browser tools. Open one page, search, and jump to any tool in one click. Most tools run fully in your browser, so your files stay on your device.

Live site: [teamfreeservices.pages.dev](https://teamfreeservices.pages.dev)

## Live tools (18 services)

| # | Tool | What it does | Live link |
|---|------|--------------|-----------|
| 1 | **OneDeck** | Hub with search, tabs and shortcuts for every tool | [fs-onedeck.pages.dev](https://fs-onedeck.pages.dev) |
| 2 | **SnapNote** | Markdown notes that save at once | [fs-snapnote.pages.dev](https://fs-snapnote.pages.dev) |
| 3 | **JsonLens** | JSON, Base64, JWT and regex tools | [fs-jsonlens.pages.dev](https://fs-jsonlens.pages.dev) |
| 4 | **TimeGrid** | Pomodoro timer and today to-do list | [fs-timegrid.pages.dev](https://fs-timegrid.pages.dev) |
| 5 | **DropSend** | Send text and files with a 6-digit code (auto delete) | [fs-dropsend.pages.dev](https://fs-dropsend.pages.dev) |
| 6 | **PixelLite** | Convert, resize and compress images, remove EXIF, or make a PDF | [fs-pixellite.pages.dev](https://fs-pixellite.pages.dev) |
| 7 | **FrameShot** | Turn screenshots and code into framed images | [fs-frameshot.pages.dev](https://fs-frameshot.pages.dev) |
| 8 | **QuickQR** | QR codes, passwords and UUIDs. No sign-up | [fs-quickqr.pages.dev](https://fs-quickqr.pages.dev) |
| 9 | **ClipRec** | Record a tab or window in the browser | [fs-cliprec.pages.dev](https://fs-cliprec.pages.dev) |
| 10 | **PDFKit** | Merge, split and convert PDF files locally | [fs-pdfkit.pages.dev](https://fs-pdfkit.pages.dev) |
| 11 | **SafeShot** | Blur, mosaic or paint over private parts of a screenshot | [fs-safeshot.pages.dev](https://fs-safeshot.pages.dev) |
| 12 | **DiffNote** | Compare two texts and clean up text | [fs-diffnote.pages.dev](https://fs-diffnote.pages.dev) |
| 13 | **TrimLite** | Trim videos, mute them and make GIFs or animated WebP | [fs-trimlite.pages.dev](https://fs-trimlite.pages.dev) |
| 14 | **AudioExtract** | Take the audio out of a video as MP3 or WAV | [fs-audioextract.pages.dev](https://fs-audioextract.pages.dev) |
| 15 | **ColorPick** | Pick colors from images and copy HEX, RGB and Tailwind | [fs-colorpick.pages.dev](https://fs-colorpick.pages.dev) |
| 16 | **UnitFlow** | Convert units, number bases and Unix time as you type | [fs-unitflow.pages.dev](https://fs-unitflow.pages.dev) |
| 17 | **OCRSnap** | Copy the text out of images (Korean and English), auto-mask sensitive info | [fs-ocrsnap.pages.dev](https://fs-ocrsnap.pages.dev) |
| 18 | **BgClear** | Remove image backgrounds into a clear PNG | [fs-bgclear.pages.dev](https://fs-bgclear.pages.dev) |

## Privacy & Data Processing

Your files are your business. Here is exactly what stays on your device and what does not.

### 1. Tools that run 100% locally

These 15 tools do all processing in your browser. Your files, images, text and recordings are never uploaded to a server.

- **SnapNote** — Markdown notes saved in your browser; cloud sync only if you sign in and turn it on
- **PixelLite** — image convert, resize, compress, EXIF control, image to PDF
- **FrameShot** — screenshot and code frames
- **SafeShot** — blur, mosaic and solid paint redaction
- **DiffNote** — text compare and clean-up
- **TrimLite** — video trim, mute, GIF and animated WebP export
- **AudioExtract** — audio extraction to MP3 and WAV
- **ColorPick** — image color picker
- **UnitFlow** — unit, base and Unix time converter
- **JsonLens** — JSON, Base64, JWT and regex tools
- **QuickQR** — QR codes, passwords and UUIDs
- **TimeGrid** — Pomodoro timer and to-do list
- **ClipRec** — tab and window recorder
- **OCRSnap** — OCR text extraction and auto-masking
- **PDFKit** — PDF merge, split and convert

Notes:

- **OCRSnap**, **PDFKit** and **BgClear** use WebAssembly engines (Tesseract.js, pdf.js, ONNX Runtime). The engine and language/model files are downloaded from a CDN as static assets. Your files are processed on your device and are not part of that request.
- **BgClear** runs its background-removal model in the browser with WebAssembly/WebGPU. Only the model weights are downloaded; the image stays local.
- **OneDeck** keeps tabs, tools and settings in your browser's local storage. Cloud sync is optional and off unless Supabase keys are set.

### 2. DropSend: server storage and auto-delete

DropSend is the one tool that needs a server, because the point is to hand a file or text to another device.

- **Where it goes**: the DropSend Worker stores the entry in Cloudflare KV, keyed by a random 6-digit code. Files are stored as base64 inside that KV value; the Cloudflare account used here does not have R2 enabled.
- **Why it is needed**: the sender and the receiver do not share a browser, so the payload must sit somewhere short-lived that both can reach.
- **Limits**: text up to 20,000 characters, files up to 10 MB. File names are cleaned of path characters and trimmed to 180 characters.
- **Auto-delete**: text codes expire after **10 minutes**; file codes expire after **24 hours**. Both use Cloudflare KV's `expirationTtl`, so entries are removed automatically. There is no "keep forever" option.
- **Abuse protection**: sends are rate-limited per IP (30 per minute). The Worker reads `CF-Connecting-IP` only to count requests for that limit; the counter key expires after 60 seconds.
- **No accounts, no tracking**: DropSend has no login and no analytics. Anyone with the code can open the item until it expires.

### 3. What Cloudflare and Supabase process

**Cloudflare** (hosting, Workers, KV):

- Serves the static sites through Cloudflare Pages (`fs-*.pages.dev`, `teamfreeservices.pages.dev`).
- Runs the DropSend Worker (`fs-dropsend-api`) and its KV store. Cloudflare processes the request body, file bytes and short-lived codes described above, plus standard request logs and IP metadata that any web host sees.
- Cloudflare's own privacy terms apply to that infrastructure data. The app has no analytics scripts.

**Supabase** (optional cloud sync for OneDeck and SnapNote; the only place with user accounts):

- Used only when `SUPABASE_URL` and `SUPABASE_ANON_KEY` are set at build time. With empty values, the apps are local-only and Supabase is never contacted.
- Sign-in uses username and password mapped to a fake email address (`u-<hex>@users.toolhub.app`). No real email, name or phone number is asked for.
- Sync stores what you choose to sync: OneDeck tabs/tools/settings, and SnapNote notes if you sign in and turn cloud sync on.
- Row-level security in `supabase/schema.sql` keeps each user's rows private to that user.
- If you never sign in, nothing is sent to Supabase.

**Short version**: local tools never upload your files. DropSend uploads only what you send, only for 10 minutes (text) or 24 hours (files). Cloudflare handles hosting and that short-lived storage. Supabase is optional and only holds your account and synced settings/notes.

## Where things are

- `src/sections/Hub.tsx`: main hub screen (search, tabs, preview, shortcuts, context menus).
- `src/components/HubModals.tsx`: modal dialogs (tool, tab, confirm, shortcuts, sync conflict).
- `src/components/ToolMarquee.tsx`: scrolling tool rows on the MAIN tab.
- `src/lib/hubStore.tsx`: state, local storage, auth and sync logic.
- `src/lib/hubData.ts`: types, preset tools, URL and query helpers.
- `src/lib/supabase.ts`: Supabase client and username-to-email mapping.
- `src/worker/index.ts`: Cloudflare Worker in front of the static assets.
- `apps/<name>/`: source of each tool app (AudioExtract, BgClear, …). Each app is a small Vite + React + Tailwind project.
- `landing/`: static landing page for team FREESERVICES (`teamfreeservices.pages.dev`).
- `supabase/schema.sql`: table and row-level security SQL for Supabase.
- `wrangler.jsonc`: Cloudflare Worker and static asset config.
- `brand/`: logo and brand images.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173 (Vite + the Worker in workerd)
npm run build      # dist/client (assets) + Worker bundle
npm run typecheck
npm test
```

Copy `.env.example` to `.env.local` and fill `SUPABASE_URL` and
`SUPABASE_ANON_KEY` to turn cloud sync on. Empty values keep the app local-only.

Tool apps live in `apps/<name>/`. Build one from the repo root with:

```sh
npx vite build --config apps/pixellite/vite.config.ts
```

## Deploy

The site runs on Cloudflare Pages. Each app is its own Pages project named
`fs-<name>`, served at `https://fs-<name>.pages.dev`. The team landing page is
the `teamfreeservices` project at `https://teamfreeservices.pages.dev`.

- Build command: `npm run build`
- Build output directory: `dist`

`scripts/postbuild.mjs` puts `_redirects` at the top level of `dist/` for the
single-page app fallback. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in the Pages
build environment to turn cloud sync on. The public hub is served at
`https://fs-onedeck.pages.dev`.

## Supabase setup

Run `supabase/schema.sql` in the Supabase SQL editor. The login uses Supabase
email/password auth with fake addresses (`u-<hex>@users.toolhub.app`), so
"Confirm email" must be off (`mailer_autoconfirm: true`).

## License

MIT. See [LICENSE](LICENSE).
