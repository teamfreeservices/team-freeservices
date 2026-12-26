// Hub data model, default presets and local storage helpers.
// All custom changes live in one HubData object. It is stored in localStorage
// right away and synced to Supabase (user_settings table) when signed in.

export type IconMode = 'favicon' | 'custom' | 'default'

export type Tool = {
  id: string
  name: string
  href: string
  description: string
  category: string
  // favicon: load the site favicon. custom: 64x64 image data URL. default: category icon.
  iconMode: IconMode
  // Favicon URL taken from the site domain (Google favicon service).
  favicon?: string
  // Uploaded image as a small base64 data URL (64x64).
  customIcon?: string
  favorite?: boolean
}

export type HubData = {
  version: 1
  // Editable tabs. MAIN and ALL are fixed and are not in this list.
  categories: string[]
  tools: Tool[]
  // Tab visit counts: category name -> count.
  visits: Record<string, number>
  // Tabs pinned to the front of the tab bar, in display order.
  pinnedTabs: string[]
  // Shift + letter site shortcuts: lowercase letter -> URL.
  siteShortcuts: Record<string, string>
  // Service preset ids that were already added once. Lets new services be added later.
  seededServices: string[]
  // True after any user edit. Used to detect local data on first sign-in.
  customized: boolean
}

export const SYSTEM_TABS = ['MAIN', 'ALL'] as const
export const FIXED_TAB = 'OTHER'
export const SERVICES_TAB = 'OUR SERVICES'
export const PROTECTED_TABS: readonly string[] = ['MAIN', 'ALL', 'OUR SERVICES', 'OTHER']
export const DEFAULT_CATEGORIES: string[] = [SERVICES_TAB, 'DEV', 'AI', 'MATH', 'WORK', 'OTHER']

type PresetTool = Omit<Tool, 'iconMode' | 'favicon'>

const PRESET_TOOLS: PresetTool[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    description: 'Email inbox and compose.',
    href: 'https://mail.google.com',
    category: 'WORK',
    favorite: true,
  },
  {
    id: 'notion',
    name: 'Notion',
    description: 'Docs, notes and team wiki.',
    href: 'https://www.notion.so',
    category: 'WORK',
    favorite: true,
  },
  {
    id: 'googledrive',
    name: 'Google Drive',
    description: 'Files, folders and shared docs.',
    href: 'https://drive.google.com',
    category: 'WORK',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    description: 'Ask questions and draft text.',
    href: 'https://chatgpt.com',
    category: 'AI',
    favorite: true,
  },
  {
    id: 'claude',
    name: 'Claude',
    description: 'AI assistant for writing and code.',
    href: 'https://claude.ai',
    category: 'AI',
    favorite: true,
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    description: 'AI answers with sources.',
    href: 'https://www.perplexity.ai',
    category: 'AI',
  },
  {
    id: 'github',
    name: 'GitHub',
    description: 'Repositories, pull requests and issues.',
    href: 'https://github.com',
    category: 'DEV',
    favorite: true,
  },
  {
    id: 'vercel',
    name: 'Vercel',
    description: 'Deployments, previews and project logs.',
    href: 'https://vercel.com',
    category: 'DEV',
  },
  {
    id: 'desmos',
    name: 'Desmos',
    description: 'Graph functions and plot data.',
    href: 'https://www.desmos.com/calculator',
    category: 'MATH',
    favorite: true,
  },
  {
    id: 'wolframalpha',
    name: 'WolframAlpha',
    description: 'Compute math and science answers.',
    href: 'https://www.wolframalpha.com',
    category: 'MATH',
    favorite: true,
  },
  {
    id: 'figma',
    name: 'Figma',
    description: 'Design files and prototypes.',
    href: 'https://www.figma.com',
    category: 'OTHER',
  },
]

// Old PixelLite description, kept so saved data gets the new text.
const OLD_PIXELLITE_DESCRIPTION = 'Convert, resize and compress images locally.'

// Team FREESERVICES sites. They live in the pinned OUR SERVICES tab.
const SERVICE_TOOLS: PresetTool[] = [
  {
    id: 'svc-onedeck',
    name: 'OneDeck',
    description: 'Your hub of tools and links.',
    href: 'https://onedeck.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-snapnote',
    name: 'SnapNote',
    description: 'Markdown notes that save at once.',
    href: 'https://snapnote.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-jsonlens',
    name: 'JsonLens',
    description: 'JSON, Base64, JWT and regex tools.',
    href: 'https://jsonlens.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-timegrid',
    name: 'TimeGrid',
    description: 'Pomodoro timer and today to-do list.',
    href: 'https://timegrid.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-dropsend',
    name: 'DropSend',
    description: 'Send text and files with a 6-digit code.',
    href: 'https://dropsend.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-pixellite',
    name: 'PixelLite',
    description: 'Convert, resize and compress images, or make a PDF.',
    href: 'https://pixellite.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-frameshoot',
    name: 'FrameShot',
    description: 'Turn screenshots and code into framed images.',
    href: 'https://frameshoot.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-quickqr',
    name: 'QuickQR',
    description: 'QR codes, passwords and UUIDs. No sign-up.',
    href: 'https://quickqr.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-cliprec',
    name: 'ClipRec',
    description: 'Record a tab or window in the browser.',
    href: 'https://cliprec.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-pdfkit',
    name: 'PDFKit',
    description: 'Merge, split and convert PDF files locally.',
    href: 'https://pdfkit.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-safeshot',
    name: 'SafeShot',
    description: 'Blur or mosaic private parts of a screenshot.',
    href: 'https://safeshot.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-diffnote',
    name: 'DiffNote',
    description: 'Compare two texts and clean up text.',
    href: 'https://diffnote.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-trimlite',
    name: 'TrimLite',
    description: 'Trim videos, mute them and make GIFs.',
    href: 'https://trimlite.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-audioextract',
    name: 'AudioExtract',
    description: 'Take the audio out of a video as MP3 or WAV.',
    href: 'https://audioextract.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-colorpick',
    name: 'ColorPick',
    description: 'Pick colors from images and copy HEX, RGB and Tailwind.',
    href: 'https://colorpick.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-unitflow',
    name: 'UnitFlow',
    description: 'Convert units, number bases and Unix time as you type.',
    href: 'https://unitflow.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-ocrsnap',
    name: 'OCRSnap',
    description: 'Copy the text out of images. Korean and English.',
    href: 'https://ocrsnap.570270.workers.dev',
    category: SERVICES_TAB,
  },
  {
    id: 'svc-bgclear',
    name: 'BgClear',
    description: 'Remove image backgrounds into a clear PNG.',
    href: 'https://bgclear.570270.workers.dev',
    category: SERVICES_TAB,
  },
]

// All preset tools use their site favicon first.
export const DEFAULT_TOOLS: Tool[] = [...PRESET_TOOLS, ...SERVICE_TOOLS].map((tool) => ({
  ...tool,
  iconMode: 'favicon',
  favicon: faviconFor(tool.href),
}))

export const STORAGE_KEY = 'hub:data:v1'
const LEGACY_VISITS_KEY = 'hub:tab-visits'

export function makeId(prefix = 'tool'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function cloneDefaultData(): HubData {
  return {
    version: 1,
    categories: [...DEFAULT_CATEGORIES],
    tools: DEFAULT_TOOLS.map((tool) => ({ ...tool })),
    visits: {},
    pinnedTabs: [SERVICES_TAB],
    siteShortcuts: {},
    seededServices: SERVICE_TOOLS.map((tool) => tool.id),
    customized: false,
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeVisits(input: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!isObject(input)) return out
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) out[key] = Math.floor(value)
  }
  return out
}

// Pinned tabs: only names that still exist, without duplicates.
function normalizePinnedTabs(input: unknown, categories: string[]): string[] {
  const allowed = new Set<string>(['MAIN', 'ALL', ...categories])
  const out: string[] = []
  if (!Array.isArray(input)) return out
  for (const item of input) {
    if (typeof item !== 'string' || !allowed.has(item) || out.includes(item)) continue
    out.push(item)
  }
  return out
}

// Shift + letter shortcuts. Key is one lowercase a-z letter, value is a URL.
export function normalizeSiteShortcuts(input: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!isObject(input)) return out
  for (const [rawKey, rawHref] of Object.entries(input)) {
    const key = rawKey.toLowerCase()
    if (!/^[a-z]$/.test(key)) continue
    if (typeof rawHref !== 'string') continue
    const href = normalizeUrl(rawHref)
    if (href) out[key] = href
  }
  return out
}

function normalizeCategories(input: unknown): string[] {
  const out: string[] = []
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item !== 'string') continue
      const name = item.trim()
      const upper = name.toUpperCase()
      if (!name || (/\s/.test(name) && upper !== SERVICES_TAB)) continue
      if (upper === 'MAIN' || upper === 'ALL') continue
      if (out.some((category) => category.toUpperCase() === upper)) continue
      out.push(name)
    }
  }
  if (!out.some((category) => category.toUpperCase() === FIXED_TAB)) out.push(FIXED_TAB)
  return out
}

function normalizeTools(input: unknown, categories: string[]): Tool[] {
  if (!Array.isArray(input)) return []
  const out: Tool[] = []
  for (const item of input) {
    if (!isObject(item)) continue
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const href = typeof item.href === 'string' ? item.href.trim() : ''
    if (!name || !href) continue
    const rawCategory = typeof item.category === 'string' ? item.category : ''
    const category = categories.find((c) => c.toUpperCase() === rawCategory.toUpperCase()) ?? FIXED_TAB

    const customIcon =
      typeof item.customIcon === 'string' && item.customIcon.startsWith('data:image/') ? item.customIcon : undefined
    let iconMode: IconMode =
      item.iconMode === 'custom' || item.iconMode === 'default' || item.iconMode === 'favicon' ? item.iconMode : 'favicon'
    if (iconMode === 'custom' && !customIcon) iconMode = 'default'

    // Our own sites serve /favicon.ico directly. Use it in place of old Google URLs.
    const ownFavicon = isOwnSite(href) ? faviconFor(href) : undefined
    const favicon =
      ownFavicon ?? (typeof item.favicon === 'string' && item.favicon ? item.favicon : faviconFor(href))

    const tool: Tool = {
      id: typeof item.id === 'string' && item.id ? item.id : makeId(),
      name,
      href,
      description: typeof item.description === 'string' ? item.description : '',
      category,
      iconMode,
    }
    if (favicon) tool.favicon = favicon
    if (customIcon) tool.customIcon = customIcon
    if (item.favorite === true) tool.favorite = true
    out.push(tool)
  }
  return out
}

function normalizeSeededServices(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  return input.filter((item): item is string => typeof item === 'string')
}

// Make any stored or cloud value safe to use in the UI.
export function normalizeData(input: unknown): HubData {
  if (!isObject(input)) return cloneDefaultData()
  const categories = normalizeCategories(input.categories)
  // Seed OUR SERVICES for data saved before it existed.
  const hasServices = categories.includes(SERVICES_TAB)
  if (!hasServices) categories.unshift(SERVICES_TAB)
  const tools = normalizeTools(input.tools, categories)
  // Add each service preset once. A service the user deletes stays deleted.
  const seededServices = normalizeSeededServices(input.seededServices)
  for (const preset of SERVICE_TOOLS) {
    const existing = tools.find((tool) => tool.id === preset.id || tool.href === preset.href)
    if (seededServices.includes(preset.id)) {
      // Keep service entries in OUR SERVICES, on the direct favicon and with the current description.
      if (existing && existing.href === preset.href) {
        existing.favicon = faviconFor(preset.href)
        existing.category = preset.category
        if (existing.description === OLD_PIXELLITE_DESCRIPTION) existing.description = preset.description
      }
      continue
    }
    seededServices.push(preset.id)
    if (existing) continue
    tools.push({ ...preset, iconMode: 'favicon', favicon: faviconFor(preset.href) })
  }
  let pinnedTabs = normalizePinnedTabs(input.pinnedTabs, categories)
  if (!hasServices && !pinnedTabs.includes(SERVICES_TAB)) pinnedTabs = [SERVICES_TAB, ...pinnedTabs]
  return {
    version: 1,
    categories,
    tools,
    visits: normalizeVisits(input.visits),
    pinnedTabs,
    siteShortcuts: normalizeSiteShortcuts(input.siteShortcuts),
    seededServices,
    customized: input.customized === true,
  }
}

// Payload compared for sync equality and saved to the database.
export function serializeData(data: HubData): string {
  return JSON.stringify({
    categories: data.categories,
    tools: data.tools,
    visits: data.visits,
    pinnedTabs: data.pinnedTabs,
    siteShortcuts: data.siteShortcuts,
    seededServices: data.seededServices,
  })
}

export function saveData(data: HubData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Storage can be blocked; keep working in memory.
  }
}

export function loadData(): HubData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return normalizeData(JSON.parse(raw))
    const legacyVisits = localStorage.getItem(LEGACY_VISITS_KEY)
    if (legacyVisits) {
      const data = cloneDefaultData()
      data.visits = normalizeVisits(JSON.parse(legacyVisits))
      saveData(data)
      return data
    }
  } catch {
    // Bad data falls back to the defaults.
  }
  return cloneDefaultData()
}

export type ParsedQuery = { category: string; term: string; viaPrefix: boolean }

// "\m calc" -> MATH tab, search "calc".
// "\" or "₩" starts a tab prefix. The text before the first space is the prefix.
// prefixTabs must not contain MAIN.
export function parseToolQuery(
  raw: string,
  prefixTabs: string[],
  visits: Record<string, number>,
): ParsedQuery {
  if (!raw.startsWith('\\') && !raw.startsWith('₩')) {
    return { category: 'ALL', term: raw.trim(), viaPrefix: false }
  }
  const body = raw.slice(1)
  const split = /^(\S*)\s*([\s\S]*)$/.exec(body)
  const token = split?.[1] ?? ''
  const term = (split?.[2] ?? '').trim()
  if (!token) return { category: 'ALL', term, viaPrefix: true }

  const lower = token.toLowerCase()
  const matches = prefixTabs
    .filter((item) => item.toLowerCase().startsWith(lower))
    .sort((a, b) => {
      const diff = (visits[b] ?? 0) - (visits[a] ?? 0)
      return diff !== 0 ? diff : a.localeCompare(b)
    })
  if (matches.length === 0) {
    return { category: 'ALL', term: `${token} ${term}`.trim(), viaPrefix: false }
  }
  return { category: matches[0], term, viaPrefix: true }
}

// Turn "example.com" into "https://example.com/". Returns null for bad input.
export function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const url = new URL(candidate)
    if (!url.hostname || !url.hostname.includes('.')) return null
    return url.href
  } catch {
    return null
  }
}

// Team FREESERVICES sites (and the hub) host their own favicon.ico.
function isOwnSite(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl)
    return url.protocol === 'https:' && url.hostname.endsWith('.570270.workers.dev')
  } catch {
    return false
  }
}

// Favicon URL: a direct /favicon.ico for our own sites, else the Google service.
export function faviconFor(rawUrl: string): string | undefined {
  const href = normalizeUrl(rawUrl)
  if (!href) return undefined
  try {
    const host = new URL(href).hostname
    if (isOwnSite(href)) return `https://${host}/favicon.ico`
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`
  } catch {
    return undefined
  }
}

// Returns an error message, or null when the name is valid.
export function validateCategoryName(raw: string, existing: string[], ignore?: string): string | null {
  const name = raw.trim()
  if (!name) return 'Enter a tab name.'
  if (/\s/.test(name)) return 'No spaces. Use letters, numbers, - or _.'
  const upper = name.toUpperCase()
  if (PROTECTED_TABS.includes(upper)) return `${upper} is a fixed tab.`
  if (existing.some((item) => item.toUpperCase() === upper && item !== ignore)) return 'That tab already exists.'
  return null
}
