// Korean translation layer for team FREESERVICES pages.
// Load this after a page dictionary script that sets window.FS_I18N:
//   window.FS_I18N = { dict: { "English": "한국어", ... }, patterns: [[/^...$/, "..."], ...] }
// It swaps page text nodes, small text-only elements and a few attributes to
// Korean, and adds a small EN/한국어 toggle button. The chosen language is
// saved in localStorage.
(function () {
  var cfg = window.FS_I18N || {}
  var dict = cfg.dict || {}
  var patterns = cfg.patterns || []
  var STORE_KEY = 'fs-lang'
  var hasOwn = Object.prototype.hasOwnProperty

  function readLang() {
    try {
      var q = new URLSearchParams(window.location.search).get('lang')
      if (q === 'en' || q === 'ko') return q
      var saved = window.localStorage.getItem(STORE_KEY)
      if (saved === 'en' || saved === 'ko') return saved
    } catch (err) {
      // Storage or URLSearchParams can fail in private modes.
    }
    return 'en'
  }

  var lang = readLang()

  function saveLang(value) {
    lang = value
    try {
      window.localStorage.setItem(STORE_KEY, value)
    } catch (err) {
      // Ignore.
    }
  }

  // Small shared strings that are injected by shared scripts on every page.
  var BUILTIN = {
    'View source on GitHub': 'GitHub에서 소스 보기',
    'Team FREESERVICES on GitHub': 'GitHub의 Team FREESERVICES',
  }

  // Return the Korean text for an English string, or null when there is no match.
  function translateCore(core) {
    if (!core) return null
    if (hasOwn.call(dict, core)) return dict[core]
    if (hasOwn.call(BUILTIN, core)) return BUILTIN[core]
    for (var i = 0; i < patterns.length; i++) {
      var entry = patterns[i]
      if (!entry || !entry[0]) continue
      var re = entry[0]
      re.lastIndex = 0
      if (re.test(core)) {
        re.lastIndex = 0
        return core.replace(re, entry[1])
      }
    }
    return null
  }

  function translateValue(full) {
    var lead = (full.match(/^\s*/) || [''])[0]
    var trail = (full.match(/\s*$/) || [''])[0]
    var core = full.slice(lead.length, full.length - trail.length)
    if (!core) return full
    var out = translateCore(core)
    if (out === null || out === undefined) {
      // HTML source text can hold newlines and double spaces, while the page
      // dictionary keys use single spaces. Try the collapsed form too.
      var norm = core.replace(/\s+/g, ' ')
      if (norm !== core) out = translateCore(norm)
      if (out === null || out === undefined) return full
      // Keep the line-break text only for the English form.
      return lead + out + trail
    }
    return lead + out + trail
  }

  // Original English text for every text node and attribute we touch.
  var nodeOrig = new WeakMap()
  // The last value this script wrote into a text node. Lets us tell our own
  // output apart from new text written by the page (React).
  var written = new WeakMap()
  var attrOrig = new WeakMap()
  var titleOrig = null

  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, TEMPLATE: 1 }
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt']

  function skipElement(el) {
    if (!el || el.nodeType !== 1) return true
    if (SKIP_TAGS[el.tagName]) return true
    if (el.closest && el.closest('[data-fs-i18n-skip],[contenteditable="true"],.fs-lang-toggle')) return true
    return false
  }

  function getOrig(node) {
    var cur = node.nodeValue || ''
    var orig = nodeOrig.get(node)
    if (orig === undefined) {
      nodeOrig.set(node, cur)
      return cur
    }
    if (cur === orig || cur === written.get(node) || cur === translateValue(orig)) return orig
    // The page wrote new text into this node.
    nodeOrig.set(node, cur)
    return cur
  }

  function writeNode(node, value) {
    if ((node.nodeValue || '') !== value) {
      node.nodeValue = value
      written.set(node, value)
    }
  }

  function applyNode(node) {
    var parent = node.parentElement
    if (skipElement(parent)) return
    var orig = getOrig(node)
    if (!orig.trim()) return
    var translated = translateValue(orig)
    var want = lang === 'ko' && translated !== orig ? translated : orig
    writeNode(node, want)
  }

  function skipAttrElement(el) {
    if (!el || el.nodeType !== 1) return true
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') return true
    if (el.closest && el.closest('[data-fs-i18n-skip],[contenteditable="true"],.fs-lang-toggle')) return true
    return false
  }

  function applyAttr(el, name) {
    if (skipAttrElement(el)) return
    var cur = el.getAttribute(name)
    if (cur === null || !cur.trim()) return
    var map = attrOrig.get(el)
    if (!map) {
      map = {}
      attrOrig.set(el, map)
    }
    var orig = map[name]
    var translated = orig === undefined ? null : translateValue(orig)
    if (orig === undefined || (cur !== orig && cur !== translated)) {
      orig = cur
      map[name] = orig
      translated = translateValue(orig)
    }
    var want = lang === 'ko' && translated !== null && translated !== orig ? translated : orig
    if (cur !== want) el.setAttribute(name, want)
  }

  function applyTitle() {
    if (titleOrig === null) titleOrig = document.title || ''
    var cur = document.title || ''
    var translated = translateValue(titleOrig)
    if (cur !== titleOrig && cur !== translated) {
      titleOrig = cur
      translated = translateValue(titleOrig)
    }
    var want = lang === 'ko' && translated !== titleOrig ? translated : titleOrig
    if (cur !== want) document.title = want
  }

  function applyAll() {
    var body = document.body
    if (!body) return
    // Text nodes inside an element translated as a whole are handled here and
    // skipped in the per-node pass below.
    var skipSet = new WeakSet()
    if (lang === 'ko') {
      var els = body.querySelectorAll('*')
      for (var i = 0; i < els.length; i++) {
        var el = els[i]
        if (el.firstElementChild || skipElement(el)) continue
        var nodes = []
        var combined = ''
        for (var c = el.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3) {
            nodes.push(c)
            combined += getOrig(c)
          }
        }
        if (nodes.length === 0 || !combined.trim()) continue
        var translated = translateValue(combined)
        if (translated !== combined) {
          // Keep every node in place (React still owns them). Put the Korean
          // sentence in the first node and empty the rest.
          writeNode(nodes[0], translated)
          for (var r = 1; r < nodes.length; r++) writeNode(nodes[r], '')
          for (var s = 0; s < nodes.length; s++) skipSet.add(nodes[s])
        }
      }
    }

    var walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
    var node
    while ((node = walker.nextNode())) {
      if (skipSet.has(node)) continue
      applyNode(node)
    }

    var attrEls = body.querySelectorAll('[placeholder],[title],[aria-label],[alt]')
    for (var a = 0; a < attrEls.length; a++) {
      for (var j = 0; j < ATTRS.length; j++) {
        if (attrEls[a].hasAttribute(ATTRS[j])) applyAttr(attrEls[a], ATTRS[j])
      }
    }
    applyTitle()
  }

  function syncRootLang() {
    if (document.documentElement) {
      document.documentElement.lang = lang === 'ko' ? 'ko' : 'en'
    }
  }

  var pending = false
  function schedule() {
    if (pending) return
    pending = true
    window.setTimeout(function () {
      pending = false
      applyAll()
    }, 0)
  }

  var btn = null
  function makeButton() {
    btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'fs-lang-toggle fs-lang-toggle-btn'
    btn.setAttribute('data-fs-i18n-skip', '')
    btn.style.cssText =
      'position:fixed;left:12px;bottom:8px;z-index:60;display:inline-flex;align-items:center;' +
      'height:28px;padding:0 10px;border-radius:999px;border:1px solid rgba(255,255,255,0.18);' +
      'background:rgba(10,14,20,0.78);color:#cbd5e1;font:600 12px/1 Inter,system-ui,sans-serif;' +
      'letter-spacing:0;text-transform:none;cursor:pointer;backdrop-filter:blur(6px);' +
      'transition:color .15s ease,border-color .15s ease;'
    btn.addEventListener('mouseenter', function () {
      btn.style.color = '#fff'
      btn.style.borderColor = 'rgba(255,255,255,0.4)'
    })
    btn.addEventListener('mouseleave', function () {
      btn.style.color = '#cbd5e1'
      btn.style.borderColor = 'rgba(255,255,255,0.18)'
    })
    btn.addEventListener('click', function () {
      saveLang(lang === 'ko' ? 'en' : 'ko')
      syncButton()
      syncRootLang()
      applyAll()
    })
    document.body.appendChild(btn)
    syncButton()
  }

  function syncButton() {
    if (!btn) return
    btn.textContent = lang === 'ko' ? 'English' : '한국어'
    btn.setAttribute('aria-label', lang === 'ko' ? 'Switch to English' : '한국어로 보기')
    btn.setAttribute('title', lang === 'ko' ? 'Switch to English' : '한국어로 보기')
  }

  function start() {
    syncRootLang()
    makeButton()
    applyAll()
    var startNode = document.body || document.documentElement
    var observer = new MutationObserver(schedule)
    observer.observe(startNode, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    })
    // Catch late DOM swaps that do not trigger a useful mutation.
    window.setTimeout(applyAll, 300)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start)
  } else {
    start()
  }
})()
