import { useLiveQuery } from 'dexie-react-hooks'
import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button, buttonClass, Empty, Spinner } from '../components/ui'
import { db, recKey } from '../lib/db'
import { getDevice } from '../lib/device'
import { fieldName, show } from '../lib/labels'
import { EMPTY, merge, type Pick } from '../lib/merge'
import { cx, plural, stamp } from '../lib/util'
import { useApp } from '../store/app'
import { copyAsNew, resolve } from '../sync/core'
import { schedule } from '../sync/engine'

export default function Resolve() {
  const { id = '' } = useParams()
  const uid = useApp((s) => s.user!.id)
  const toast = useApp((s) => s.toast)
  const navigate = useNavigate()
  const key = recKey(uid, id)
  const rec = useLiveQuery(async () => (await db.recs.get(key)) ?? null, [key])
  const [picks, setPicks] = useState<Record<string, Pick>>({})
  const [busy, setBusy] = useState(false)
  const theirs = rec?.conflict
  useEffect(() => setPicks({}), [theirs?.version]) // their side moved: ask again

  if (rec === undefined) return <Spinner />
  if (!rec || !theirs) {
    return (
      <Empty title="Nothing left to resolve" action={<Link to={rec ? `/w/${id}` : '/app'} className={buttonClass('primary')}>{rec ? 'Open the workspace' : 'Back to home'}</Link>}>
        Both versions are in agreement.
      </Empty>
    )
  }

  const { clashes } = merge(rec.base ?? EMPTY, rec.doc, theirs.doc)
  const mineName = `This device (${getDevice().name})`
  const theirName = theirs.lastDevice?.name ?? 'Other device'
  const all = (p: Pick) => setPicks(Object.fromEntries(clashes.map((c) => [c.key, p])))
  const done = clashes.filter((c) => picks[c.key]).length

  async function run(fn: () => Promise<string>, msg: string) {
    setBusy(true)
    try {
      const open = await fn()
      toast(msg)
      navigate(`/w/${open}`, { replace: true })
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <h1 className="text-3xl font-semibold">Two versions of “{rec.doc.title || 'Untitled workspace'}”</h1>
      <p className="mt-2 max-w-2xl text-mute">
        {theirName} saved changes at {stamp(Date.parse(theirs.updatedAt))} that overlap with yours. Choose which to keep for each difference. Changes that do not overlap are combined automatically, and both versions stay safe until you decide.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => all('local')}>Keep everything from this device</Button>
        <Button size="sm" onClick={() => all('remote')}>Keep everything from {theirName}</Button>
      </div>

      <ol className="mt-5 space-y-4">
        {clashes.map((c) => (
          <li key={c.key} className="panel p-4">
            <fieldset>
              <legend className="float-left mb-3 w-full font-display font-semibold">{fieldName(c, rec.doc, theirs.doc, rec.base ?? EMPTY)}</legend>
              <div className="clear-both grid gap-3 sm:grid-cols-2">
                {(['local', 'remote'] as Pick[]).map((side) => {
                  const on = picks[c.key] === side
                  return (
                    <label key={side} data-side={side} className={cx('flex cursor-pointer flex-col rounded-lg border-2 p-3 transition has-focus-visible:outline-2 has-focus-visible:outline-accent', on ? 'border-accent bg-accent/8' : 'border-line hover:border-mute/50')}>
                      <span className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                        <input type="radio" name={c.key} checked={on} onChange={() => setPicks({ ...picks, [c.key]: side })} className="sr-only" />
                        <span className={cx('flex size-4 items-center justify-center rounded-full border-2', on ? 'border-accent bg-accent text-accent-ink' : 'border-mute')}>{on && <Check className="size-3" />}</span>
                        {side === 'local' ? mineName : theirName}
                      </span>
                      <span className="max-h-40 overflow-y-auto text-sm break-words whitespace-pre-wrap">{show(c, side === 'local' ? c.local : c.remote)}</span>
                    </label>
                  )
                })}
              </div>
              <details className="mt-2 text-sm text-mute">
                <summary className="cursor-pointer">Before either change</summary>
                <p className="mt-1 whitespace-pre-wrap">{c.base === undefined ? 'Did not exist' : show(c, c.base)}</p>
              </details>
            </fieldset>
          </li>
        ))}
      </ol>

      <div className="sticky -bottom-6 mt-6 flex flex-wrap items-center gap-2 border-t border-line bg-bg py-4 md:-bottom-8">
        <Button look="primary" size="lg" busy={busy} disabled={done < clashes.length} onClick={() => run(async () => (await resolve(key, picks, theirs.version), schedule(key, 0), id), 'Conflict resolved')}>
          Apply choices
        </Button>
        <span className="text-sm text-mute tabular-nums">{done} of {plural(clashes.length, 'difference')} decided</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => run(async () => { const copy = await copyAsNew(key); schedule(recKey(uid, copy), 0); return copy }, 'Your version is now a separate workspace')}>
            Keep both as separate workspaces
          </Button>
          <Link to={`/w/${id}`} className={buttonClass('ghost')}>Decide later</Link>
        </div>
      </div>
    </>
  )
}
