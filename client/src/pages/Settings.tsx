import { useLiveQuery } from 'dexie-react-hooks'
import { Download } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSignOut } from '../components/Shell'
import { SyncStatus, useStatus } from '../components/sync'
import { Button, Confirm, DeviceIcon, Field } from '../components/ui'
import { call } from '../lib/api'
import { db, getMeta, pendingOps } from '../lib/db'
import { getDevice, saveDevice } from '../lib/device'
import type { Session } from '../lib/types'
import { ago, cx, plural } from '../lib/util'
import { useApp, type Theme } from '../store/app'
import { isDirty } from '../sync/core'
import { deviceChanged, fetchSessions, fullSync } from '../sync/engine'

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-line py-6 md:grid-cols-[14rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {hint && <p className="mt-1 text-sm text-mute">{hint}</p>}
      </div>
      <div className="max-w-md">{children}</div>
    </section>
  )
}

function Rename({ label, value, onSave, hint }: { label: string; value: string; hint?: string; onSave: (v: string) => Promise<unknown> | void }) {
  const toast = useApp((s) => s.toast)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const v = String(new FormData(e.currentTarget).get('v')).trim()
    if (!v) return
    try {
      await onSave(v)
      toast('Saved')
    } catch (err) {
      toast((err as Error).message)
    }
  }
  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <div className="flex-1">
        <Field label={label} name="v" defaultValue={value} maxLength={60} required hint={hint} />
      </div>
      <Button type="submit" className={cx('h-10', hint && 'mb-5')}>Save</Button>
    </form>
  )
}

export default function Settings() {
  const { user, token, theme, setTheme, rename, toast, signOut } = useApp()
  const uid = user!.id
  const navigate = useNavigate()
  const out = useSignOut()
  const { online } = useStatus()
  const [device, setDevice] = useState(getDevice)
  const [erasing, setErasing] = useState(false)
  const sessions = useLiveQuery(() => getMeta<Session[]>(`sessions:${uid}`), [uid]) ?? []
  const stats = useLiveQuery(async () => {
    const recs = await db.recs.where('uid').equals(uid).toArray()
    return { recs: recs.length, unsynced: recs.filter((r) => isDirty(r) || r.conflict).length, ops: (await pendingOps(uid)).length }
  }, [uid])
  useEffect(() => void fetchSessions().catch(() => {}), [])

  const devices = [...new Map([...sessions].sort((a, b) => a.lastActiveAt - b.lastActiveAt).map((s) => [s.deviceId, s])).values()].reverse()

  async function exportData() {
    const data = { exportedAt: new Date().toISOString(), workspaces: await db.recs.where('uid').equals(uid).toArray(), queued: await pendingOps(uid) }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    a.download = 'statesync-local-data.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function erase() {
    await signOut()
    await db.transaction('rw', db.recs, db.log, db.meta, async () => {
      await db.recs.where('uid').equals(uid).delete()
      await db.log.where('at').above(0).filter((e) => e.uid === uid).delete()
      await db.meta.filter((m) => m.k.includes(uid) || m.k === 'lastSync').delete()
    })
    navigate('/login')
  }

  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold">Settings</h1>
      <Section title="Profile" hint={user!.email}>
        <Rename label="Your name" value={user!.name} onSave={rename} />
      </Section>
      <Section title="This device" hint="The name other devices see.">
        <Rename
          label="Device name"
          value={device.name}
          hint="For example Laptop A or Tablet B"
          onSave={async (name) => {
            const d = { ...device, name }
            saveDevice(d)
            setDevice(d)
            await deviceChanged()
          }}
        />
      </Section>
      <Section title="Appearance">
        <div role="radiogroup" aria-label="Theme" className="flex w-fit rounded-lg bg-sunken p-0.5">
          {(['light', 'dark', 'system'] as Theme[]).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={theme === t} onClick={() => setTheme(t)} className={cx('rounded-md px-4 py-1.5 text-sm font-medium capitalize', theme === t ? 'bg-surface shadow-xs' : 'text-mute')}>
              {t}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Synchronization" hint="Go offline to try offline editing without touching your Wi-Fi.">
        <SyncStatus />
      </Section>
      <Section title="Your devices" hint="Devices that have a saved working position.">
        {!devices.length && <p className="text-sm text-mute">No saved positions yet.</p>}
        <ul className="divide-y divide-line">
          {devices.map((d) => (
            <li key={d.deviceId} className="flex items-center gap-3 py-2 text-sm">
              <DeviceIcon kind={d.deviceKind} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{d.deviceId === device.id ? `${device.name} (this one)` : d.deviceName}</span>
                <span className="text-xs text-mute">Last active {ago(d.lastActiveAt)}</span>
              </span>
              {d.deviceId !== device.id && (
                <Button
                  size="sm"
                  disabled={!online}
                  onClick={() => call('DELETE', `/sessions/${d.deviceId}`, token).then(fetchSessions).then(() => toast('Device position forgotten')).catch((e) => toast(e.message))}
                >
                  Forget
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Data on this device" hint="Stored in your browser so you can work offline.">
        <p className="text-sm">
          {stats && `${plural(stats.recs, 'workspace')} stored, ${plural(stats.unsynced, 'with', 'with')} unsynced changes, ${plural(stats.ops, 'queued operation')}.`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={exportData}><Download className="size-4" /> Export as JSON</Button>
          <Button disabled={!online} onClick={() => fullSync().then(() => toast('Sync finished'))}>Sync now</Button>
          <Button look="danger" onClick={() => setErasing(true)}>Erase local data and sign out</Button>
        </div>
      </Section>
      <Section title="Account">
        <Button onClick={out.ask}>Sign out</Button>
      </Section>
      {out.dialog}
      <Confirm
        open={erasing}
        onClose={() => setErasing(false)}
        title="Erase local data?"
        body={stats?.unsynced ? `${plural(stats.unsynced, 'workspace has', 'workspaces have')} changes that were never uploaded. Erasing loses them permanently. Export first if in doubt.` : 'Everything is on the server and downloads again the next time you sign in.'}
        yes="Erase and sign out"
        onYes={erase}
      />
    </>
  )
}
