import { Router } from 'express'
import { requireAuth } from '../auth.js'
import { Session } from '../models.js'
import { id, parse, sessionBody } from '../validate.js'

const r = Router()
r.use(requireAuth)

const out = (s) => ({
  workspaceId: s.workspaceId,
  deviceId: s.deviceId,
  deviceName: s.deviceName,
  deviceKind: s.deviceKind,
  lastActiveAt: new Date(s.lastActiveAt).getTime(),
  workflowStage: s.workflowStage,
  syncStatus: s.syncStatus,
  pending: s.pending,
  view: s.view,
})

r.get('/', async (req, res) => {
  const q = { userId: req.uid }
  if (req.query.workspaceId) q.workspaceId = parse(id, req.query.workspaceId)
  const rows = await Session.find(q).sort({ lastActiveAt: -1 }).limit(100).lean()
  res.json({ sessions: rows.map(out) })
})

// one row per user + device + workspace
r.put('/', async (req, res) => {
  const { workspaceId, deviceId, lastActiveAt, ...rest } = parse(sessionBody, req.body)
  await Session.findOneAndUpdate(
    { userId: req.uid, deviceId, workspaceId },
    { $set: { ...rest, lastActiveAt: new Date(lastActiveAt) } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  )
  res.json({ ok: true })
})

r.delete('/:deviceId', async (req, res) => {
  await Session.deleteMany({ userId: req.uid, deviceId: parse(id, req.params.deviceId) })
  res.json({ ok: true })
})

export default r
