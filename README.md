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
