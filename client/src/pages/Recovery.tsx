import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { pendingLabel, SyncPill } from '../components/sync'
import { Button, buttonClass, DeviceIcon, Empty, Logo, Spinner } from '../components/ui'
import { pendingOps } from '../lib/db'
import { getDevice } from '../lib/device'
import type { Rec, View } from '../lib/types'
import { ago, clock, cx, plural, stamp } from '../lib/util'
import { KINDS, STAGES } from '../lib/widgets'
import { useApp } from '../store/app'
import { isDirty } from '../sync/core'
import { fullSync } from '../sync/engine'
import { findResume } from '../sync/resume'

/** Half-finished input that was captured: drafts and calculations that were never confirmed. */
const drafts = (r: Rec) =>
  Object.values(r.doc.widgets).flatMap((w) => {
    if (w.type === 'tasks' && w.data.draft) return [`Unfinished task in “${w.title}”: ${w.data.draft}`]
    if (w.type === 'calc' && w.data.expr) return [`Calculation in “${w.title}”: ${w.data.expr}`]
    return []
  })

function whereYouWere(r: Rec, v: View) {
  const w = v.editing ? r.doc.widgets[v.editing.wid] : v.selected ? r.doc.widgets[v.selected] : undefined
  if (!w) return 'Looking at the canvas'
  return v.editing ? `Typing in “${w.title}” (${KINDS[w.type].name.toLowerCase()})` : `“${w.title}” selected`
}

export default function Recovery() {
  const user = useApp((s) => s.user!)
  const navigate = useNavigate()
  const work = useLiveQuery(() => findResume(user.id), [user.id])
  const ops = useLiveQuery(() => pendingOps(user.id), [user.id], [])
  useEffect(() => void fullSync(), [])

  const head = (
    <header className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4">
      <Logo />
      <SyncPill onClick={() => navigate('/settings')} />
    </header>
  )
  if (work === undefined) return <div className="flex h-full items-center justify-center"><Spinner /></div>
  if (!work) {
    return (
      <div>
        {head}
        <div className="mx-auto max-w-2xl px-4">
          <Empty title="Nothing to resume yet" action={<Link to="/app" className={buttonClass('primary')}>Go to your dashboard</Link>}>
            Open a workspace and your place in it will be kept here.
          </Empty>
        </div>
      </div>
    )
  }

  const { rec, at, from } = work
  const view = from?.view ?? rec.view
  const mine = ops.filter((o) => o.wid === rec.id)
  const unsynced = mine.length > 0 || isDirty(rec)
  const stage = rec.doc.stage
  const idx = STAGES.findIndex((s) => s.id === stage)
  const half = drafts(rec)
  const me = getDevice()
  const row = 'grid gap-1 py-3 sm:grid-cols-[11rem_1fr]'

  return (
    <div className="h-full overflow-y-auto pb-10">
      {head}
      <div className="mx-auto max-w-2xl px-4 pt-4">
        <h1 className="text-3xl font-semibold sm:text-4xl">Welcome back, {user.name.split(' ')[0]}.</h1>
        <p className="mt-2 text-lg text-mute">You have unfinished work.</p>

        <section className="panel mt-6 p-5 shadow-sm">
          <h2 className="text-xl font-semibold">{rec.doc.title || 'Untitled workspace'}</h2>
          <ol aria-label="Last workflow stage" className="mt-4 grid grid-cols-4 gap-1.5">
            {STAGES.map((s, i) => (
              <li key={s.id} aria-current={s.id === stage ? 'step' : undefined} className={cx('border-t-4 pt-1.5 text-[13px]', i <= idx ? 'border-accent' : 'border-line', s.id === stage ? 'font-bold' : 'text-mute')}>
                {s.name}
              </li>
            ))}
          </ol>
          <dl className="mt-4 divide-y divide-line text-sm">
            <div className={row}>
              <dt className="text-mute">Last active</dt>
              <dd>{ago(at)} <span className="text-mute">({stamp(at)})</span></dd>
            </div>
            <div className={row}>
              <dt className="text-mute">Device</dt>
              <dd className="flex items-center gap-2"><DeviceIcon kind={from?.deviceKind ?? me.kind} />{from?.deviceName ?? `${me.name} (this one)`}</dd>
            </div>
            <div className={row}>
              <dt className="text-mute">You were</dt>
              <dd>{whereYouWere(rec, view)}</dd>
            </div>
            <div className={row}>
              <dt className="text-mute">Unsaved changes</dt>
              <dd>
                {rec.conflict ? <span className="font-medium text-bad">Conflicting changes need your decision</span> : unsynced ? 'Saved on this device, not yet uploaded' : half.length ? 'Nothing waiting to upload. Still unfinished:' : 'None'}
                {half.map((d) => <span key={d} className="block text-mute">{d}</span>)}
              </dd>
            </div>
            <div className={row}>
              <dt className="text-mute">Pending sync operations</dt>
              <dd>
                <span data-testid="pending-ops">{ops.length}</span> <span className="text-mute">{pendingLabel(ops.length)}</span>
                {ops.length > 0 && (
                  <ul className="mt-1 max-h-28 overflow-y-auto text-[13px] text-mute">
                    {ops.map((o) => <li key={o.id}>{clock(o.at)} {o.text}</li>)}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button look="primary" size="lg" autoFocus onClick={() => navigate(`/w/${rec.id}`)}>Resume work</Button>
            {rec.conflict && <Link to={`/conflicts/${rec.id}`} className={buttonClass('line', 'lg')}>Resolve conflicts</Link>}
            <Link to="/app" className={buttonClass('ghost', 'lg')}>Go to dashboard</Link>
          </div>
        </section>
        {Object.keys(rec.doc.widgets).length > 0 && <p className="mt-3 text-center text-sm text-mute">{plural(Object.keys(rec.doc.widgets).length, 'widget')} will be restored in place.</p>}
      </div>
    </div>
  )
}
