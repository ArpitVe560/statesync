// The in-tab side of syncing: connectivity, timers, Socket.IO, presence and device sessions.
import { io, type Socket } from 'socket.io-client'
import { create } from 'zustand'
import { ApiError, NetError, call } from '../lib/api'
import { db, getMeta, pendingOps, recKey, setMeta } from '../lib/db'
import { getDevice } from '../lib/device'
import type { Auth, Presence, Rec, Remote, Session } from '../lib/types'
import { newId } from '../lib/util'
import { dropRemote, flush, isDirty, pull, receive, syncOne, track, tx, type Result } from './core'

const PAUSE = 'statesync.paused'

type Net = { browser: boolean; paused: boolean; reachable: boolean; busy: number; presence: Presence[] }

export const useNet = create<Net>(() => ({
  browser: navigator.onLine,
  paused: localStorage.getItem(PAUSE) === '1',
  reachable: true,
  busy: 0,
  presence: [],
}))

export const isOnline = (s: Net = useNet.getState()) => s.browser && !s.paused && s.reachable

export const offlineReason = (s: Net) => (!s.browser ? 'No internet connection' : s.paused ? 'You paused the network on this device' : !s.reachable ? 'The server cannot be reached' : '')

let auth: Auth | null = null
let sock: Socket | null = null
let expired = () => {}
let probe = 0
let focus: { wid: string | null; selected: string | null } = { wid: null, selected: null }
let cleanups: (() => void)[] = []
const timers = new Map<string, { t: number; since: number }>()
const sessionTimers = new Map<string, number>()
const sessionSent = new Map<string, number>()

const busy = (d: number) => useNet.setState((s) => ({ busy: s.busy + d }))

function lost() {
  useNet.setState({ reachable: false })
  probe ||= window.setInterval(async () => {
    try {
      await call('GET', '/health')
      clearInterval(probe)
      probe = 0
      useNet.setState({ reachable: true })
    } catch {
      // still down
    }
  }, 3000)
}

const checkServer = () => call('GET', '/health').catch(() => isOnline() && lost())

function backgroundSync() {
  // wakes the service worker when the connection returns, even if this tab has been closed
  navigator.serviceWorker?.ready.then((r: any) => r.sync?.register('statesync-flush')).catch(() => {})
}

function handle(results: Result[]) {
  if (results.includes('auth')) return expired()
  if (results.includes('offline')) return lost()
  if (results.includes('retry')) setTimeout(fullSync, 8000)
}

function fail(e: unknown) {
  if (e instanceof NetError) return lost()
  if (e instanceof ApiError && e.status === 401) return expired()
  if (e instanceof ApiError && (e.status === 429 || e.status >= 500)) return void setTimeout(fullSync, 8000)
  console.error(e)
}

/** Debounced upload: waits for a pause in editing, but never longer than three seconds. */
export function schedule(key: string, delay = 700) {
  const cur = timers.get(key)
  clearTimeout(cur?.t)
  const since = cur?.since ?? Date.now()
  const t = window.setTimeout(async () => {
    timers.delete(key)
    if (!isOnline()) return backgroundSync()
    busy(1)
    try {
      handle([await syncOne(key)])
    } catch (e) {
      fail(e)
    } finally {
      busy(-1)
    }
  }, Math.max(0, Math.min(delay, since + 3000 - Date.now())))
  timers.set(key, { t, since })
}

async function pushSession(key: string) {
  if (!auth || !isOnline()) return
  const r = await db.recs.get(key)
  if (!r?.view.at || r.gone) return
  const d = getDevice()
  const pending = (await pendingOps(r.uid, r.id)).length
  const body: Session = {
    workspaceId: r.id, deviceId: d.id, deviceName: d.name, deviceKind: d.kind,
    lastActiveAt: Math.round(r.view.at), workflowStage: r.doc.stage,
    syncStatus: r.conflict ? 'conflict' : pending || isDirty(r) ? 'pending' : 'synced',
    pending, view: r.view,
  }
  await call('PUT', '/sessions', auth.token, body)
  sessionSent.set(key, r.view.at)
}

/** Shares where this device is inside a workspace, so another device can resume there. */
export function sessionSoon(key: string) {
  clearTimeout(sessionTimers.get(key))
  sessionTimers.set(key, window.setTimeout(() => pushSession(key).catch(fail), 900))
}

export async function fetchSessions() {
  if (!auth || !isOnline()) return
  const { sessions } = await call<{ sessions: Session[] }>('GET', '/sessions', auth.token)
  await setMeta(`sessions:${auth.uid}`, sessions)
}

let running: Promise<void> | null = null
let again = false

async function once() {
  const a = auth
  if (!a || !isOnline()) return
  busy(1)
  try {
    await pull(a)
    handle(await flush())
    for (const r of await db.recs.where('uid').equals(a.uid).toArray()) {
      if (r.view.at > (sessionSent.get(r.key) ?? 0)) await pushSession(r.key)
    }
    await fetchSessions()
    const results = await db.recs.where('uid').equals(a.uid).toArray()
    if (!results.some((r: Rec) => isDirty(r))) await setMeta('lastSync', Date.now())
  } catch (e) {
    fail(e)
  } finally {
    busy(-1)
  }
}

/** Pull, then push. Calls made while one is running are folded into one more pass. */
export function fullSync(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await once()
    } while (again)
  })().finally(() => (running = null))
  return running
}

function announceNow() {
  const d = getDevice()
  if (sock?.connected) sock.emit('presence', { id: d.id, name: d.name, kind: d.kind, ...focus })
}

export function announce(wid: string | null, selected: string | null) {
  focus = { wid, selected }
  announceNow()
}

/** Re-sends identity after the device is renamed. */
export async function deviceChanged() {
  await setMeta('device', getDevice())
  announceNow()
}

export async function setPaused(paused: boolean) {
  localStorage.setItem(PAUSE, paused ? '1' : '0')
  await setMeta('paused', paused)
  useNet.setState({ paused, reachable: true })
}

function netEvent(kind: 'offline' | 'online', text: string) {
  const uid = auth?.uid
  if (!uid) return
  tx(async () => {
    const last = (await db.log.where('[uid+wid]').equals([uid, '']).sortBy('at')).at(-1)
    // several tabs notice the same outage; record it once
    if (last?.text === text && Date.now() - last.at < 2000) return
    await track(uid, '', kind, text, newId())
  })
}

export async function startEngine(a: Auth, onExpired: () => void) {
  stopEngine()
  auth = a
  expired = onExpired
  await Promise.all([setMeta('auth', a), setMeta('device', getDevice()), setMeta('paused', useNet.getState().paused)])
  if (auth !== a) return

  sock = io({ autoConnect: false, auth: (cb) => cb({ token: a.token }) })
  sock.on('connect', () => {
    useNet.setState({ reachable: true })
    announceNow()
    fullSync()
  })
  sock.on('disconnect', (why) => {
    useNet.setState({ presence: [] })
    if (why !== 'io client disconnect' && isOnline()) checkServer()
  })
  sock.on('connect_error', (e) => {
    if (e.message === 'unauthorized') expired()
    else if (isOnline()) checkServer()
  })
  sock.on('workspace:updated', async (s: Remote) => {
    await receive(a.uid, s)
    const r = await db.recs.get(recKey(a.uid, s.id))
    if (r && isDirty(r) && !r.conflict) schedule(r.key)
  })
  sock.on('workspace:deleted', ({ id }: { id: string }) => dropRemote(a.uid, id))
  sock.on('presence', (list: Presence[]) => {
    const byId = new Map<string, Presence>()
    for (const p of list) if (!byId.get(p.id)?.wid) byId.set(p.id, p)
    useNet.setState({ presence: [...byId.values()] })
    fetchSessions().catch(fail)
  })

  const up = () => useNet.setState({ browser: true, reachable: true })
  const down = () => useNet.setState({ browser: false })
  const seen = () => document.visibilityState === 'visible' && fullSync()
  const otherTab = (e: StorageEvent) => e.key === PAUSE && useNet.setState({ paused: e.newValue === '1', reachable: true })
  window.addEventListener('online', up)
  window.addEventListener('offline', down)
  window.addEventListener('storage', otherTab)
  document.addEventListener('visibilitychange', seen)
  const safety = window.setInterval(fullSync, 30_000) // catches anything a dropped socket missed

  const unsubscribe = useNet.subscribe((s, p) => {
    const now = isOnline(s)
    if (now === isOnline(p)) return
    if (now) {
      netEvent('online', 'Internet restored')
      sock?.connect()
      fullSync()
    } else {
      netEvent('offline', !s.browser ? 'Internet disconnected' : s.paused ? 'Network paused, working offline' : 'Server unreachable')
      sock?.disconnect()
      useNet.setState({ presence: [] })
      backgroundSync()
    }
  })

  useNet.setState({ browser: navigator.onLine, reachable: true })
  if (isOnline()) sock.connect()

  cleanups = [
    unsubscribe,
    () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
      window.removeEventListener('storage', otherTab)
      document.removeEventListener('visibilitychange', seen)
      clearInterval(safety)
    },
  ]
}

export function stopEngine() {
  cleanups.forEach((f) => f())
  cleanups = []
  timers.forEach((x) => clearTimeout(x.t))
  timers.clear()
  sessionTimers.forEach(clearTimeout)
  sessionSent.clear()
  clearInterval(probe)
  probe = 0
  sock?.removeAllListeners()
  sock?.disconnect()
  sock = null
  auth = null
  useNet.setState({ presence: [], reachable: true, busy: 0 })
}

export const lastSyncAt = () => getMeta<number>('lastSync')
