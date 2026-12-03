import Dexie, { type Table } from 'dexie'
import type { Entry, Rec } from './types'

/** Everything the app needs to work offline. Shared by tabs and the service worker. */
export const db = new Dexie('statesync') as Dexie & {
  recs: Table<Rec, string>
  log: Table<Entry, string>
  meta: Table<{ k: string; v: any }, string>
}

db.version(1).stores({
  recs: 'key, uid',
  log: 'id, [uid+wid], [uid+pending], at',
  meta: 'k',
})

export const getMeta = async <T>(k: string) => (await db.meta.get(k))?.v as T | undefined
export const setMeta = (k: string, v: unknown) => db.meta.put({ k, v })
export const recKey = (uid: string, id: string) => `${uid}:${id}`

export const pendingOps = (uid: string, wid?: string) =>
  db.log
    .where('[uid+pending]')
    .equals([uid, 1])
    .filter((e) => wid === undefined || e.wid === wid)
    .sortBy('at')
