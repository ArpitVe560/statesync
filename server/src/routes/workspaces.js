import { Router } from 'express'
import { requireAuth } from '../auth.js'
import { fail } from '../errors.js'
import { ChangeLog, Session, Workspace } from '../models.js'
import { room } from '../socket.js'
import { id, parse, pushBody } from '../validate.js'

const r = Router()
r.use(requireAuth)

const out = (w) => ({
  id: w._id,
  doc: { title: w.title, stage: w.state.stage, widgets: w.state.widgets },
  version: w.version,
  updatedAt: w.updatedAt,
  lastPush: w.lastPush ?? {},
  lastDevice: w.lastDevice,
})

async function own(req) {
  const wid = parse(id, req.params.id)
  const w = await Workspace.findOne({ _id: wid, ownerId: req.uid })
  if (!w) throw fail(404, 'Workspace not found')
  if (w.deletedAt) throw fail(410, 'This workspace was deleted')
  return w
}

r.get('/', async (req, res) => {
  const all = await Workspace.find({ ownerId: req.uid }).select('version deletedAt').sort({ updatedAt: -1 }).lean()
  res.json({
    items: all.filter((w) => !w.deletedAt).map((w) => ({ id: w._id, version: w.version })),
    deleted: all.filter((w) => w.deletedAt).map((w) => w._id),
  })
})

r.get('/:id', async (req, res) => res.json(out(await own(req))))

// Optimistic concurrency: a push only lands if the sender saw the latest version.
// Otherwise it gets the server copy back (409) and merges on the device. Nothing is overwritten.
r.put('/:id', async (req, res) => {
  const wid = parse(id, req.params.id)
  const b = parse(pushBody, req.body)
  const { title, stage, widgets } = b.doc
  const state = { stage, widgets }
  const dev = { id: b.deviceId, name: b.deviceName }
  const version = b.baseVersion + 1
  const ack = { id: b.pushId, version }
  let w = null

  if (b.baseVersion === 0) {
    try {
      w = await Workspace.create({ _id: wid, ownerId: req.uid, title, state, version, lastDevice: dev, lastPush: { [dev.id]: ack } })
    } catch (e) {
      if (e.code !== 11000) throw e
    }
  } else {
    // single atomic update: the version in the filter is the lock
    w = await Workspace.findOneAndUpdate(
      { _id: wid, ownerId: req.uid, deletedAt: null, version: b.baseVersion },
      { $set: { title, state, lastDevice: dev, [`lastPush.${dev.id}`]: ack }, $inc: { version: 1 } },
      { returnDocument: 'after', runValidators: true },
    )
  }

  if (!w) {
    const cur = await Workspace.findOne({ _id: wid, ownerId: req.uid })
    if (!cur) throw fail(404, 'Workspace not found')
    if (cur.deletedAt) throw fail(410, 'This workspace was deleted')
    return res.status(409).json({ error: 'The server has a newer version', current: out(cur) })
  }

  if (b.ops.length) {
    await ChangeLog.bulkWrite(
      b.ops.map((o) => ({
        updateOne: {
          filter: { _id: `${req.uid}:${o.id}` },
          update: {
            $set: {
              userId: req.uid,
              workspaceId: wid,
              deviceId: dev.id,
              deviceName: dev.name,
              operation: o.text,
              version: w.version,
              timestamp: new Date(o.at),
            },
          },
          upsert: true,
        },
      })),
    )
  }

  const body = out(w)
  req.app.get('io')?.to(room(req.uid)).emit('workspace:updated', body)
  res.json(body)
})

r.delete('/:id', async (req, res) => {
  const wid = parse(id, req.params.id)
  const w = await Workspace.findOneAndUpdate(
    { _id: wid, ownerId: req.uid, deletedAt: null },
    { $set: { deletedAt: new Date() }, $inc: { version: 1 } },
    { returnDocument: 'after' },
  )
  if (!w) throw fail(404, 'Workspace not found')
  await Session.deleteMany({ userId: req.uid, workspaceId: wid })
  req.app.get('io')?.to(room(req.uid)).emit('workspace:deleted', { id: wid })
  res.json({ ok: true })
})

r.get('/:id/log', async (req, res) => {
  const w = await own(req)
  const rows = await ChangeLog.find({ userId: req.uid, workspaceId: w._id }).sort({ timestamp: -1 }).limit(100).lean()
  res.json({
    entries: rows.map((c) => ({
      id: c._id.slice(c._id.indexOf(':') + 1),
      text: c.operation,
      version: c.version,
      at: new Date(c.timestamp).getTime(),
      deviceId: c.deviceId,
      device: c.deviceName,
    })),
  })
})

export default r
