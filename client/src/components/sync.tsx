import { useLiveQuery } from 'dexie-react-hooks'
import { RefreshCw, Wifi, WifiOff } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { call } from '../lib/api'
import { db, getMeta, pendingOps, setMeta } from '../lib/db'
import { getDevice } from '../lib/device'
import type { EntryKind } from '../lib/types'
import { ago, clock, cx, plural } from '../lib/util'
import { useApp } from '../store/app'
import { fullSync, isOnline, offlineReason, setPaused, useNet } from '../sync/engine'
import { Button, DeviceIcon, Dot, type Tone } from './ui'

export function useStatus() {
  const net = useNet()
  const uid = useApp((s) => s.user?.id) ?? ''
  const pending = useLiveQuery(async () => (await pendingOps(uid)).length, [uid], 0)
  const conflicts = useLiveQuery(() => db.recs.where('uid').equals(uid).filter((r) => !!r.conflict).count(), [uid], 0)
  const lastSync = useLiveQuery(() => getMeta<number>('lastSync'), [])
  const online = isOnline(net)
  const [label, tone]: [string, Tone] = !online
    ? ['Offline', 'off']
    : conflicts
      ? ['Conflict', 'bad']
      : net.busy
        ? ['Syncing', 'warn']
        : pending
          ? ['Waiting to sync', 'warn']
          : ['Synced', 'ok']
  return { net, online, pending, conflicts, lastSync, label, tone }
}

export function SyncPill({ onClick, className }: { onClick?: () => void; className?: string }) {
  const s = useStatus()
  return (
    <button type="button" onClick={onClick} data-testid="sync-pill" className={cx('inline-flex h-8 items-center gap-2 rounded-full border border-line bg-surface px-3 text-[13px] font-medium whitespace-nowrap', className)}>
      <Dot tone={s.tone} />
      {s.label}
      {s.pending > 0 && <span className="text-mute tabular-nums">{s.pending}</span>}
    </button>
  )
}

export function SyncStatus() {
  const s = useStatus()
  const me = getDevice()
  const others = s.net.presence.filter((p) => p.id !== me.id)
  const row = 'flex items-baseline justify-between gap-3 py-1.5'
  return (
    <section aria-label="Synchronization status" className="text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold" data-testid="net-state">
          {s.online ? <Wifi className="size-4 text-ok" /> : <WifiOff className="size-4 text-warn" />}
          {s.online ? 'Online' : 'Offline'}
        </div>
        <Button size="sm" onClick={() => setPaused(!s.net.paused)} title="Simulates losing the connection on this device only">
          {s.net.paused ? 'Reconnect' : 'Go offline'}
        </Button>
      </div>
      {!s.online && <p className="mt-1 text-xs text-mute">{offlineReason(s.net)}. Changes are saved on this device.</p>}
      <dl className="mt-2 divide-y divide-line">
        <div className={row}>
          <dt className="text-mute">Last synchronized</dt>
          <dd className="text-right" title={s.lastSync ? new Date(s.lastSync).toLocaleString() : undefined}>
            {s.lastSync ? `${clock(s.lastSync)}, ${ago(s.lastSync)}` : 'Not yet'}
          </dd>
        </div>
        <div className={row}>
          <dt className="text-mute">Pending changes</dt>
          <dd data-testid="pending-count" className="tabular-nums">{s.pending}</dd>
        </div>
        <div className={row}>
          <dt className="text-mute">This device</dt>
          <dd className="truncate text-right">{me.name}</dd>
        </div>
      </dl>
      <h3 className="mt-3 mb-1 text-[13px] font-semibold">Connected devices</h3>
      <ul data-testid="connected">
        {!s.online && <li className="py-1 text-mute">Unknown while offline</li>}
        {s.online && others.length === 0 && <li className="py-1 text-mute">Only this one</li>}
        {others.map((p) => (
          <li key={p.id} className="flex items-center gap-2 py-1">
            <DeviceIcon kind={p.kind} />
            <span className="truncate">{p.name}</span>
            <Dot tone="ok" />
          </li>
        ))}
      </ul>
      <Button size="sm" className="mt-3 w-full" disabled={!s.online} busy={s.net.busy > 0} onClick={() => fullSync()}>
        {s.net.busy === 0 && <RefreshCw className="size-3.5" />}
        Sync now
      </Button>
    </section>
  )
}

type Item = { id: string; at: number; text: string; kind: EntryKind; device: string; mine: boolean; pending: boolean; version?: number }
type ServerEntry = { id: string; at: number; text: string; version: number; deviceId: string; device: string }

const nodes: Record<EntryKind, string> = {
  create: 'border-accent bg-accent', edit: 'border-accent bg-surface', local: 'border-warn bg-surface', offline: 'border-mute bg-mute',
  online: 'border-ok bg-surface', sync: 'border-ok bg-ok', remote: 'border-accent bg-surface', conflict: 'border-bad bg-bad', resolve: 'border-bad bg-surface',
}

/** The thread of a workspace: this device's history, joined with what the server logged from others. */
export function Timeline({ wid, version }: { wid: string; version: number }) {
  const uid = useApp((s) => s.user!.id)
  const token = useApp((s) => s.token)
  const online = useNet((s) => isOnline(s))
  const local = useLiveQuery(() => db.log.where('[uid+wid]').anyOf([[uid, wid], [uid, '']]).toArray(), [uid, wid])
  const server = useLiveQuery(() => getMeta<ServerEntry[]>(`log:${uid}:${wid}`), [uid, wid])
  useEffect(() => {
    if (online && version) call('GET', `/workspaces/${wid}/log`, token).then((r) => setMeta(`log:${uid}:${wid}`, r.entries)).catch(() => {})
  }, [online, version, wid, uid, token])

  const me = getDevice().id
  const all = new Map<string, Item>()
  for (const e of server ?? []) {
    all.set(e.id, { ...e, kind: e.text === 'Workspace created' ? 'create' : e.text.startsWith('Conflict resolved') ? 'resolve' : 'edit', mine: e.deviceId === me, pending: false })
  }
  for (const e of local ?? []) all.set(e.id, { ...e, mine: true, pending: e.pending === 1 })
  const born = Math.min(...[...all.values()].filter((i) => !['offline', 'online'].includes(i.kind)).map((i) => i.at))
  const items = [...all.values()].filter((i) => i.at >= born - 1000).sort((a, b) => a.at - b.at).slice(-80)

  const end = useRef<HTMLLIElement>(null)
  const last = items.at(-1)?.at
  useEffect(() => {
    // braces matter: newer browsers return a promise here, which React would mistake for a cleanup function
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [last])

  if (!items.length) return <p className="text-sm text-mute">Activity shows up here as you work.</p>
  let off = false
  return (
    <ol aria-label="Synchronization timeline" data-testid="timeline" className="max-h-80 overflow-y-auto text-[13px]">
      {items.map((i, n) => {
        if (i.kind === 'offline') off = true
        if (i.kind === 'online') off = false
        const isLast = n === items.length - 1
        return (
          <li key={i.id} ref={isLast ? end : undefined} className="grid grid-cols-[3.6rem_1rem_1fr] gap-x-2">
            <time className="pt-0.5 text-xs text-mute tabular-nums" dateTime={new Date(i.at).toISOString()}>{clock(i.at)}</time>
            <span className="relative flex justify-center">
              {/* the thread turns dashed while this device is cut off */}
              {!isLast && <span className={cx('absolute top-4 -bottom-1 border-l', off ? 'border-dashed border-mute' : 'border-line')} />}
              <span className={cx('mt-1.5 size-2.5 rounded-full border-2', nodes[i.kind])} />
            </span>
            <span className="pb-3">
              <span className="block break-words">{i.text}</span>
              {(!i.mine || i.pending) && (
                <span className="block text-xs text-mute">{i.pending ? 'Waiting to upload' : `On ${i.device}`}</span>
              )}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

export const pendingLabel = (n: number) => (n ? `${plural(n, 'change')} waiting to upload` : 'Everything is synchronized')
