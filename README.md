# ToolDock

A personal tool hub: custom tabs and tools in the browser, saved locally, with
optional username + password cloud sync through Supabase.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173 (Vite + the Worker in workerd)
npm run build      # dist/client (assets) + dist/tooldock/index.js (Worker)
npm run typecheck
npm test
```

Copy `.env.example` to `.env.local` and fill `SUPABASE_URL` and
`SUPABASE_ANON_KEY` to turn cloud sync on. Empty values keep the app local-only.

## Where things are

- `src/sections/Hub.tsx`: main hub screen (search, tabs, preview, shortcuts, context menus).
- `src/components/HubModals.tsx`: modal dialogs (tool, tab, confirm, shortcuts, sync conflict).
- `src/components/ToolMarquee.tsx`: scrolling tool rows on the MAIN tab.
- `src/lib/hubStore.tsx`: state, local storage, auth and sync logic.
- `src/lib/hubData.ts`: types, preset tools, URL and query helpers.
- `src/lib/supabase.ts`: Supabase client and username-to-email mapping.
- `src/worker/index.ts`: Cloudflare Worker in front of the static assets.
- `supabase/schema.sql`: table and row-level security SQL for Supabase.
- `wrangler.jsonc`: Cloudflare Worker and static asset config.

## Deploy to Cloudflare Pages

A Git-connected Cloudflare Pages project builds the static site with these
settings:

- Build command: `npm run build`
- Build output directory: `dist`

`scripts/postbuild.mjs` puts `_redirects` at the top level of `dist/` for the
single-page app fallback. The Worker API routes in `src/worker` are not part of
the Pages deployment; the frontend does not call them. Set `SUPABASE_URL` and
`SUPABASE_ANON_KEY` in the Pages build environment to turn cloud sync on.

## Deploy to Cloudflare Workers

The app deploys as one Cloudflare Worker with static assets.

```sh
npm install && npm run build
npx wrangler deploy -c dist/tooldock/wrangler.json
```

Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in the build environment. They are
baked into the browser bundle at build time. The app is served at
`https://tooldock.570270.workers.dev`. The public site is served at
`https://fs-onedeck.pages.dev`, and the tools in `apps/` are served at
`https://fs-<name>.pages.dev`.

## Supabase setup

Run `supabase/schema.sql` in the Supabase SQL editor. The login uses Supabase
email/password auth with fake addresses (`u-<hex>@users.toolhub.app`), so
"Confirm email" must be off (`mailer_autoconfirm: true`).
