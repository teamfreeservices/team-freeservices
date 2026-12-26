// Cleans the build output, then copies the static site (dist/client) to the
// top level of dist/, so static hosts that serve dist/ directly, like Bolt
// Hosting, find index.html at "/". The Cloudflare Worker files stay in
// dist/tooldock/ for `wrangler deploy -c dist/tooldock/wrangler.json`.
import { cpSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist', import.meta.url))

function clean(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (name.startsWith('.') || name.endsWith('.map')) {
      rmSync(path, { recursive: true, force: true })
      continue
    }
    if (statSync(path).isDirectory()) clean(path)
  }
}

clean(dist)

const client = join(dist, 'client')
if (existsSync(client)) {
  // _redirects is for Cloudflare Pages and Netlify-style hosts. Cloudflare
  // Workers rejects it inside the asset directory (dist/client), so move it to
  // the top level of dist/ where Pages reads it.
  const redirects = join(client, '_redirects')
  if (existsSync(redirects)) {
    cpSync(redirects, join(dist, '_redirects'))
    rmSync(redirects, { force: true })
  }
  for (const name of readdirSync(client)) {
    cpSync(join(client, name), join(dist, name), { recursive: true })
  }
}
