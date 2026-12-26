const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...CORS } })
const TEXT_TTL = 600, FILE_TTL = 86400, MAX_TEXT = 20000, MAX_FILE = 10 * 1024 * 1024, RATE_LIMIT = 30
function makeCode() { return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0') }
async function makeUniqueCode(kv) { for (let i = 0; i < 12; i++) { const c = makeCode(); if (!(await kv.get('code:' + c))) return c } return null }
async function overLimit(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const key = 'rl:' + ip
  const count = Number((await env.KV.get(key)) || '0')
  if (count >= RATE_LIMIT) return true
  await env.KV.put(key, String(count + 1), { expirationTtl: 60 })
  return false
}
function bytesToBase64(bytes) { let binary = ''; const chunk = 0x8000; for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk)); return btoa(binary) }
function base64ToBytes(b64) { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out }
function cleanFileName(raw) { return (String(raw || '').replace(/[\\/\r\n\t]/g, '_').trim() || 'file').slice(0, 180) }
async function readEntry(kv, code) {
  if (!/^[0-9]{6}$/.test(code)) return null
  const raw = await kv.get('code:' + code)
  if (!raw) return null
  try { const e = JSON.parse(raw); if (!e || typeof e.expiresAt !== 'number' || e.expiresAt < Date.now()) return null; return e } catch { return null }
}
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    const url = new URL(request.url)
    const path = url.pathname
    if (path === '/api/health') return json({ ok: true })
    if (path === '/api/send' && request.method === 'POST') {
      if (await overLimit(request, env)) return json({ error: 'Too many sends. Wait a minute and try again.' }, 429)
      const body = await request.json().catch(() => null)
      const text = body && typeof body.text === 'string' ? body.text : ''
      if (!text.trim()) return json({ error: 'Enter text, a link or a code snippet.' }, 400)
      if (text.length > MAX_TEXT) return json({ error: 'Text is too large. Max 20,000 characters.' }, 400)
      const code = await makeUniqueCode(env.KV)
      if (!code) return json({ error: 'Could not make a code. Try again.' }, 500)
      await env.KV.put('code:' + code, JSON.stringify({ type: 'text', text, expiresAt: Date.now() + TEXT_TTL * 1000 }), { expirationTtl: TEXT_TTL })
      return json({ code, expiresIn: TEXT_TTL })
    }
    if (path === '/api/file' && request.method === 'POST') {
      const length = Number(request.headers.get('content-length') || '0')
      if (Number.isFinite(length) && length > MAX_FILE + 65536) return json({ error: 'File is too large. Max 10 MB.' }, 413)
      if (await overLimit(request, env)) return json({ error: 'Too many sends. Wait a minute and try again.' }, 429)
      const form = await request.formData().catch(() => null)
      const file = form ? form.get('file') : null
      if (!file || typeof file === 'string') return json({ error: 'Choose a file first.' }, 400)
      if (file.size === 0) return json({ error: 'That file is empty.' }, 400)
      if (file.size > MAX_FILE) return json({ error: 'File is too large. Max 10 MB.' }, 413)
      const code = await makeUniqueCode(env.KV)
      if (!code) return json({ error: 'Could not make a code. Try again.' }, 500)
      const bytes = new Uint8Array(await file.arrayBuffer())
      const entry = { type: 'file', name: cleanFileName(file.name), mime: file.type || 'application/octet-stream', size: bytes.length, data: bytesToBase64(bytes), expiresAt: Date.now() + FILE_TTL * 1000 }
      await env.KV.put('code:' + code, JSON.stringify(entry), { expirationTtl: FILE_TTL })
      return json({ code, name: entry.name, size: entry.size, expiresIn: FILE_TTL })
    }
    if (path.startsWith('/api/get/') && request.method === 'GET') {
      const entry = await readEntry(env.KV, path.slice('/api/get/'.length))
      if (!entry) return json({ error: 'Code not found or expired.' }, 404)
      if (entry.type === 'text') return json({ type: 'text', text: entry.text })
      return json({ type: 'file', name: entry.name, mime: entry.mime, size: entry.size })
    }
    if (path.startsWith('/api/file/') && request.method === 'GET') {
      const entry = await readEntry(env.KV, path.slice('/api/file/'.length))
      if (!entry) return json({ error: 'Code not found or expired.' }, 404)
      if (entry.type !== 'file') return json({ error: 'This code is not a file.' }, 400)
      const bytes = base64ToBytes(entry.data)
      return new Response(bytes, { headers: { 'Content-Type': entry.mime, 'Content-Length': String(bytes.length), 'Content-Disposition': 'attachment; filename="download"; filename*=UTF-8\'\'' + encodeURIComponent(entry.name), 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } })
    }
    return json({ error: 'Not found.' }, 404)
  },
}
