#!/usr/bin/env node
'use strict'

// Approval-only launcher for the Ample deployment of ToolDock.
// Uses the Node standard library only. The Ample CLI is the only child
// process, started from an argv array with the shell disabled. Raw CLI
// output is never printed. --check never runs the CLI or uses the network.

const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const readline = require('node:readline')

const ROOT = __dirname
const MANIFEST_PATH = path.join(ROOT, 'ample.toml')
const EXPECTED_MARKER = 'ToolDock'
const GET_TIMEOUT_MS = 15000
const CLI_TIMEOUT_MS = 300000

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.wrangler',
  'freebuff-sites-build',
  'coverage',
  '.cache',
])
const SKIP_FILES = new Set(['.git'])
const PLACEHOLDER_ENV = new Set(['.env.example', '.env.sample', '.env.template'])
const ALLOWED_ROOT_KEYS = new Set(['version', 'project', 'services', 'databases'])
const ALLOWED_SERVICE_KEYS = new Set(['path', 'public', 'kind', 'start', 'port', 'env', 'deploy_from'])
const BARE_URL_PATTERN = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ample\.run$/

// ---------- file scan (names only; env, secret and database files are never read) ----------

function isEnvFile(name) {
  return name === '.env' || name.startsWith('.env.') || name === '.dev.vars' || name.startsWith('.dev.vars.')
}

function isSecretFile(name) {
  const lower = name.toLowerCase()
  if (/\.(pem|key|p12|pfx|jks|keystore|kdbx|crt|cer)$/.test(lower)) return true
  if (/^(id_rsa|id_dsa|id_ecdsa|id_ed25519)(\.pub)?$/.test(lower)) return true
  if (['.npmrc', '.netrc', '.pypirc', '.htpasswd', '.pgpass'].includes(lower)) return true
  if (/^(secrets?|credentials?)(\..*)?$/.test(lower)) return true
  if (/^(service-account|service_account).*\.json$/.test(lower)) return true
  return false
}

function isLocalDbFile(name) {
  const lower = name.toLowerCase()
  return /\.(db|sqlite|sqlite3|db-wal|db-shm|db-journal|dump|bak|mdb|ldb|rdb)$/.test(lower)
}

function scanProject() {
  const files = []
  const excluded = []
  const blockers = []

  function walk(dir, relDir) {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      blockers.push('cannot list directory: ' + (relDir || '.'))
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const rel = relDir ? relDir + '/' + entry.name : entry.name
      const full = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        blockers.push('symbolic link refused: ' + rel)
        continue
      }
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) {
          excluded.push(rel + '/')
          continue
        }
        walk(full, rel)
        continue
      }
      if (!entry.isFile()) {
        blockers.push('special file refused: ' + rel)
        continue
      }
      if (SKIP_FILES.has(entry.name)) {
        excluded.push(rel)
        continue
      }
      const lower = entry.name.toLowerCase()
      if (isEnvFile(lower)) {
        if (PLACEHOLDER_ENV.has(lower)) {
          files.push(rel)
        } else {
          blockers.push('env file refused (not read; move or remove it before publishing): ' + rel)
        }
        continue
      }
      if (isSecretFile(lower)) {
        blockers.push('secret file refused (not read): ' + rel)
        continue
      }
      if (isLocalDbFile(lower)) {
        blockers.push('local database file refused (not read): ' + rel)
        continue
      }
      files.push(rel)
    }
  }

  walk(ROOT, '')
  return { files, excluded, blockers }
}

// ---------- manifest parsing and validation ----------

function stripInlineComment(text) {
  let quote = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i++
        continue
      }
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '#') {
      return text.slice(0, i)
    }
  }
  return text
}

function parseToml(text) {
  const root = {}
  let current = root
  const errors = []
  const lines = text.split('\n')
  for (let n = 0; n < lines.length; n++) {
    const line = stripInlineComment(lines[n]).trim()
    if (!line) continue
    if (line.startsWith('[')) {
      const match = /^\[([A-Za-z0-9_.-]+)\]$/.exec(line)
      if (!match) {
        errors.push('invalid section at line ' + (n + 1))
        continue
      }
      let node = root
      for (const part of match[1].split('.')) {
        if (!node[part] || typeof node[part] !== 'object') node[part] = {}
        node = node[part]
      }
      current = node
      continue
    }
    const eq = line.indexOf('=')
    if (eq === -1) {
      errors.push('invalid line ' + (n + 1))
      continue
    }
    const key = line.slice(0, eq).trim()
    const valueText = line.slice(eq + 1).trim()
    if (!/^[A-Za-z0-9_-]+$/.test(key)) {
      errors.push('invalid key at line ' + (n + 1))
      continue
    }
    if (Object.prototype.hasOwnProperty.call(current, key)) {
      errors.push('duplicate key ' + key)
      continue
    }
    if (!valueText) {
      errors.push('missing value for ' + key)
      continue
    }
    let value
    if (valueText === 'true') value = true
    else if (valueText === 'false') value = false
    else if (/^-?\d+$/.test(valueText)) value = Number(valueText)
    else if (/^".*"$/.test(valueText)) {
      try {
        value = JSON.parse(valueText)
      } catch {
        errors.push('invalid string for ' + key)
        continue
      }
    } else if (/^'.*'$/.test(valueText)) {
      value = valueText.slice(1, -1)
    } else if (/^\{.*\}$/.test(valueText)) {
      value = { __inline: valueText }
    } else {
      errors.push('unsupported value for ' + key)
      continue
    }
    current[key] = value
  }
  return { root, errors }
}

function validateProjectSlug(slug) {
  if (typeof slug !== 'string') return 'project must be a string'
  if (!/^[a-z0-9-]+$/.test(slug)) return 'project must use only lowercase letters, digits and hyphens'
  if (slug.length < 1 || slug.length > 20) return 'project must be 1 to 20 characters'
  if (!/^[a-z0-9]/.test(slug) || !/[a-z0-9]$/.test(slug)) return 'project must start and end with a letter or digit'
  return null
}

function validateManifest(manifest) {
  const errors = []
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { errors: ['manifest is empty'] }
  }
  for (const key of Object.keys(manifest)) {
    if (!ALLOWED_ROOT_KEYS.has(key)) errors.push('unsupported root key: ' + key)
  }
  if (manifest.version !== 1) errors.push('version must be 1')
  const slugError = validateProjectSlug(manifest.project)
  if (slugError) errors.push(slugError)

  const services = manifest.services
  if (!services || typeof services !== 'object' || Array.isArray(services)) {
    errors.push('missing [services.web]')
    return { errors }
  }
  const serviceNames = Object.keys(services)
  if (serviceNames.length !== 1 || serviceNames[0] !== 'web') {
    errors.push('expected exactly one service named web')
  }
  const svc = services.web
  if (!svc || typeof svc !== 'object' || Array.isArray(svc)) {
    errors.push('missing [services.web]')
    return { errors }
  }
  for (const key of Object.keys(svc)) {
    if (!ALLOWED_SERVICE_KEYS.has(key)) errors.push('unsupported service key: ' + key)
  }
  if (typeof svc.path !== 'string' || !svc.path) {
    errors.push('service path must be a string')
  } else {
    if (path.isAbsolute(svc.path) || svc.path.startsWith('~')) {
      errors.push('service path must be relative')
    }
    const parts = svc.path.split(/[\\/]+/)
    if (parts.includes('..')) errors.push('service path must not contain ..')
  }
  if (svc.public !== true) errors.push('service must set public = true')
  if (svc.kind !== 'static') errors.push('service kind must be "static" for this Vite single-page app')

  if (svc.env !== undefined) {
    if (!svc.env || typeof svc.env !== 'object' || Array.isArray(svc.env)) {
      errors.push('service env must be a table')
    } else {
      for (const [envKey, envValue] of Object.entries(svc.env)) {
        const inline = envValue && typeof envValue === 'object' ? envValue.__inline || '' : ''
        if (!/^\{\s*(secret\s*=\s*true|database\s*=\s*"[^"]+")\s*\}$/.test(inline)) {
          errors.push('service env ' + envKey + ' must use secret = true or a database reference, never a literal value')
        }
      }
    }
  }
  if (manifest.databases !== undefined) {
    if (!manifest.databases || typeof manifest.databases !== 'object' || Array.isArray(manifest.databases)) {
      errors.push('databases must be tables')
    } else {
      for (const [dbName, dbValue] of Object.entries(manifest.databases)) {
        if (!dbValue || typeof dbValue !== 'object' || typeof dbValue.engine !== 'string') {
          errors.push('database ' + dbName + ' must declare engine')
        }
      }
    }
  }

  const pathErrorPresent = errors.some((e) => e.includes('service path'))
  if (typeof svc.path === 'string' && svc.path && !pathErrorPresent) {
    const serviceDir = path.resolve(ROOT, svc.path)
    if (serviceDir !== ROOT && !serviceDir.startsWith(ROOT + path.sep)) {
      errors.push('service path escapes the project root')
    } else {
      try {
        const stat = fs.lstatSync(serviceDir)
        if (stat.isSymbolicLink()) {
          errors.push('service path is a symbolic link')
        } else if (!stat.isDirectory()) {
          errors.push('service path is not a directory')
        } else {
          const pkgPath = path.join(serviceDir, 'package.json')
          const htmlPath = path.join(serviceDir, 'index.html')
          for (const [label, filePath] of [['package.json', pkgPath], ['index.html', htmlPath]]) {
            try {
              const fileStat = fs.lstatSync(filePath)
              if (fileStat.isSymbolicLink()) errors.push(label + ' must not be a symbolic link')
              else if (!fileStat.isFile()) errors.push(label + ' is missing')
            } catch {
              errors.push(label + ' is missing')
            }
          }
          if (fs.existsSync(pkgPath) && !fs.lstatSync(pkgPath).isSymbolicLink()) {
            try {
              const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
              if (!pkg.scripts || typeof pkg.scripts.build !== 'string' || !pkg.scripts.build) {
                errors.push('package.json has no build script')
              }
            } catch {
              errors.push('package.json is not valid JSON')
            }
          }
          if (fs.existsSync(htmlPath) && !fs.lstatSync(htmlPath).isSymbolicLink()) {
            try {
              const html = fs.readFileSync(htmlPath, 'utf8')
              if (!html.includes(EXPECTED_MARKER)) {
                errors.push('index.html does not contain the expected marker "' + EXPECTED_MARKER + '"')
              }
            } catch {
              errors.push('cannot read index.html')
            }
          }
        }
      } catch {
        errors.push('service path does not exist')
      }
    }
  }

  return { errors }
}

function loadProject() {
  const scan = scanProject()
  let text
  try {
    text = fs.readFileSync(MANIFEST_PATH, 'utf8')
  } catch {
    return { manifest: null, manifestErrors: ['ample.toml is missing or unreadable'], scan }
  }
  const parsed = parseToml(text)
  const validation = validateManifest(parsed.root)
  return {
    manifest: parsed.root,
    manifestErrors: parsed.errors.concat(validation.errors),
    scan,
  }
}

function printReport(project, log) {
  const { manifest, manifestErrors, scan } = project
  log('Ample preflight for ToolDock')
  if (manifestErrors.length > 0) {
    log('Manifest errors:')
    for (const e of manifestErrors) log('  - ' + e)
  } else {
    const svc = manifest.services.web
    log('Manifest: version 1, project "' + manifest.project + '" (' + manifest.project.length + ' characters)')
    log('Service: web, path "' + svc.path + '", public = true, kind = "' + svc.kind + '"')
  }
  log('Scope (source files; env, secret and database files are never read):')
  for (const file of scan.files) log('  ' + file)
  if (scan.excluded.length > 0) {
    log('Excluded from scope:')
    for (const item of scan.excluded) log('  ' + item)
  }
  log('Blockers:')
  if (manifestErrors.length > 0 || scan.blockers.length > 0) {
    for (const e of manifestErrors) log('  - manifest: ' + e)
    for (const b of scan.blockers) log('  - ' + b)
  } else {
    log('  none')
  }
  const slug = manifest && typeof manifest.project === 'string' ? manifest.project : '<project>'
  log('GET check: https://' + slug + '.ample.run/ -> 2xx HTML containing "' + EXPECTED_MARKER + '"')
}

// ---------- Ample CLI wrapper (argv array, no shell, output never printed) ----------

function realCli(args) {
  const result = spawnSync('ample', args, {
    cwd: ROOT,
    shell: false,
    encoding: 'utf8',
    timeout: CLI_TIMEOUT_MS,
    maxBuffer: 4 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return {
    code: typeof result.status === 'number' ? result.status : null,
    error: result.error ? result.error.code || 'spawn-error' : null,
    stdout: typeof result.stdout === 'string' ? result.stdout : '',
  }
}

function parseJsonOutput(output) {
  if (typeof output !== 'string') return null
  const text = output.trim()
  if (!text) return null
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function reportCliFailure(run, label, log) {
  if (run.error === 'ENOENT') {
    log(label + ': the Ample CLI (ample) is not installed. Install it from the Ample docs, then run ample auth login.')
  } else if (run.code === 2) {
    log(label + ': the Ample CLI needs input or sign-in. Stop here and run the CLI in your terminal.')
  } else if (run.code === null) {
    log(label + ': the Ample CLI did not finish (timeout or spawn error). Stop now.')
  } else {
    log(label + ': the Ample CLI command failed (exit ' + run.code + '). Stop now.')
  }
}

// ---------- result validation ----------

function hasApiError(value) {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some(hasApiError)
  for (const [key, item] of Object.entries(value)) {
    if (key === 'api_error' && item) return true
    if (hasApiError(item)) return true
  }
  return false
}

function previewProblem(preview) {
  if (!preview || typeof preview !== 'object' || Array.isArray(preview)) return 'preview is not a JSON object'
  if (hasApiError(preview)) return 'preview reported an API error'
  if (preview.status !== 'planned') return 'preview status is not "planned"'
  if (!Array.isArray(preview.resources) || preview.resources.length === 0) return 'preview has no resources'
  for (const resource of preview.resources) {
    if (!resource || typeof resource !== 'object' || Array.isArray(resource)) {
      return 'preview has an invalid resource entry'
    }
    if (typeof resource.result === 'string' && resource.result.toLowerCase() === 'conflict') {
      return 'preview resource has a conflict'
    }
    if (resource.result !== undefined && typeof resource.result !== 'string') {
      return 'preview resource has an invalid result'
    }
  }
  return null
}

function appliedProblem(applied) {
  if (!applied || typeof applied !== 'object' || Array.isArray(applied)) return 'apply result is not a JSON object'
  if (hasApiError(applied)) return 'apply result reported an API error'
  if (applied.status !== 'applied') return 'apply status is not "applied"'
  if (!Array.isArray(applied.resources) || applied.resources.length === 0) return 'apply result has no resources'
  for (const resource of applied.resources) {
    if (!resource || typeof resource !== 'object' || Array.isArray(resource)) {
      return 'apply result has an invalid resource entry'
    }
    const result = typeof resource.result === 'string' ? resource.result.toLowerCase() : ''
    if (['conflict', 'failed', 'error', 'blocked', 'rejected'].includes(result)) {
      return 'applied resource did not succeed'
    }
  }
  return null
}

function formatResource(resource) {
  return [
    'kind=' + String(resource.kind ?? '(none)'),
    'name=' + String(resource.name ?? '(none)'),
    'remote_name=' + String(resource.remote_name ?? '(none)'),
    'action=' + String(resource.action ?? '(none)'),
    'result=' + String(resource.result ?? '(none)'),
  ].join(' ')
}

function findBareUrl(value) {
  if (typeof value === 'string') return BARE_URL_PATTERN.test(value) ? value : null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findBareUrl(item)
      if (found) return found
    }
    return null
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) {
      const found = findBareUrl(item)
      if (found) return found
    }
  }
  return null
}

// ---------- safe HTTPS verification (one GET, no redirects) ----------

function parseVerifyUrl(input) {
  if (typeof input !== 'string' || !input) return null
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    if (code < 33 || code > 126) return null
  }
  if (input.includes('@') || input.includes('?') || input.includes('#') || input.includes('\\')) return null
  let parsed
  try {
    parsed = new URL(input)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null
  if (parsed.port) return null
  if (parsed.search || parsed.hash) return null
  const match = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.ample\.run$/.exec(parsed.hostname)
  if (!match) return null
  const origin = 'https://' + match[1] + '.ample.run'
  if (parsed.origin !== origin) return null
  if (parsed.pathname !== '/' && parsed.pathname !== '') return null
  if (input !== origin && input !== origin + '/') return null
  return origin
}

async function verifyDeployedUrl(rawUrl, fetchImpl) {
  const origin = parseVerifyUrl(rawUrl)
  if (!origin) {
    return { ok: false, reason: 'URL is not an exact https://<slug>.ample.run origin (no userinfo, query, port or path)' }
  }
  let response
  try {
    const options = {
      method: 'GET',
      redirect: 'manual',
      headers: { accept: 'text/html' },
    }
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      options.signal = AbortSignal.timeout(GET_TIMEOUT_MS)
    }
    response = await fetchImpl(origin, options)
  } catch {
    return { ok: false, reason: 'GET request failed or timed out' }
  }
  if (!response || typeof response.status !== 'number') return { ok: false, reason: 'GET returned no status' }
  if (response.type === 'opaqueredirect') return { ok: false, reason: 'GET attempted a redirect' }
  if (response.status < 200 || response.status >= 300) return { ok: false, reason: 'GET did not return a 2xx status' }
  let body
  try {
    body = await response.text()
  } catch {
    return { ok: false, reason: 'could not read the GET response' }
  }
  if (typeof body !== 'string') return { ok: false, reason: 'GET response body is not text' }
  if (!body.includes(EXPECTED_MARKER)) {
    return { ok: false, reason: 'GET response does not contain the expected project marker "' + EXPECTED_MARKER + '"' }
  }
  return { ok: true, url: origin }
}

// ---------- approval-only publication flow ----------

async function approvalFlow(options) {
  const { manifest, scan, manifestErrors, cli, fetchImpl, ask, isTTY, log } = options
  const state = { upCalls: 0, verifiedUrl: null }

  if (!isTTY) {
    log('Refused: --publish needs an interactive terminal (TTY). Nothing was uploaded.')
    return { ok: false, code: 1, ...state }
  }
  if (manifestErrors.length > 0) {
    log('Refused: the Ample manifest has errors:')
    for (const error of manifestErrors) log('  - ' + error)
    return { ok: false, code: 1, ...state }
  }
  if (scan.blockers.length > 0) {
    log('Refused: blockers must be fixed before publishing:')
    for (const blocker of scan.blockers) log('  - ' + blocker)
    return { ok: false, code: 1, ...state }
  }

  const planRun = cli(['plan', '--offline'])
  if (planRun.error || planRun.code !== 0) {
    reportCliFailure(planRun, 'ample plan --offline', log)
    return { ok: false, code: 1, ...state }
  }
  const plan = parseJsonOutput(planRun.stdout)
  if (!plan || hasApiError(plan) || plan.status !== 'ready') {
    log('Refused: ample plan --offline did not return status "ready". Stop now.')
    return { ok: false, code: 1, ...state }
  }

  const whoamiRun = cli(['auth', 'whoami'])
  if (whoamiRun.error || whoamiRun.code !== 0) {
    if (whoamiRun.error === 'ENOENT' || whoamiRun.code === 2) {
      reportCliFailure(whoamiRun, 'ample auth whoami', log)
    } else {
      log('Refused: ample auth whoami failed (not signed in?). Run ample auth login first. Stop now.')
    }
    return { ok: false, code: 1, ...state }
  }

  const previewRun = cli(['up', '--dry-run'])
  if (previewRun.error || previewRun.code !== 0) {
    reportCliFailure(previewRun, 'ample up --dry-run', log)
    return { ok: false, code: 1, ...state }
  }
  const preview = parseJsonOutput(previewRun.stdout)
  const previewIssue = previewProblem(preview)
  if (previewIssue) {
    log('Refused: resource preview rejected: ' + previewIssue + '. Stop now.')
    return { ok: false, code: 1, ...state }
  }

  log('')
  log('Source files in upload scope (service web, path "' + manifest.services.web.path + '"):')
  for (const file of scan.files) log('  ' + file)
  if (scan.excluded.length > 0) {
    log('Excluded from scope:')
    for (const item of scan.excluded) log('  ' + item)
  }
  log('')
  log('Resource preview:')
  for (const resource of preview.resources) log('  ' + formatResource(resource))
  log('')
  log('Project name: ' + manifest.project)
  log('Expected public URL: https://' + manifest.project + '.ample.run')
  log('GET check after launch: 2xx HTML containing "' + EXPECTED_MARKER + '".')
  log('Review the files above. Confirm that the project name is unused, the resources are free,')
  log('and the upload will be public. Nothing has been uploaded yet.')
  const answer = await ask('Type PUBLISH to upload once, or anything else to stop: ')
  if (typeof answer !== 'string' || answer.trim() !== 'PUBLISH') {
    log('Cancelled: explicit consent was not given. Nothing was uploaded.')
    return { ok: false, code: 1, ...state }
  }

  state.upCalls += 1
  const upRun = cli(['up'])
  if (upRun.error || upRun.code !== 0) {
    reportCliFailure(upRun, 'ample up', log)
    log('Do not retry publication automatically.')
    return { ok: false, code: 1, ...state }
  }
  const applied = parseJsonOutput(upRun.stdout)
  const appliedIssue = appliedProblem(applied)
  if (appliedIssue) {
    log('Publication failed: ' + appliedIssue + '. Do not retry publication automatically.')
    return { ok: false, code: 1, ...state }
  }
  const url = findBareUrl(applied)
  if (!url) {
    log('Deployment applied, but no bare https://<slug>.ample.run URL was returned.')
    log('Verify manually with: node ample-launch.cjs --verify https://<slug>.ample.run')
    return { ok: false, code: 1, ...state }
  }

  const verified = await verifyDeployedUrl(url, fetchImpl)
  if (!verified.ok) {
    log('Deployment applied, but URL verification failed: ' + verified.reason)
    log('Check manually with: node ample-launch.cjs --verify ' + url)
    return { ok: false, code: 1, ...state }
  }
  state.verifiedUrl = verified.url
  log('Verified URL: ' + verified.url)
  return { ok: true, code: 0, ...state }
}

// ---------- offline fixture checks ----------

async function runOfflineChecks() {
  const results = []
  const fixtureManifest = {
    version: 1,
    project: 'demo-web',
    services: { web: { path: '.', public: true, kind: 'static' } },
  }
  const fixtureScan = { files: ['index.html', 'package.json'], excluded: [], blockers: [] }
  const fixturePreview = {
    status: 'planned',
    resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'planned' }],
  }
  const fixtureUrl = 'https://demo-web.ample.run'

  function fakeCli(handlers) {
    const calls = []
    const cli = (args) => {
      calls.push(args.slice())
      const key = args.join(' ')
      if (!Object.prototype.hasOwnProperty.call(handlers, key)) {
        return { code: 1, error: null, stdout: '' }
      }
      const value = handlers[key]
      if (typeof value === 'function') return value(args)
      return { code: 0, error: null, stdout: JSON.stringify(value) }
    }
    return { cli, calls }
  }

  function noFetch(counter) {
    return async () => {
      counter.calls += 1
      throw new Error('network must not be used in this fixture')
    }
  }

  async function runFixture(handlers, extra) {
    const fake = fakeCli(handlers)
    const logs = []
    let asked = 0
    const res = await approvalFlow({
      manifest: fixtureManifest,
      scan: fixtureScan,
      manifestErrors: [],
      cli: fake.cli,
      fetchImpl: (extra && extra.fetchImpl) || noFetch({ calls: 0 }),
      ask: async () => {
        asked += 1
        return extra && extra.answer !== undefined ? extra.answer : 'PUBLISH'
      },
      isTTY: true,
      log: (line) => logs.push(String(line)),
    })
    return { res, calls: fake.calls, asked, logs }
  }

  // 1. No consent blocks publication before ample up.
  {
    let fetchCalls = 0
    const out = await runFixture(
      { 'plan --offline': { status: 'ready' }, 'auth whoami': { ok: true }, 'up --dry-run': fixturePreview },
      {
        answer: 'no',
        fetchImpl: async () => {
          fetchCalls += 1
          throw new Error('no network')
        },
      },
    )
    const passed = !out.res.ok && out.asked === 1 && out.calls.every((c) => c.join(' ') !== 'up') && fetchCalls === 0
    results.push({ name: 'no consent is refused before upload', passed })
  }

  // 2. Conflict preview is rejected.
  {
    let fetchCalls = 0
    const conflictPreview = {
      status: 'planned',
      resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'conflict' }],
    }
    const out = await runFixture(
      { 'plan --offline': { status: 'ready' }, 'auth whoami': { ok: true }, 'up --dry-run': conflictPreview },
      {
        answer: 'PUBLISH',
        fetchImpl: async () => {
          fetchCalls += 1
          throw new Error('no network')
        },
      },
    )
    const passed = !out.res.ok && out.asked === 0 && out.calls.every((c) => c.join(' ') !== 'up') && fetchCalls === 0
    results.push({ name: 'conflict preview is rejected', passed })
  }

  // 2b. Preview api_error is rejected even with exit 0.
  {
    const apiErrorPreview = {
      status: 'planned',
      api_error: true,
      resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'planned' }],
    }
    const out = await runFixture({
      'plan --offline': { status: 'ready' },
      'auth whoami': { ok: true },
      'up --dry-run': apiErrorPreview,
    })
    const passed = !out.res.ok && out.asked === 0 && out.calls.every((c) => c.join(' ') !== 'up')
    results.push({ name: 'preview api_error is rejected', passed })
  }

  // 3. Failed apply is rejected.
  {
    let fetchCalls = 0
    const failedApply = {
      status: 'failed',
      resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'failed' }],
    }
    const out = await runFixture(
      {
        'plan --offline': { status: 'ready' },
        'auth whoami': { ok: true },
        'up --dry-run': fixturePreview,
        up: failedApply,
      },
      {
        answer: 'PUBLISH',
        fetchImpl: async () => {
          fetchCalls += 1
          throw new Error('no network')
        },
      },
    )
    const upCount = out.calls.filter((c) => c.length === 1 && c[0] === 'up').length
    const passed = !out.res.ok && out.asked === 1 && upCount === 1 && fetchCalls === 0
    results.push({ name: 'failed apply is rejected', passed })
  }

  // 4. Bad hosts and non-exact origins are refused without a GET.
  {
    const fetchCalls = { calls: 0 }
    const badUrls = [
      'https://evil.example',
      'http://demo-web.ample.run',
      'https://demo-web.ample.run.evil.example',
      'https://a.b.ample.run',
      'https://user@demo-web.ample.run',
      'https://demo-web.ample.run:8443',
      'https://demo-web.ample.run?x=1',
      'https://demo-web.ample.run/path',
      'https://demo-web.ample.run/',
    ]
    let allRefused = true
    for (const bad of badUrls) {
      if (bad === 'https://demo-web.ample.run/') continue
      const res = await verifyDeployedUrl(bad, noFetch(fetchCalls))
      if (res.ok) allRefused = false
    }
    const parsedOk = parseVerifyUrl(fixtureUrl) === fixtureUrl && parseVerifyUrl(fixtureUrl + '/') === fixtureUrl
    const out = await runFixture({
      'plan --offline': { status: 'ready' },
      'auth whoami': { ok: true },
      'up --dry-run': fixturePreview,
      up: {
        status: 'applied',
        resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'applied', url: 'http://demo-web.ample.run' }],
      },
    })
    const passed = allRefused && parsedOk && fetchCalls.calls === 0 && !out.res.ok
    results.push({ name: 'bad host is blocked without a GET', passed })
  }

  // 5. Wrong responses are rejected (non-2xx and missing marker).
  {
    const fetchOptions = []
    const wrongStatus = async (url, options) => {
      fetchOptions.push(options)
      return { status: 503, type: 'basic', text: async () => '<html>down</html>' }
    }
    const outOne = await runFixture(
      {
        'plan --offline': { status: 'ready' },
        'auth whoami': { ok: true },
        'up --dry-run': fixturePreview,
        up: {
          status: 'applied',
          resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'applied', url: fixtureUrl }],
        },
      },
      { answer: 'PUBLISH', fetchImpl: wrongStatus },
    )
    const markerCalls = []
    const wrongMarker = async (url, options) => {
      markerCalls.push(options)
      return { status: 200, type: 'basic', text: async () => '<html><title>Some other site</title></html>' }
    }
    const outTwo = await runFixture(
      {
        'plan --offline': { status: 'ready' },
        'auth whoami': { ok: true },
        'up --dry-run': fixturePreview,
        up: {
          status: 'applied',
          resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'applied', url: fixtureUrl }],
        },
      },
      { answer: 'PUBLISH', fetchImpl: wrongMarker },
    )
    const safeGet = fetchOptions.length === 1 && fetchOptions[0].method === 'GET' && fetchOptions[0].redirect === 'manual'
    const passed = !outOne.res.ok && !outTwo.res.ok && safeGet && markerCalls.length === 1 && markerCalls[0].redirect === 'manual'
    results.push({ name: 'wrong response is rejected', passed })
  }

  // 6. Successful fixture is accepted.
  {
    const fetchCalls = []
    const goodFetch = async (url, options) => {
      fetchCalls.push({ url, options })
      return {
        status: 200,
        type: 'basic',
        text: async () => '<!doctype html><html><head><title>ToolDock</title></head><body><div id="root"></div></body></html>',
      }
    }
    const out = await runFixture(
      {
        'plan --offline': { status: 'ready' },
        'auth whoami': { ok: true },
        'up --dry-run': fixturePreview,
        up: {
          status: 'applied',
          resources: [{ kind: 'service', name: 'web', remote_name: 'demo-web', action: 'deploy', result: 'applied', url: fixtureUrl }],
        },
      },
      { answer: 'PUBLISH', fetchImpl: goodFetch },
    )
    const upCount = out.calls.filter((c) => c.length === 1 && c[0] === 'up').length
    const safeGet = fetchCalls.length === 1 && fetchCalls[0].url === fixtureUrl &&
      fetchCalls[0].options.method === 'GET' && fetchCalls[0].options.redirect === 'manual'
    const printedVerified = out.logs.some((line) => line === 'Verified URL: ' + fixtureUrl)
    const passed = out.res.ok && out.res.code === 0 && out.res.verifiedUrl === fixtureUrl && upCount === 1 && safeGet && printedVerified
    results.push({ name: 'successful fixture is accepted', passed })
  }

  // 7. Manifest validation catches bad slugs and missing consent path stops on non-TTY.
  {
    const badSlug = validateProjectSlug('This-Is-Too-Long-And-Bad')
    const goodSlug = validateProjectSlug('demo-web')
    const outNonTty = await approvalFlow({
      manifest: fixtureManifest,
      scan: fixtureScan,
      manifestErrors: [],
      cli: () => {
        throw new Error('CLI must not run without a TTY')
      },
      fetchImpl: noFetch({ calls: 0 }),
      ask: async () => 'PUBLISH',
      isTTY: false,
      log: () => {},
    })
    const passed = Boolean(badSlug) && goodSlug === null && !outNonTty.ok && outNonTty.upCalls === 0
    results.push({ name: 'manifest slug check and non-TTY refusal', passed })
  }

  return results
}

// ---------- entry point ----------

function usage() {
  console.log('Usage:')
  console.log('  node ample-launch.cjs             validate manifest, show scope, blockers and GET check')
  console.log('  node ample-launch.cjs --check     validate manifest and run offline fixture checks (no CLI, no network)')
  console.log('  node ample-launch.cjs --publish   interactive approval-only publication (TTY required)')
  console.log('  node ample-launch.cjs --verify URL  verify one https://<slug>.ample.run URL with one safe GET')
}

async function main() {
  const args = process.argv.slice(2)
  const log = (line) => console.log(line)

  if (args.length === 0) {
    const project = loadProject()
    printReport(project, log)
    const blocked = project.manifestErrors.length > 0 || project.scan.blockers.length > 0
    log('Publish allowed: ' + (blocked ? 'no (fix the errors or blockers above)' : 'yes (use --publish in an interactive terminal)'))
    process.exitCode = project.manifestErrors.length > 0 ? 1 : 0
    return
  }

  if (args.length === 1 && args[0] === '--check') {
    const project = loadProject()
    printReport(project, log)
    console.log('')
    console.log('Offline checks (fakes only; no Ample CLI, no network):')
    const results = await runOfflineChecks()
    let failed = 0
    for (const result of results) {
      console.log((result.passed ? 'PASS ' : 'FAIL ') + result.name)
      if (!result.passed) failed += 1
    }
    const manifestOk = project.manifestErrors.length === 0
    const ok = manifestOk && failed === 0
    console.log('')
    console.log('Result: ' + (ok ? 'all offline checks passed' : 'offline checks failed'))
    process.exitCode = ok ? 0 : 1
    return
  }

  if (args.length === 1 && args[0] === '--publish') {
    if (!(process.stdin.isTTY && process.stdout.isTTY)) {
      console.error('Refused: --publish needs an interactive terminal (TTY). Nothing was uploaded.')
      process.exitCode = 1
      return
    }
    const project = loadProject()
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const ask = (question) => new Promise((resolve) => rl.question(question, resolve))
    let result
    try {
      result = await approvalFlow({
        manifest: project.manifest,
        scan: project.scan,
        manifestErrors: project.manifestErrors,
        cli: realCli,
        fetchImpl: globalThis.fetch,
        ask,
        isTTY: true,
        log,
      })
    } finally {
      rl.close()
    }
    process.exitCode = result.code
    return
  }

  if (args.length === 2 && args[0] === '--verify') {
    if (typeof globalThis.fetch !== 'function') {
      console.error('Verification failed: fetch is not available in this Node version.')
      process.exitCode = 1
      return
    }
    const result = await verifyDeployedUrl(args[1], globalThis.fetch)
    if (!result.ok) {
      console.error('Verification failed: ' + result.reason)
      process.exitCode = 1
      return
    }
    console.log('Verified URL: ' + result.url)
    process.exitCode = 0
    return
  }

  usage()
  process.exitCode = 1
}

main().catch((error) => {
  console.error('Launcher stopped on an unexpected error.')
  process.exitCode = 1
})
