import { create } from 'zustand'
import { call } from '../lib/api'
import { db } from '../lib/db'
import type { User } from '../lib/types'
import { newId } from '../lib/util'
import { fullSync, isOnline, startEngine, stopEngine } from '../sync/engine'

export type Theme = 'light' | 'dark' | 'system'
export type Toast = { id: string; text: string; action?: { label: string; run: () => void } }

const SESSION = 'statesync.session'
const THEME = 'statesync.theme'

function stored(): { user: User; token: string } | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION) ?? 'null')
  } catch {
    return null
  }
}

const dark = matchMedia('(prefers-color-scheme: dark)')
function paint(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark' || (t === 'system' && dark.matches))
}

type App = {
  user: User | null
  token: string | null
  theme: Theme
  toasts: Toast[]
  signIn: (path: 'login' | 'register', body: object) => Promise<void>
  signOut: () => Promise<void>
  rename: (name: string) => Promise<void>
  setTheme: (t: Theme) => void
  toast: (text: string, action?: Toast['action']) => void
  dismiss: (id: string) => void
}

export const useApp = create<App>((set, get) => {
  const save = (user: User, token: string) => {
    localStorage.setItem(SESSION, JSON.stringify({ user, token }))
    set({ user, token })
  }
  return {
    user: stored()?.user ?? null,
    token: stored()?.token ?? null,
    theme: (localStorage.getItem(THEME) as Theme) || 'system',
    toasts: [],
    async signIn(path, body) {
      const r = await call<{ token: string; user: User }>('POST', `/auth/${path}`, null, body)
      sessionStorage.setItem('statesync.live', '1')
      await engine(r.user, r.token)
      save(r.user, r.token)
      navigator.storage?.persist?.() // ask the browser not to evict offline data
    },
    async signOut() {
      stopEngine()
      localStorage.removeItem(SESSION)
      sessionStorage.removeItem('statesync.live')
      await db.meta.delete('auth')
      set({ user: null, token: null })
    },
    async rename(name) {
      const { token } = get()
      const r = await call<{ user: User }>('PATCH', '/auth/me', token, { name })
      save(r.user, token!)
    },
    setTheme(theme) {
      localStorage.setItem(THEME, theme)
      paint(theme)
      set({ theme })
    },
    toast(text, action) {
      const id = newId()
      set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, action }] }))
      setTimeout(() => get().dismiss(id), action ? 8000 : 4500)
    },
    dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  }
})

const engine = (u: User, token: string) =>
  startEngine({ token, uid: u.id }, async () => {
    await useApp.getState().signOut()
    useApp.getState().toast('Your session expired. Sign in again. Unsynced changes are still on this device.')
  })

/** Runs once on page load. Works without a network: the saved sign-in and local data are enough. */
export async function boot() {
  paint(useApp.getState().theme)
  dark.addEventListener('change', () => paint(useApp.getState().theme))
  const s = stored()
  if (s) await engine(s.user, s.token)
}

/** After signing in, wait briefly for the first download so recovery can be offered. */
export const firstSync = () => (isOnline() ? Promise.race([fullSync(), new Promise((r) => setTimeout(r, 3500))]) : Promise.resolve())
