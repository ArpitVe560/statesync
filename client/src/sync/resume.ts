import { db, getMeta } from '../lib/db'
import { getDevice } from '../lib/device'
import type { Rec, Session } from '../lib/types'

export type Resume = { rec: Rec; at: number; from: Session | null }

/** The most recent place this person was working, on this device or another. */
export async function findResume(uid: string): Promise<Resume | null> {
  const recs = await db.recs.where('uid').equals(uid).toArray()
  const sessions = (await getMeta<Session[]>(`sessions:${uid}`)) ?? []
  const me = getDevice().id
  let best: Resume | null = null
  for (const rec of recs) {
    if (rec.gone) continue
    const other = sessions.filter((s) => s.workspaceId === rec.id && s.deviceId !== me).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0]
    const from = other && other.lastActiveAt > rec.view.at ? other : null
    const at = from ? from.lastActiveAt : rec.view.at
    if (at && (!best || at > best.at)) best = { rec, at, from }
  }
  return best
}
