// Load the Korean translation scripts (dictionary first, then the translator).
(function () {
  function load(src, done) {
    var s = document.createElement('script')
    s.src = src
    s.onload = done
    s.onerror = done
    document.body.appendChild(s)
  }
  load('https://cdn.jsdelivr.net/gh/teamfreeservices/team-freeservices@main/landing/ko.js', function () {
    load('https://cdn.jsdelivr.net/gh/teamfreeservices/team-freeservices@main/landing/i18n.js')
  })
})()

// Tool grid: category tabs + live search, with a staggered fade/scale animation.
(function () {
  var grid = document.getElementById('tool-grid')
  if (!grid) return
  var cards = Array.prototype.slice.call(grid.querySelectorAll('.card'))
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'))
  var search = document.getElementById('tool-search')
  var count = document.getElementById('result-count')
  var empty = document.getElementById('empty-state')
  var emptyQuery = document.getElementById('empty-query')
  var clearBtn = document.getElementById('clear-filters')

  var state = { cat: 'all', query: '' }

  function matches(card) {
    var catOk = state.cat === 'all' || card.getAttribute('data-cat') === state.cat
    var hay = (card.getAttribute('data-search') || '') + ' ' + card.textContent
    var q = state.query.trim().toLowerCase()
    return catOk && (!q || hay.toLowerCase().indexOf(q) !== -1)
  }

  function render(animate) {
    cards.forEach(function (card) {
      card.classList.remove('enter')
    })
    var shown = 0
    var delay = 0
    cards.forEach(function (card) {
      var ok = matches(card)
      if (ok) {
        card.classList.remove('is-hidden')
        if (animate) {
          card.style.setProperty('--delay', Math.min(delay, 9) * 28 + 'ms')
          // restart the entrance animation
          void card.offsetWidth
          card.classList.add('enter')
          delay += 1
        }
        shown += 1
      } else {
        card.classList.add('is-hidden')
      }
    })

    if (count) {
      count.textContent = 'Showing ' + shown + ' of ' + cards.length + ' tools'
    }
    if (empty) {
      empty.hidden = shown !== 0
      if (emptyQuery) {
        emptyQuery.textContent = state.query ? '“' + state.query + '”' : 'this filter'
      }
    }
  }

  var timer = null
  if (search) {
    search.addEventListener('input', function () {
      state.query = search.value || ''
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(function () {
        render(true)
      }, 90)
    })
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var cat = tab.getAttribute('data-cat') || 'all'
      if (cat === state.cat) return
      state.cat = cat
      tabs.forEach(function (other) {
        var active = other === tab
        other.classList.toggle('is-active', active)
        other.setAttribute('aria-selected', active ? 'true' : 'false')
      })
      render(true)
    })
  })

  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      state.cat = 'all'
      state.query = ''
      if (search) search.value = ''
      tabs.forEach(function (tab) {
        var active = tab.getAttribute('data-cat') === 'all'
        tab.classList.toggle('is-active', active)
        tab.setAttribute('aria-selected', active ? 'true' : 'false')
      })
      render(true)
    })
  }

  render(false)
})()
