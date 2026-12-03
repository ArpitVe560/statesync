import { ArrowLeft, CloudOff, GitMerge, LayoutList, PanelRight, Rows3, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { SyncPill, SyncStatus, Timeline, useStatus } from '../components/sync'
import { Button, buttonClass, Empty, Spinner, useMedia } from '../components/ui'
import { Canvas } from '../editor/Canvas'
import { Inspector } from '../editor/Inspector'
import { Toolbar } from '../editor/Toolbar'
import { EMPTY, merge } from '../lib/merge'
import type { Panel, Rec } from '../lib/types'
import { cx, plural } from '../lib/util'
import { STAGES, stageName } from '../lib/widgets'
import { useApp } from '../store/app'
import { useEditor } from '../store/editor'
import { copyAsNew, removeLocal } from '../sync/core'
import { offlineReason, schedule, setPaused } from '../sync/engine'

function Stages() {
  const stage = useEditor((s) => s.doc!.stage)
  const edit = useEditor((s) => s.edit)
  return (
    <div role="group" aria-label="Workflow stage" className="flex rounded-lg bg-sunken p-0.5">
      {STAGES.map((s) => (
        <button
          key={s.id}
          type="button"
          title={s.hint}
          aria-pressed={stage === s.id}
          onClick={() => stage !== s.id && edit([[['stage'], s.id]], { text: `Moved to the ${s.name} stage`, key: 'stage' })}
          className={cx('flex-1 rounded-md px-3 py-1 text-[13px] font-medium transition', stage === s.id ? 'bg-surface text-ink shadow-xs' : 'text-mute hover:text-ink')}
        >
          {s.name}
        </button>
      ))}
    </div>
  )
}

function Banner({ tone, icon, children }: { tone: 'warn' | 'bad' | 'info'; icon?: ReactNode; children: ReactNode }) {
  const look = { warn: 'bg-warn/12 text-ink', bad: 'bg-bad/12 text-ink', info: 'bg-accent/10 text-ink' }
  return (
    <div role="status" className={cx('flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2 text-sm', look[tone])}>
      {icon}
      {children}
    </div>
  )
}

function Banners({ rec }: { rec: Rec }) {
  const { net, online } = useStatus()
  const from = useEditor((s) => s.from)
  const navigate = useNavigate()
  const [seen, setSeen] = useState(false)
  const clashes = rec.conflict ? merge(rec.base ?? EMPTY, rec.doc, rec.conflict.doc).clashes.length : 0
  return (
    <>
      {!online && (
        <Banner tone="warn" icon={<CloudOff className="size-4 text-warn" />}>
          <span className="flex-1">
            <strong>Offline.</strong> {offlineReason(net)}. Keep working: changes are saved here and upload when you reconnect.
          </span>
          {net.paused && (
            <Button size="sm" onClick={() => setPaused(false)}>
              Reconnect
            </Button>
          )}
        </Banner>
      )}
      {rec.conflict && (
        <Banner tone="bad" icon={<GitMerge className="size-4 text-bad" />}>
          <span className="flex-1">
            <strong>{plural(clashes, 'conflicting change')}</strong> with {rec.conflict.lastDevice?.name ?? 'another device'}. Uploading is paused for this workspace; nothing has been overwritten.
          </span>
          <Link to={`/conflicts/${rec.id}`} className={buttonClass('primary', 'sm')}>
            Review differences
          </Link>
        </Banner>
      )}
      {rec.gone && (
        <Banner tone="bad" icon={<Trash2 className="size-4 text-bad" />}>
          <span className="flex-1">
            <strong>Deleted on another device.</strong> Your unsynced changes are still here.
          </span>
          <Button size="sm" look="primary" onClick={() => copyAsNew(rec.key).then((id) => (schedule(`${rec.uid}:${id}`, 0), navigate(`/w/${id}`, { replace: true })))}>
            Keep as a new workspace
          </Button>
          <Button size="sm" onClick={() => removeLocal(rec.key).then(() => navigate('/app'))}>
            Discard my changes
          </Button>
        </Banner>
      )}
      {rec.error && (
        <Banner tone="bad">
          <span className="flex-1">The server rejected the last upload: {rec.error}. Your changes are safe on this device, and the next edit tries again.</span>
          <Button size="sm" onClick={() => schedule(rec.key, 0)}>
            Try again
          </Button>
        </Banner>
      )}
      {from && !seen && (
        <Banner tone="info">
          <span className="flex-1">Resumed where you left off on <strong>{from}</strong>.</span>
          <button type="button" aria-label="Dismiss" onClick={() => setSeen(true)} className="rounded p-1">
            <X className="size-4" />
          </button>
        </Banner>
      )}
    </>
  )
}

function SidePanel({ rec }: { rec: Rec }) {
  const panel = useEditor((s) => s.view.panel)
  const look = useEditor((s) => s.look)
  if (!panel) return null
  const tab = (p: Panel, name: string) => (
    <button type="button" role="tab" aria-selected={panel === p} onClick={() => look({ panel: p })} className={cx('border-b-2 px-1 py-2.5 text-sm font-medium', panel === p ? 'border-accent' : 'border-transparent text-mute')}>
      {name}
    </button>
  )
  return (
    <aside className="fixed inset-x-0 bottom-0 z-30 flex max-h-[70vh] flex-col rounded-t-2xl border-t border-line bg-surface shadow-2xl lg:static lg:max-h-none lg:w-80 lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none">
      <div role="tablist" className="flex items-center gap-4 border-b border-line px-4">
        {tab('inspect', 'Properties')}
        {tab('sync', 'Sync and activity')}
        <button type="button" aria-label="Close panel" onClick={() => look({ panel: null })} className="ml-auto rounded p-1 text-mute hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {panel === 'inspect' ? (
          <Inspector />
        ) : (
          <div className="space-y-6">
            <SyncStatus />
            <section>
              <h3 className="mb-3 text-[13px] font-semibold">Timeline</h3>
              <Timeline wid={rec.id} version={rec.version} />
            </section>
          </div>
        )}
      </div>
    </aside>
  )
}

function Workspace() {
  const rec = useEditor((s) => s.rec)!
  const title = useEditor((s) => s.doc!.title)
  const layout = useEditor((s) => s.view.layout)
  const panel = useEditor((s) => s.view.panel)
  const stage = useEditor((s) => s.doc!.stage)
  const { edit, look } = useEditor.getState()
  const narrow = useMedia('(max-width: 639px)')
  const list = layout === 'list' || (layout === 'auto' && narrow)
  const navigate = useNavigate()

  // when a conflict appears while we are here (typically on reconnect), open the resolution screen
  const had = useRef(!!rec.conflict)
  useEffect(() => {
    if (!had.current && rec.conflict) navigate(`/conflicts/${rec.id}`)
    had.current = !!rec.conflict
  }, [rec.conflict, rec.id, navigate])

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <Link to="/app" aria-label="Back to home" className={buttonClass('ghost', 'sm')}>
          <ArrowLeft className="size-4" />
        </Link>
        <input
          aria-label="Workspace name"
          value={title}
          maxLength={120}
          placeholder="Untitled workspace"
          onChange={(e) => edit([[['title'], e.target.value]], { text: `Renamed workspace to “${e.target.value}”`, key: 'rename' })}
          className="bare min-w-0 flex-1 px-2 py-1 font-display text-lg font-semibold md:max-w-xs"
        />
        <div className="order-last w-full md:order-none md:ml-2 md:w-72">
          <Stages />
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <SyncPill onClick={() => look({ panel: panel === 'sync' ? null : 'sync' })} />
          <Button look="ghost" size="sm" aria-label={list ? 'Show canvas' : 'Show as list'} title={list ? 'Show canvas' : 'Show as list'} onClick={() => look({ layout: list ? 'canvas' : 'list' })}>
            {list ? <Rows3 className="size-4" /> : <LayoutList className="size-4" />}
          </Button>
          <Button look="ghost" size="sm" aria-label="Toggle side panel" aria-pressed={!!panel} onClick={() => look({ panel: panel ? null : 'inspect' })}>
            <PanelRight className="size-4" />
          </Button>
        </div>
      </header>
      <Banners rec={rec} />
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <Toolbar />
        <Canvas list={list} />
        <SidePanel rec={rec} />
      </div>
      <span className="sr-only" aria-live="polite">{stageName(stage)} stage</span>
    </div>
  )
}

export default function Editor() {
  const { id = '' } = useParams()
  const uid = useApp((s) => s.user!.id)
  const status = useEditor((s) => s.status)
  const key = useEditor((s) => s.key)
  const open = useEditor((s) => s.open)
  useEffect(() => open(uid, id), [open, uid, id])

  if (status === 'ready' && key === `${uid}:${id}`) return <Workspace key={id} />
  if (status === 'missing') {
    return (
      <div className="mx-auto max-w-md p-8">
        <Empty title="Workspace not available" action={<Link to="/app" className={buttonClass('primary')}>Back to home</Link>}>
          It was deleted, belongs to another account, or has never been downloaded to this device and you are offline.
        </Empty>
      </div>
    )
  }
  return (
    <div className="flex h-full items-center justify-center gap-2 text-sm text-mute">
      <Spinner /> Restoring your workspace
    </div>
  )
}
