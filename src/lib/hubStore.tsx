import type { User } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import {
  cloneDefaultData,
  faviconFor,
  FIXED_TAB,
  loadData,
  makeId,
  normalizeData,
  PROTECTED_TABS,
  saveData,
  serializeData,
  SYSTEM_TABS,
  type HubData,
  type IconMode,
  type Tool,
} from './hubData'
import { legacyUsernameToEmail, supabase, usernameToEmail, validateUsername } from './supabase'

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error' | 'conflict'

export type ToolInput = {
  name: string
  href: string
  description: string
  category: string
  iconMode: IconMode
  customIcon?: string
}

type HubContextValue = {
  data: HubData
  tabs: string[]
  status: SyncStatus
  userEmail: string | null
  configured: boolean
  conflict: HubData | null
  addTool: (input: ToolInput) => void
  updateTool: (id: string, input: ToolInput) => void
  deleteTool: (id: string) => void
  toggleFavorite: (id: string) => void
  moveTool: (id: string, category: string) => void
  addCategory: (name: string) => void
  renameCategory: (from: string, to: string) => void
  deleteCategory: (name: string) => void
  visitCategory: (name: string) => void
  togglePinTab: (name: string) => void
  setSiteShortcut: (key: string, href: string) => void
  removeSiteShortcut: (key: string) => void
  resetDefaults: () => void
  signUp: (username: string, password: string) => Promise<string | null>
  signIn: (username: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  resolveConflict: (choice: 'cloud' | 'local') => Promise<void>
}

const HubContext = createContext<HubContextValue | null>(null)

export function useHub(): HubContextValue {
  const value = useContext(HubContext)
  if (!value) throw new Error('useHub must be used inside HubProvider')
  return value
}

export function HubProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<HubData>(() => loadData())
  const dataRef = useRef(data)
  const [user, setUser] = useState<User | null>(null)
  const userRef = useRef<User | null>(null)
  const [status, setStatus] = useState<SyncStatus>('local')
  const [conflict, setConflict] = useState<HubData | null>(null)
  const conflictRef = useRef<HubData | null>(null)
  // True only after the first cloud pull or push for the signed-in user.
  const syncReadyRef = useRef(false)
  // Serialized payload last written to or read from the cloud.
  const syncedStrRef = useRef('')

  const markCustomized = (next: HubData): HubData => ({ ...next, customized: true })

  const update = useCallback((updater: (current: HubData) => HubData) => {
    const next = updater(dataRef.current)
    dataRef.current = next
    saveData(next)
    setData(next)
  }, [])

  const applyData = useCallback((next: HubData) => {
    dataRef.current = next
    saveData(next)
    setData(next)
  }, [])

  const pushNow = useCallback(async (target: User, payload: HubData): Promise<boolean> => {
    const client = supabase
    if (!client) return false
    const snapshot = serializeData(payload)
    setStatus('syncing')
    const { error } = await client
      .from('user_settings')
      .upsert({ id: target.id, data: payload, updated_at: new Date().toISOString() })
    if (error) {
      if (userRef.current?.id === target.id) setStatus('error')
      return false
    }
    if (userRef.current?.id !== target.id) return false
    syncedStrRef.current = snapshot
    setStatus('synced')
    return true
  }, [])

  const handleUser = useCallback(
    async (nextUser: User | null) => {
      const client = supabase
      userRef.current = nextUser
      setUser(nextUser)
      syncReadyRef.current = false
      syncedStrRef.current = ''
      conflictRef.current = null
      setConflict(null)
      if (!client || !nextUser) {
        setStatus('local')
        return
      }

      setStatus('syncing')
      let cloud: HubData | null = null
      try {
        const { data: row, error } = await client
          .from('user_settings')
          .select('data')
          .eq('id', nextUser.id)
          .maybeSingle()
        if (error) throw error
        cloud = row?.data ? normalizeData(row.data) : null
      } catch {
        if (userRef.current?.id === nextUser.id) setStatus('error')
        return
      }
      if (userRef.current?.id !== nextUser.id) return

      const local = dataRef.current
      if (!cloud) {
        if (await pushNow(nextUser, local)) syncReadyRef.current = true
        return
      }
      const cloudStr = serializeData(cloud)
      if (cloudStr === serializeData(local)) {
        syncedStrRef.current = cloudStr
        syncReadyRef.current = true
        setStatus('synced')
        return
      }
      if (local.customized) {
        // Local changes exist and the cloud has different data: ask the user.
        conflictRef.current = cloud
        setConflict(cloud)
        setStatus('conflict')
        return
      }
      // Fresh device or untouched defaults: restore the cloud data.
      applyData(cloud)
      syncedStrRef.current = cloudStr
      syncReadyRef.current = true
      setStatus('synced')
    },
    [applyData, pushNow],
  )

  // Restore the saved session on load and follow later sign in / sign out.
  useEffect(() => {
    const client = supabase
    if (!client) return
    let active = true
    client.auth.getSession().then(({ data: sessionData }) => {
      if (active) void handleUser(sessionData.session?.user ?? null)
    })
    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        void handleUser(session?.user ?? null)
      }
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [handleUser])

  // Debounced auto save: every data change goes to Supabase in the background.
  useEffect(() => {
    const client = supabase
    if (!client || !user || !syncReadyRef.current) return
    const snapshot = serializeData(data)
    if (snapshot === syncedStrRef.current) return
    setStatus('syncing')
    const timer = window.setTimeout(async () => {
      const target = userRef.current
      if (!target) return
      const { error } = await client
        .from('user_settings')
        .upsert({ id: target.id, data, updated_at: new Date().toISOString() })
      if (error) {
        if (userRef.current?.id === target.id) setStatus('error')
        return
      }
      if (userRef.current?.id !== target.id) return
      syncedStrRef.current = snapshot
      setStatus((current) => (current === 'syncing' ? 'synced' : current))
    }, 900)
    return () => window.clearTimeout(timer)
  }, [data, user])

  // ---- local edits ----

  const addTool = useCallback(
    (input: ToolInput) => {
      update((current) => {
        const tool: Tool = {
          id: makeId(),
          name: input.name.trim(),
          href: input.href,
          description: input.description.trim(),
          category: current.categories.includes(input.category) ? input.category : FIXED_TAB,
          iconMode: input.iconMode === 'custom' && !input.customIcon ? 'default' : input.iconMode,
          favicon: faviconFor(input.href),
        }
        if (input.customIcon) tool.customIcon = input.customIcon
        return markCustomized({ ...current, tools: [...current.tools, tool] })
      })
    },
    [update],
  )

  const updateTool = useCallback(
    (id: string, input: ToolInput) => {
      update((current) => {
        const tools = current.tools.map((tool) => {
          if (tool.id !== id) return tool
          const hrefChanged = tool.href !== input.href
          const next: Tool = {
            ...tool,
            name: input.name.trim(),
            href: input.href,
            description: input.description.trim(),
            category: current.categories.includes(input.category) ? input.category : FIXED_TAB,
            iconMode: input.iconMode === 'custom' && !input.customIcon ? 'default' : input.iconMode,
          }
          if (hrefChanged) {
            const favicon = faviconFor(input.href)
            if (favicon) next.favicon = favicon
            else delete next.favicon
          }
          if (input.customIcon) next.customIcon = input.customIcon
          else delete next.customIcon
          return next
        })
        return markCustomized({ ...current, tools })
      })
    },
    [update],
  )

  const deleteTool = useCallback(
    (id: string) => {
      update((current) => markCustomized({ ...current, tools: current.tools.filter((tool) => tool.id !== id) }))
    },
    [update],
  )

  const toggleFavorite = useCallback(
    (id: string) => {
      update((current) =>
        markCustomized({
          ...current,
          tools: current.tools.map((tool) =>
            tool.id === id ? { ...tool, favorite: tool.favorite ? undefined : true } : tool,
          ),
        }),
      )
    },
    [update],
  )

  const moveTool = useCallback(
    (id: string, category: string) => {
      update((current) => {
        if (!current.categories.includes(category)) return current
        return markCustomized({
          ...current,
          tools: current.tools.map((tool) => (tool.id === id ? { ...tool, category } : tool)),
        })
      })
    },
    [update],
  )

  const addCategory = useCallback(
    (name: string) => {
      const clean = name.trim()
      if (!clean) return
      update((current) =>
        markCustomized({ ...current, categories: [...current.categories, clean] }),
      )
    },
    [update],
  )

  const renameCategory = useCallback(
    (from: string, to: string) => {
      const clean = to.trim()
      if (!clean || PROTECTED_TABS.includes(from.toUpperCase())) return
      update((current) => {
        const visits: Record<string, number> = { ...current.visits }
        if (visits[from]) {
          visits[clean] = (visits[clean] ?? 0) + visits[from]
          delete visits[from]
        }
        return markCustomized({
          ...current,
          categories: current.categories.map((category) => (category === from ? clean : category)),
          tools: current.tools.map((tool) => (tool.category === from ? { ...tool, category: clean } : tool)),
          visits,
          pinnedTabs: current.pinnedTabs.map((tab) => (tab === from ? clean : tab)),
        })
      })
    },
    [update],
  )

  // Deleting a tab keeps its tools: they move to OTHER.
  const deleteCategory = useCallback(
    (name: string) => {
      if (PROTECTED_TABS.includes(name.toUpperCase())) return
      update((current) => {
        const visits: Record<string, number> = { ...current.visits }
        if (visits[name]) {
          visits[FIXED_TAB] = (visits[FIXED_TAB] ?? 0) + visits[name]
          delete visits[name]
        }
        return markCustomized({
          ...current,
          categories: current.categories.filter((category) => category !== name),
          tools: current.tools.map((tool) => (tool.category === name ? { ...tool, category: FIXED_TAB } : tool)),
          visits,
          pinnedTabs: current.pinnedTabs.filter((tab) => tab !== name),
        })
      })
    },
    [update],
  )

  const visitCategory = useCallback(
    (name: string) => {
      update((current) => ({
        ...current,
        visits: { ...current.visits, [name]: (current.visits[name] ?? 0) + 1 },
      }))
    },
    [update],
  )

  const togglePinTab = useCallback(
    (name: string) => {
      update((current) => {
        const allowed = [...SYSTEM_TABS, ...current.categories]
        if (!allowed.includes(name)) return current
        const pinned = current.pinnedTabs.includes(name)
          ? current.pinnedTabs.filter((tab) => tab !== name)
          : [...current.pinnedTabs, name]
        return markCustomized({ ...current, pinnedTabs: pinned })
      })
    },
    [update],
  )

  const setSiteShortcut = useCallback(
    (key: string, href: string) => {
      const cleanKey = key.toLowerCase()
      if (!/^[a-z]$/.test(cleanKey)) return
      update((current) =>
        markCustomized({
          ...current,
          siteShortcuts: { ...current.siteShortcuts, [cleanKey]: href },
        }),
      )
    },
    [update],
  )

  const removeSiteShortcut = useCallback(
    (key: string) => {
      const cleanKey = key.toLowerCase()
      update((current) => {
        if (!(cleanKey in current.siteShortcuts)) return current
        const siteShortcuts = { ...current.siteShortcuts }
        delete siteShortcuts[cleanKey]
        return markCustomized({ ...current, siteShortcuts })
      })
    },
    [update],
  )

  const resetDefaults = useCallback(() => {
    update(() => cloneDefaultData())
  }, [update])

  // ---- auth ----

  // Username and password only. Supabase sees a made-up email address;
  // no email is sent and no email confirmation is needed.
  const signUp = useCallback(async (username: string, password: string): Promise<string | null> => {
    const client = supabase
    if (!client) return 'Cloud sync is not set up yet.'
    const nameProblem = validateUsername(username)
    if (nameProblem) return nameProblem
    if (password.length < 6) return 'Use at least 6 characters for the password.'
    const { data: result, error } = await client.auth.signUp({
      email: usernameToEmail(username),
      password,
    })
    if (error) return error.message
    if (!result.session) return 'Account made, but sign in did not finish. Try signing in.'
    return null
  }, [])

  const signIn = useCallback(async (username: string, password: string): Promise<string | null> => {
    const client = supabase
    if (!client) return 'Cloud sync is not set up yet.'
    const nameProblem = validateUsername(username)
    if (nameProblem) return nameProblem
    if (!password) return 'Enter your password.'
    const { error } = await client.auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    })
    if (!error) return null
    // Accounts made before Korean usernames were supported use a plain address.
    const legacy = legacyUsernameToEmail(username)
    if (legacy && /invalid login/i.test(error.message)) {
      const retry = await client.auth.signInWithPassword({ email: legacy, password })
      if (!retry.error) return null
    }
    return error.message
  }, [])

  const signOut = useCallback(async () => {
    const client = supabase
    if (!client) return
    await client.auth.signOut()
  }, [])

  const resolveConflict = useCallback(
    async (choice: 'cloud' | 'local') => {
      const cloud = conflictRef.current
      const target = userRef.current
      if (!cloud || !target) return
      conflictRef.current = null
      setConflict(null)
      if (choice === 'cloud') {
        applyData(cloud)
        syncedStrRef.current = serializeData(cloud)
        syncReadyRef.current = true
        setStatus('synced')
        return
      }
      syncReadyRef.current = true
      await pushNow(target, dataRef.current)
    },
    [applyData, pushNow],
  )

  const tabs = useMemo<string[]>(() => [...SYSTEM_TABS, ...data.categories], [data.categories])

  const value = useMemo<HubContextValue>(
    () => ({
      data,
      tabs,
      status,
      userEmail: user?.email ?? null,
      configured: Boolean(supabase),
      conflict,
      addTool,
      updateTool,
      deleteTool,
      toggleFavorite,
      moveTool,
      addCategory,
      renameCategory,
      deleteCategory,
      visitCategory,
      togglePinTab,
      setSiteShortcut,
      removeSiteShortcut,
      resetDefaults,
      signUp,
      signIn,
      signOut,
      resolveConflict,
    }),
    [
      data,
      tabs,
      status,
      user,
      conflict,
      addTool,
      updateTool,
      deleteTool,
      toggleFavorite,
      moveTool,
      addCategory,
      renameCategory,
      deleteCategory,
      visitCategory,
      togglePinTab,
      setSiteShortcut,
      removeSiteShortcut,
      resetDefaults,
      signUp,
      signIn,
      signOut,
      resolveConflict,
    ],
  )

  return <HubContext.Provider value={value}>{children}</HubContext.Provider>
}
