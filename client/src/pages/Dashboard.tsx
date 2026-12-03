import { useLiveQuery } from 'dexie-react-hooks'
import { GitMerge, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SyncStatus } from '../components/sync'
import { Badge, Button, buttonClass, Confirm, DeviceIcon, Empty, Field, Modal } from '../components/ui'
import { call } from '../lib/api'
import { db, getMeta, pendingOps, recKey } from '../lib/db'
import { getDevice } from '../lib/device'
import type { Rec, Session } from '../lib/types'
import { ago, plural } from '../lib/util'
import { COLORS, stageName } from '../lib/widgets'
import { useApp } from '../store/app'
import { createWorkspace, isDirty, removeLocal } from '../sync/core'
import { fullSync, isOnline, schedule, useNet } from '../sync/engine'
import { findResume } from '../sync/resume'

/** A thumbnail of the real widget layout. */
function MiniMap({ rec }: { rec: Rec }) {
  const ws = Object.values(rec.doc.widgets)
  const w = Math.max(960, ...ws.map((x) => x.pos[0] + x.size[0]))
  const h = Math.max(600, ...ws.map((x) => x.pos[1] + x.size[1]))
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMinYMin meet" aria-hidden className="h-12 w-[4.5rem] shrink-0 rounded-md border border-line bg-sunken">
      {ws.map((x) => (
        <rect key={x.id} x={x.pos[0]} y={x.pos[1]} width={x.size[0]} height={x.size[1]} rx="24" fill={COLORS[x.color]} opacity="0.75" />
      ))}
    </svg>
  )
}

function State({ rec, pending }: { rec: Rec; pending: number }) {
  if (rec.gone) return <Badge tone="bad">Deleted elsewhere</Badge>
  if (rec.conflict) return <Badge tone="bad">Conflict</Badge>
  if (pending || isDirty(rec)) return <Badge tone="warn">{pending ? `${pending} waiting` : 'Waiting'}</Badge>
  return <Badge tone="ok">Synced</Badge>
}

function NewWorkspace({ open, onClose }: { open: boolean; onClose: () => void }) {
  const uid = useApp((s) => s.user!.id)
  const navigate = useNavigate()
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const name = String(new FormData(e.currentTarget).get('name')).trim()
    const id = await createWorkspace(uid, name || 'Untitled workspace')
    schedule(recKey(uid, id), 0)
    navigate(`/w/${id}`)
  }
  return (
    <Modal open={open} onClose={onClose} title="New workspace">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" name="name" placeholder="Quarterly plan" maxLength={120} autoFocus />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="primary">Create workspace</Button>
        </div>
      </form>
    </Modal>
  )
}

export default function Dashboard() {
  const user = useApp((s) => s.user!)
  const token = useApp((s) => s.token)
  const net = useNet()
  const online = isOnline(net)
  const me = getDevice()
  const recs = useLiveQuery(async () => (await db.recs.where('uid').equals(user.id).toArray()).sort((a, b) => b.updatedAt - a.updatedAt), [user.id])
  const ops = useLiveQuery(() => pendingOps(user.id), [user.id], [])
  const sessions = useLiveQuery(() => getMeta<Session[]>(`sessions:${user.id}`), [user.id]) ?? []
  const work = useLiveQuery(() => findResume(user.id), [user.id])
  const [creating, setCreating] = useState(false)
  const [doomed, setDoomed] = useState<Rec | null>(null)
  useEffect(() => void fullSync(), [])

  const loading = !recs || (!recs.length && net.busy > 0)
  const conflicted = recs?.filter((r) => r.conflict) ?? []
  const names = new Map(recs?.map((r) => [r.id, r.doc.title || 'Untitled workspace']))
  const hour = new Date().getHours()

  async function destroy(r: Rec) {
    if (r.version > 0 && !r.gone) {
      if (!online) throw new Error('Reconnect to delete a workspace that other devices can see.')
      await call('DELETE', `/workspaces/${r.id}`, token)
    }
    await removeLocal(r.key)
    await fullSync()
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {user.name.split(' ')[0]}</h1>
          <p className="mt-1 text-mute">{new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <Button look="primary" size="lg" onClick={() => setCreating(true)}>
          <Plus className="size-4" /> New workspace
        </Button>
      </div>

      {conflicted.length > 0 && (
        <Link to="/conflicts" className="mt-6 flex items-center gap-3 rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm">
          <GitMerge className="size-4 text-bad" />
          <span className="flex-1"><strong>{plural(conflicted.length, 'workspace needs', 'workspaces need')}</strong> your decision before syncing.</span>
          <span className="font-semibold">Review</span>
        </Link>
      )}

      {work && (
        <section className="panel mt-6 flex flex-wrap items-center gap-4 border-l-4 border-l-accent p-4">
          <MiniMap rec={work.rec} />
          <div className="min-w-48 flex-1">
            <h2 className="text-lg font-semibold break-words">Continue “{work.rec.doc.title || 'Untitled workspace'}”</h2>
            <p className="text-sm text-mute">
              {stageName(work.rec.doc.stage)} stage, last active {ago(work.at)} on {work.from?.deviceName ?? 'this device'}
            </p>
          </div>
          <Link to={`/w/${work.rec.id}`} className={buttonClass('primary')}>Resume work</Link>
        </section>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section>
          <h2 className="mb-3 text-lg font-semibold">Recent workspaces</h2>
          {loading ? (
            <div aria-label="Loading workspaces" className="space-y-2">
              {[0, 1, 2].map((i) => <div key={i} className="h-[4.5rem] animate-pulse rounded-xl bg-sunken" />)}
            </div>
          ) : !recs.length ? (
            <Empty title="No workspaces yet" action={<Button look="primary" onClick={() => setCreating(true)}>Create your first workspace</Button>}>
              A workspace is a canvas of text, notes, tasks, charts and calculations.
            </Empty>
          ) : (
            <ul className="panel divide-y divide-line overflow-hidden">
              {recs.map((r) => (
                <li key={r.key} className="flex items-center gap-3 p-3 transition hover:bg-sunken/50">
                  <Link to={`/w/${r.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <MiniMap rec={r} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{r.doc.title || 'Untitled workspace'}</span>
                      <span className="flex flex-wrap gap-x-3 text-[13px] text-mute">
                        <span>{stageName(r.doc.stage)} stage</span>
                        <span>{plural(Object.keys(r.doc.widgets).length, 'widget')}</span>
                        <span>edited {ago(r.updatedAt)}</span>
                      </span>
                    </span>
                  </Link>
                  <State rec={r} pending={ops.filter((o) => o.wid === r.id).length} />
                  <Button look="ghost" size="sm" aria-label={`Delete ${r.doc.title}`} onClick={() => setDoomed(r)}>
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-6">
          <div className="panel p-4"><SyncStatus /></div>
          <section className="panel p-4 text-sm">
            <h2 className="mb-2 text-base font-semibold">Device information</h2>
            <div className="flex items-center gap-3">
              <DeviceIcon kind={me.kind} className="size-8" />
              <div className="min-w-0">
                <p className="truncate font-medium">{me.name}</p>
                <p className="text-mute">{me.kind}, screen {screen.width} × {screen.height}</p>
              </div>
            </div>
            <Link to="/settings" className="mt-3 inline-block font-medium text-accent">Rename this device</Link>
          </section>
          <section className="panel p-4 text-sm">
            <h2 className="mb-2 text-base font-semibold">Last active sessions</h2>
            {!sessions.length && <p className="text-mute">Sessions appear after you open a workspace.</p>}
            <ul className="divide-y divide-line">
              {sessions.slice(0, 6).map((s) => (
                <li key={`${s.deviceId}${s.workspaceId}`}>
                  <Link to={`/w/${s.workspaceId}`} className="flex gap-2.5 py-2 hover:opacity-80">
                    <DeviceIcon kind={s.deviceKind} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{names.get(s.workspaceId) ?? 'Workspace'}</span>
                      <span className="block text-xs text-mute">{s.deviceId === me.id ? 'This device' : s.deviceName}, {stageName(s.workflowStage)} stage, {ago(s.lastActiveAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <NewWorkspace open={creating} onClose={() => setCreating(false)} />
      <Confirm
        open={!!doomed}
        onClose={() => setDoomed(null)}
        title={`Delete “${doomed?.doc.title || 'Untitled workspace'}”?`}
        body={doomed?.version ? 'It is removed from all your devices. This cannot be undone.' : 'It only exists on this device. This cannot be undone.'}
        yes="Delete workspace"
        onYes={() => destroy(doomed!)}
      />
    </>
  )
}
