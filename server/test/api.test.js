// Black-box API tests against a real MongoDB (downloaded on first run).
// Set API_URL to run them against a server that is already running.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { io } from 'socket.io-client'

let base = process.env.API_URL
let stop = async () => {}

before(
  async () => {
    if (base) return
    const { MongoMemoryServer } = await import('mongodb-memory-server-core')
    const mongo = await MongoMemoryServer.create()
    process.env.JWT_SECRET = 'test-secret-only-for-tests'
    const { default: mongoose } = await import('mongoose')
    const { createApp } = await import('../src/app.js')
    await mongoose.connect(mongo.getUri('statesync-test'))
    const s = createApp()
    await new Promise((r) => s.listen(0, r))
    base = `http://127.0.0.1:${s.address().port}`
    stop = async () => {
      s.closeAllConnections()
      s.close()
      await mongoose.disconnect()
      await mongo.stop()
    }
  },
  { timeout: 600_000 },
)
after(() => stop())

async function call(method, path, token, body) {
  const r = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  })
  return { status: r.status, body: await r.json() }
}

const tag = Date.now().toString(36)
const wid = `ws-${tag}`
const note = (text) => ({ id: 'w1', type: 'text', title: 'Brief', color: 'blue', pos: [16, 16], size: [320, 240], data: { text } })
const doc = (widgets = {}) => ({ title: 'Launch plan', stage: 'plan', widgets })
const push = (baseVersion, d, pushId, ops = []) => ({ baseVersion, doc: d, pushId, deviceId: 'dev-a', deviceName: 'Laptop A', ops })

let token
let other

test('register, login and protected routes', async () => {
  const email = `a-${tag}@example.com`
  const reg = await call('POST', '/auth/register', null, { name: 'Asha', email, password: 'password-1' })
  assert.equal(reg.status, 201)
  assert.equal(reg.body.user.passwordHash, undefined)
  token = reg.body.token
  assert.equal((await call('POST', '/auth/register', null, { name: 'Asha', email, password: 'password-1' })).status, 409)
  assert.equal((await call('POST', '/auth/login', null, { email, password: 'wrong' })).status, 401)
  assert.equal((await call('POST', '/auth/login', null, { email: email.toUpperCase(), password: 'password-1' })).status, 200)
  assert.equal((await call('GET', '/auth/me')).status, 401)
  assert.equal((await call('GET', '/auth/me', token)).body.user.email, email)
  const b = await call('POST', '/auth/register', null, { name: 'Ben', email: `b-${tag}@example.com`, password: 'password-2' })
  other = b.body.token
})

test('create, version check, idempotent log and realtime event', async () => {
  const sock = io(base, { auth: { token }, transports: ['websocket'] })
  await new Promise((ok, no) => (sock.on('connect', ok), sock.on('connect_error', no)))
  const seen = new Promise((ok) => sock.once('workspace:updated', ok))

  const made = await call('PUT', `/workspaces/${wid}`, token, push(0, doc(), 'p1', [{ id: `o1-${tag}`, text: 'Workspace created', at: Date.now() }]))
  assert.equal(made.status, 200)
  assert.equal(made.body.version, 1)
  assert.deepEqual(made.body.doc.widgets, {})
  assert.equal((await seen).id, wid)
  sock.close()

  const op = { id: `o2-${tag}`, text: 'Added Text widget', at: Date.now() }
  const two = await call('PUT', `/workspaces/${wid}`, token, push(1, doc({ w1: note('hello') }), 'p2', [op]))
  assert.equal(two.body.version, 2)

  const stale = await call('PUT', `/workspaces/${wid}`, token, push(1, doc({ w1: note('stale') }), 'p3'))
  assert.equal(stale.status, 409)
  assert.equal(stale.body.current.version, 2)
  assert.equal(stale.body.current.doc.widgets.w1.data.text, 'hello')
  assert.deepEqual(stale.body.current.lastPush['dev-a'], { id: 'p2', version: 2 })

  await call('PUT', `/workspaces/${wid}`, token, push(2, doc({ w1: note('hello again') }), 'p4', [op]))
  const log = await call('GET', `/workspaces/${wid}/log`, token)
  assert.equal(log.body.entries.filter((e) => e.id === op.id).length, 1)
})

test('other users cannot read or overwrite a workspace', async () => {
  assert.equal((await call('GET', `/workspaces/${wid}`, other)).status, 404)
  assert.equal((await call('PUT', `/workspaces/${wid}`, other, push(3, doc(), 'x1'))).status, 404)
  assert.equal((await call('PUT', `/workspaces/${wid}`, other, push(0, doc(), 'x2'))).status, 404)
})

test('rejects malformed state', async () => {
  const bad = doc({ w1: { ...note('x'), data: { 'a.b': 1 } } })
  assert.equal((await call('PUT', `/workspaces/${wid}`, token, push(3, bad, 'p5'))).status, 400)
  assert.equal((await call('PUT', `/workspaces/${wid}`, token, push(3, { ...doc(), stage: 'nope' }, 'p6'))).status, 400)
})

test('device sessions are upserted', async () => {
  const s = {
    workspaceId: wid, deviceId: 'dev-a', deviceName: 'Laptop A', deviceKind: 'desktop', lastActiveAt: Date.now(),
    workflowStage: 'review', syncStatus: 'synced', pending: 0,
    view: { page: `/w/${wid}`, selected: 'w1', editing: null, scroll: [0, 120], panel: 'sync', layout: 'auto', at: Date.now() },
  }
  assert.equal((await call('PUT', '/sessions', token, s)).status, 200)
  await call('PUT', '/sessions', token, { ...s, workflowStage: 'ship' })
  const list = await call('GET', `/sessions?workspaceId=${wid}`, token)
  assert.equal(list.body.sessions.length, 1)
  assert.equal(list.body.sessions[0].workflowStage, 'ship')
  assert.deepEqual(list.body.sessions[0].view.scroll, [0, 120])
})

test('deleted workspaces stay deleted', async () => {
  assert.equal((await call('DELETE', `/workspaces/${wid}`, token)).status, 200)
  assert.equal((await call('GET', `/workspaces/${wid}`, token)).status, 410)
  assert.equal((await call('PUT', `/workspaces/${wid}`, token, push(3, doc(), 'p7'))).status, 410)
  assert.ok((await call('GET', '/workspaces', token)).body.deleted.includes(wid))
})
