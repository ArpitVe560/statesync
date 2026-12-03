// Sync logic with no UI in it, so open tabs and the service worker run the same code.
import { ApiError, NetError, call } from '../lib/api'
import { db, getMeta, pendingOps, recKey, setMeta } from '../lib/db'
import { EMPTY, merge, same, type Pick } from '../lib/merge'
import type { Auth, Device, Doc, EntryKind, Rec, Remote, View } from '../lib/types'
import { newId, plural } from '../lib/util'

export type Result = 'synced' | 'clean' | 'conflict' | 'gone' | 'offline' | 'auth' | 'paused' | 'retry' | 'error'

const chains = new Map<string, Promise<unknown>>()

/** One sync step per workspace at a time, across tabs and the service worker. */
export function lock<T>(key: string, fn: () => PromiseLike<T>): Promise<T> {
  // Web Locks need https or localhost; plain-http LAN testing falls back to a per-page queue
  const locks = globalThis.navigator?.locks
  if (locks) return locks.request(`statesync:${key}`, fn) as Promise<T>
  const p = (chains.get(key) ?? Promise.resolve()).then(fn)
  chains.set(key, p.catch(() => {}))
  return p
}

/** All tables, so any helper can be called inside. */
export const tx = <T>(fn: () => Promise<T>) => db.transaction('rw', db.recs, db.log, db.meta, fn)

const MERGE_WINDOW = 90_000

/** Adds a timeline entry. Repeats of the same key within a short window collapse into one. */
export async function track(uid: string, wid: string, kind: EntryKind, text: string | ((n: number) => string), key: string = kind, pending: 0 | 1 = 0) {
  const now = Date.now()
  const near = await db.log
    .where('[uid+wid]')
    .equals([uid, wid])
    .filter((e) => e.key === key && e.pending === pending && now - e.at < MERGE_WINDOW)
    .sortBy('at')
  const old = near.at(-1)
  const n = (old?.n ?? 0) + 1
  const device = (await getMeta<Device>('device'))?.name ?? 'This device'
  // ponytail: history is never pruned; trim old synced entries if a workspace ever gets slow
  await db.log.put({ id: old?.id ?? newId(), uid, wid, kind, key, pending, n, device, at: now, text: typeof text === 'function' ? text(n) : text })
}

export const newView = (wid: string): View => ({ page: `/w/${wid}`, selected: null, editing: null, scroll: [0, 0], panel: null, layout: 'auto', at: 0 })

const newRec = (uid: string, id: string, doc: Doc): Rec => ({
  key: recKey(uid, id), uid, id, doc, base: null, version: 0, view: newView(id), updatedAt: Date.now(), conflict: null, sent: null, gone: false, error: null,
})

export const isDirty = (r: Rec) => !r.base || !same(r.doc, r.base)

/** Folds the server's copy into the local one. Pure, so it is easy to test. */
export function reconcile(r: Rec, s: Remote, deviceId: string): { rec: Rec; event?: 'conflict' | 'merged' | 'updated' } {
  let rec = r
  const ack = s.lastPush?.[deviceId]
  // our upload did arrive, only the reply got lost
  if (rec.sent && ack?.id === rec.sent.id) rec = { ...rec, base: rec.sent.doc, version: ack.version, sent: null }
  if (s.version <= rec.version) return { rec }
  const m = merge(rec.base ?? EMPTY, rec.doc, s.doc)
  // keep both: ours stays in `doc`, theirs waits in `conflict`
  if (m.clashes.length) return { rec: { ...rec, conflict: s, sent: null }, event: 'conflict' }
  const mine = !!rec.base && !same(rec.doc, rec.base)
  return {
    rec: { ...rec, doc: m.doc, base: s.doc, version: s.version, conflict: null, sent: null, gone: false, updatedAt: Date.parse(s.updatedAt) },
    event: mine ? 'merged' : 'updated',
  }
}

async function apply(uid: string, s: Remote) {
  const key = recKey(uid, s.id)
  await tx(async () => {
    const cur = await db.recs.get(key)
    if (!cur) return void (await db.recs.put({ ...newRec(uid, s.id, s.doc), base: s.doc, version: s.version, updatedAt: Date.parse(s.updatedAt) }))
    const dev = await getMeta<Device>('device')
    const { rec, event } = reconcile(cur, s, dev?.id ?? '')
    if (rec === cur) return
    await db.recs.put(rec)
    const other = s.lastDevice?.id !== dev?.id
    const from = other ? (s.lastDevice?.name ?? 'another device') : 'another tab'
    if (event === 'conflict' && !cur.conflict) await track(uid, s.id, 'conflict', `Conflict with changes from ${from}`)
    else if (event === 'merged') await track(uid, s.id, 'remote', `Merged changes from ${from}`)
    else if (event === 'updated' && other) await track(uid, s.id, 'remote', `Received changes from ${from}`, `remote:${s.lastDevice?.id}`)
  })
}

export const receive = (uid: string, s: Remote) => lock(recKey(uid, s.id), () => apply(uid, s))

async function forget(r: Rec) {
  await db.recs.delete(r.key)
  await db.log.where('[uid+wid]').equals([r.uid, r.id]).delete()
}

/** Removes a workspace deleted elsewhere, unless this device still has changes to it. */
const markDeleted = (key: string) =>
  tx(async () => {
    const r = await db.recs.get(key)
    if (!r || r.gone) return
    if (!isDirty(r) && !r.conflict) return forget(r)
    await db.recs.update(key, { gone: true, sent: null, conflict: null })
    await track(r.uid, r.id, 'conflict', 'Deleted on another device. Your changes are kept here.')
  })

export const dropRemote = (uid: string, id: string) => lock(recKey(uid, id), () => markDeleted(recKey(uid, id)))
export const removeLocal = (key: string) => lock(key, () => tx(async () => {
  const r = await db.recs.get(key)
  if (r) await forget(r)
}))

/** Uploads one workspace if it has changes. */
export function syncOne(key: string): Promise<Result> {
  return lock(key, async (): Promise<Result> => {
    let sentSomething = false
    for (let turn = 0; turn < 4; turn++) {
      const auth = await getMeta<Auth>('auth')
      const dev = await getMeta<Device>('device')
      if (!auth || !dev) return 'auth'
      if (await getMeta<boolean>('paused')) return 'paused'
      const [r, ops] = await tx(async () => {
        const r = await db.recs.get(key)
        return [r, r ? await pendingOps(r.uid, r.id) : []] as const
      })
      if (!r || r.uid !== auth.uid) return 'clean'
      if (r.gone) return 'gone'
      if (r.conflict) return 'conflict'
      if (!isDirty(r)) {
        if (ops.length) await db.log.bulkUpdate(ops.map((o) => ({ key: o.id, changes: { pending: 0 as const } })))
        return sentSomething ? 'synced' : 'clean'
      }

      // an unanswered upload is repeated as it was, so the server can tell it apart from a new one
      const retry = !!r.sent
      const sent = r.sent ?? { id: newId(), doc: r.doc }
      if (!retry) await db.recs.update(key, { sent })
      const carried = retry ? [] : ops.slice(-500)
      try {
        const s = await call<Remote>('PUT', `/workspaces/${r.id}`, auth.token, {
          baseVersion: r.version, doc: sent.doc, pushId: sent.id, deviceId: dev.id, deviceName: dev.name,
          ops: carried.map(({ id, text, at }) => ({ id, text, at })),
        })
        await tx(async () => {
          await db.recs.update(key, { base: sent.doc, version: s.version, sent: null, error: null })
          // an entry that changed during the upload (more typing) stays queued
          for (const o of carried) await db.log.where('id').equals(o.id).filter((e) => e.at === o.at).modify({ pending: 0 })
          await track(auth.uid, r.id, 'sync', 'Changes synchronized')
          await setMeta('lastSync', Date.now())
        })
        sentSomething = true
        if (!retry) return 'synced'
      } catch (e) {
        if (e instanceof NetError) return 'offline'
        if (!(e instanceof ApiError)) throw e
        if (e.status === 409 && e.body?.current) {
          await apply(auth.uid, e.body.current)
          continue
        }
        if (e.status === 404 || e.status === 410) {
          await markDeleted(key)
          return 'gone'
        }
        if (e.status === 401) return 'auth'
        if (e.status === 429 || e.status >= 500) return 'retry'
        await db.recs.update(key, { error: e.message, sent: null })
        return 'error'
      }
    }
    return 'retry'
  })
}

/** Uploads everything waiting. Also what the service worker runs on background sync. */
export async function flush(): Promise<Result[]> {
  const auth = await getMeta<Auth>('auth')
  if (!auth) return []
  const out: Result[] = []
  for (const r of await db.recs.where('uid').equals(auth.uid).toArray()) out.push(await syncOne(r.key))
  return out
}

/** Downloads whatever changed on the server since we last looked. */
export async function pull(auth: Auth) {
  const list = await call<{ items: { id: string; version: number }[]; deleted: string[] }>('GET', '/workspaces', auth.token)
  for (const it of list.items) {
    const r = await db.recs.get(recKey(auth.uid, it.id))
    if (r && !r.gone && (r.conflict?.version ?? r.version) >= it.version) continue
    await receive(auth.uid, await call<Remote>('GET', `/workspaces/${it.id}`, auth.token))
  }
  for (const id of list.deleted) await dropRemote(auth.uid, id)
}

export async function createWorkspace(uid: string, title: string) {
  const id = newId()
  await tx(async () => {
    await db.recs.add(newRec(uid, id, { ...EMPTY, title }))
    await track(uid, id, 'create', 'Workspace created', 'create', 1)
  })
  return id
}

/** Applies the user's choices. `seen` guards against the other side moving while they decided. */
export const resolve = (key: string, picks: Record<string, Pick>, seen: number) =>
  lock(key, () =>
    tx(async () => {
      const r = await db.recs.get(key)
      if (!r?.conflict) return
      if (r.conflict.version !== seen) throw new Error('The other version changed while you were deciding. Check the differences again.')
      const m = merge(r.base ?? EMPTY, r.doc, r.conflict.doc, picks)
      if (m.clashes.some((c) => !picks[c.key])) throw new Error('Choose a version for every difference first.')
      await db.recs.put({ ...r, doc: m.doc, base: r.conflict.doc, version: r.conflict.version, conflict: null, sent: null, updatedAt: Date.now() })
      await track(r.uid, r.id, 'resolve', `Conflict resolved (${plural(m.clashes.length, 'choice')})`, `resolve:${newId()}`, 1)
    }),
  )

/**
 * Saves this device's version as a separate workspace. Used to keep both sides of a conflict,
 * or to rescue changes to a workspace deleted elsewhere. Returns the new id.
 */
export const copyAsNew = (key: string) =>
  lock(key, () =>
    tx(async () => {
      const r = await db.recs.get(key)
      if (!r) throw new Error('Workspace not found')
      const id = newId()
      const doc = { ...r.doc, title: `${r.doc.title || 'Untitled'} (my copy)`.slice(0, 120) }
      await db.recs.put({ ...newRec(r.uid, id, doc), view: { ...r.view, page: `/w/${id}` } })
      await db.log.where('[uid+wid]').equals([r.uid, r.id]).filter((e) => e.pending === 1).modify({ wid: id })
      if (r.conflict) await db.recs.put({ ...r, doc: r.conflict.doc, base: r.conflict.doc, version: r.conflict.version, conflict: null, sent: null })
      else await forget(r)
      await track(r.uid, id, 'create', 'Saved your version as a separate workspace', 'create', 1)
      return id
    }),
  )
