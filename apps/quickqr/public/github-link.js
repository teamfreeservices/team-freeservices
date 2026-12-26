// Adds a GitHub repository link next to the "Team FREESERVICES" footer mark.
// The footer is rendered by the app bundle, so this script waits for it and
// appends one link. It runs on OneDeck and on each tool site.
(function () {
  var REPO = 'https://github.com/teamfreeservices/team-freeservices'
  var LABEL = 'Team FREESERVICES'
  var ICON =
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true" style="display:block">' +
    '<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/>' +
    '</svg>'

  function makeLink() {
    var a = document.createElement('a')
    a.className = 'fs-github-link'
    a.href = REPO
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    a.title = 'View source on GitHub'
    a.setAttribute('aria-label', 'Team FREESERVICES on GitHub')
    a.style.cssText =
      'pointer-events:auto;display:inline-flex;align-items:center;gap:4px;margin-left:8px;' +
      'color:inherit;text-decoration:none;text-transform:none;letter-spacing:normal;' +
      'font-weight:600;vertical-align:middle;'
    a.innerHTML = ICON + '<span>GitHub</span>'
    a.addEventListener('mouseenter', function () {
      a.style.color = 'var(--color-accent, currentColor)'
    })
    a.addEventListener('mouseleave', function () {
      a.style.color = 'inherit'
    })
    return a
  }

  function addFooterLink() {
    var spans = document.querySelectorAll('span')
    for (var i = 0; i < spans.length; i++) {
      var el = spans[i]
      if (el.textContent.trim() !== LABEL) continue
      if (el.querySelector('.fs-github-link')) continue
      var win = window.getComputedStyle(el)
      // Only touch the small fixed footer mark.
      if (win.position !== 'fixed') continue
      el.appendChild(makeLink())
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addFooterLink)
  } else {
    addFooterLink()
  }
  new MutationObserver(addFooterLink).observe(document.documentElement, {
    childList: true,
    subtree: true,
  })
})()
