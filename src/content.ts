// UI copy. Tabs, tools and favorites live in src/lib/hubData.ts (default
// presets) and are stored in localStorage / Supabase at runtime.

export const brand = {
  name: 'OneDeck',
  tagline: 'All your tools, one click away',
}

export const hub = {
  title: 'All your tools in one place',
  searchPlaceholderTools: 'Search tools by name… (try \\math)',
  searchPlaceholderGoogle: 'Search Google…',
  emptyTitle: 'Nothing here matches your search',
  emptyBody: 'Try another word or check a different tab.',
  favoritesLabel: 'Favorites',
  favoritesEmptyTitle: 'No favorites yet',
  favoritesEmptyBody: 'Right-click any tool and choose Add to favorites. It shows up here.',
  allLabel: 'All tools',
}
