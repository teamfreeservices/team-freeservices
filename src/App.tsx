import { SyncConflictModal } from './components/HubModals'
import { HubProvider } from './lib/hubStore'
import { Hub } from './sections/Hub'
import { Nav } from './sections/Nav'

// Main screen: a searchable launcher for the tools in the hub data store.
export function App() {
  return (
    <HubProvider>
      <Nav />
      <Hub />
      <SyncConflictModal />
      <span className="fixed bottom-2 right-3 z-40 flex items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        <a href="https://fs-onedeck.pages.dev" data-fs-mark className="transition-colors hover:text-accent">
          Team FREESERVICES
        </a>
      </span>
    </HubProvider>
  )
}
