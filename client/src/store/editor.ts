import { liveQuery, type Subscription } from 'dexie'
import { create } from 'zustand'
import { ApiError, call } from '../lib/api'
import { db, getMeta, recKey } from '../lib/db'
import { getDevice } from '../lib/device'
import { patch, same, type Patch } from '../lib/merge'
import type { Doc, Rec, Remote, Session, View } from '../lib/types'
import { newId } from '../lib/util'
import { dropRemote, isDirty, newView, receive, track, tx } from '../sync/core'
import { announce, isOnline, schedule, sessionSoon } from '../sync/engine'
import { useApp } from './app'

export type Op = { text: string | ((n: number) => string); key?: string }

type Editor = {
  key: string | null
  status: 'loading' | 'ready' | 'missing'
  rec: Rec | null
  doc: Doc | null
  view: View
  from: string | null // name of the device whose position we resumed
  open: (uid: string, wid: string) => () => void
  edit: (ps: Patch[], op?: Op) => void
  look: (v: Partial<View>) => void
}

type Job = { key: string; ps: Patch[]; op?: Op; offline: boolean }

// edits that are on screen but not yet committed to IndexedDB
const inflight: Job[] = []
const unsaved = (key: string) => inflight.filter((j) => j.key === key).flatMap((j) => j.ps)
let viewTimer = 0
let seq = 0

// IndexedDB writes are asynchronous: a page that is refreshed or closed right after a keystroke
// cancels them. So each change is also noted synchronously here until IndexedDB confirms it.
const NOTE = 'statesync.unwritten.'
function note(id: string, v: unknown) {
  try {
    localStorage.setItem(NOTE + id, JSON.stringify(v))
  } catch {
    // storage full or blocked: IndexedDB still gets the change
  }
}
// a delete is a patch with no value; JSON would otherwise turn the missing value into null
const plain = (j: Job) => ({
  ...j,
  ps: j.ps.map(([p, v]) => (v === undefined ? [p] : [p, v])),
  op: j.op && { ...j.op, text: typeof j.op.text === 'function' ? j.op.text(1) : j.op.text },
})

const commit = (j: Job) =>
  tx(async () => {
    const r = await db.recs.get(j.key)
    if (!r) return
    await db.recs.put({ ...r, doc: patch(r.doc, j.ps), updatedAt: Date.now(), error: null })
    if (j.op) await track(r.uid, r.id, 'edit', j.op.text, j.op.key ?? newId(), 1)
    if (j.offline) await track(r.uid, r.id, 'local', 'Changes saved locally')
  })

/** Finishes any writes that the last page did not live long enough to complete. Run before the app starts. */
export async function recover() {
  for (const k of Object.keys(localStorage).filter((k) => k.startsWith(NOTE)).sort()) {
    try {
      const j = JSON.parse(localStorage.getItem(k)!)
      if (j.view) {
        const r = await db.recs.get(j.key)
        if (r && j.view.at > r.view.at) await db.recs.update(j.key, { view: j.view })
      } else await commit(j)
      localStorage.removeItem(k)
    } catch (e) {
      console.error('Could not recover a change', e) // kept for the next start
    }
  }
}

export const useEditor = create<Editor>((set, get) => ({
  key: null,
  status: 'loading',
  rec: null,
  doc: null,
  view: newView(''),
  from: null,

  open(uid, wid) {
    const key = recKey(uid, wid)
    let closed = false
    let sub: Subscription | undefined
    set({ key, status: 'loading', rec: null, doc: null, view: newView(wid), from: null })

    const load = async () => {
      const { token } = useApp.getState()
      let sessions = ((await getMeta<Session[]>(`sessions:${uid}`)) ?? []).filter((s) => s.workspaceId === wid)
      if (isOnline()) {
        try {
          const [s, list] = await Promise.all([
            call<Remote>('GET', `/workspaces/${wid}`, token),
            call<{ sessions: Session[] }>('GET', `/sessions?workspaceId=${wid}`, token),
          ])
          await receive(uid, s)
          sessions = list.sessions
        } catch (e) {
          if (e instanceof ApiError && e.status === 410) await dropRemote(uid, wid)
          // otherwise carry on with the local copy
        }
      }
      const r = await db.recs.get(key)
      if (closed) return
      if (!r) return set({ status: 'missing' })

      // resume whichever position is newest: ours, or the one another device left
      const me = getDevice().id
      const other = sessions.filter((s) => s.deviceId !== me).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0]
      let view = r.view
      let from: string | null = null
      if (other?.view && other.lastActiveAt > r.view.at) {
        const wide = innerWidth >= 1024
        view = { ...other.view, layout: r.view.layout, panel: wide ? other.view.panel : r.view.panel }
        from = other.deviceName
      }
      view = {
        ...view,
        page: `/w/${wid}`,
        at: Date.now(),
        selected: view.selected && r.doc.widgets[view.selected] ? view.selected : null,
        editing: view.editing && r.doc.widgets[view.editing.wid] ? view.editing : null,
      }
      set({ rec: r, doc: r.doc, view, from, status: 'ready' })
      await db.recs.update(key, { view })
      if (closed) return
      sessionSoon(key)
      announce(wid, view.selected)
      if (isDirty(r)) schedule(key)

      // anything that changes the stored record (sync, another tab) shows up here
      sub = liveQuery(() => db.recs.get(key)).subscribe(async () => {
        const now = await db.recs.get(key)
        if (closed) return
        if (!now) return set({ status: 'missing' })
        set({ rec: now, doc: patch(now.doc, unsaved(key)), status: 'ready' })
      })
    }
    load().catch((e) => {
      console.error(e)
      if (!closed) set({ status: 'missing' })
    })

    return () => {
      flushView()
      closed = true
      sub?.unsubscribe()
      announce(null, null)
      set({ key: null, status: 'loading', rec: null, doc: null })
    }
  },

  // every change goes through here: shown at once, written to IndexedDB at once, uploaded after a pause
  edit(ps, op) {
    const { key, doc, status } = get()
    if (!key || !doc || status !== 'ready') return
    const job = { key, ps, op, offline: !isOnline() }
    const id = `${Date.now()}.${String(seq++).padStart(6, '0')}.${newId()}`
    inflight.push(job)
    note(id, plain(job))
    set({ doc: patch(doc, ps), view: { ...get().view, at: Date.now() } }) // editing counts as activity
    clearTimeout(viewTimer)
    viewTimer = window.setTimeout(flushView, 200)
    commit(job)
      .then(() => {
        localStorage.removeItem(NOTE + id)
        schedule(key)
        sessionSoon(key)
      })
      .catch((e) => useApp.getState().toast(`Could not save on this device: ${e.message}`))
      .finally(() => inflight.splice(inflight.indexOf(job), 1))
  },

  look(v) {
    const { view, status, key } = get()
    if (!key || status !== 'ready') return
    const next = { ...view, ...v }
    // once another widget is selected, the old cursor must not pull the selection back on resume
    if (next.editing && next.editing.wid !== next.selected) next.editing = null
    if (same(next, view)) return
    set({ view: { ...next, at: Date.now() } })
    if (v.selected !== undefined) announce(key.split(':')[1]!, v.selected)
    clearTimeout(viewTimer)
    viewTimer = window.setTimeout(flushView, 200)
  },
}))

/** Writes cursor, selection and scroll to disk. */
export function flushView() {
  clearTimeout(viewTimer)
  const { key, view, status } = useEditor.getState()
  if (!key || status !== 'ready') return
  db.recs.update(key, { view }).then(() => {
    localStorage.removeItem(`${NOTE}view.${key}`)
    sessionSoon(key)
  })
}

addEventListener('pagehide', () => {
  const { key, view, status } = useEditor.getState()
  if (key && status === 'ready') note(`view.${key}`, { key, view })
  flushView()
})
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushView())
