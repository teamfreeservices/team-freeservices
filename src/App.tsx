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
      <span className="pointer-events-none fixed bottom-2 right-3 z-40 text-[10px] font-medium uppercase tracking-[0.12em] text-faint/80">
        Team FREESERVICES
      </span>
    </HubProvider>
  )
}
