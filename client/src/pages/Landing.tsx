import { useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonClass, DeviceIcon, Dot, Logo } from '../components/ui'
import { merge, type Pick } from '../lib/merge'
import type { Doc } from '../lib/types'
import { cx } from '../lib/util'
import { useApp } from '../store/app'

const start: Doc = { title: 'Launch plan', stage: 'plan', widgets: { n: { id: 'n', type: 'note', title: 'Note', color: 'amber', pos: [0, 0], size: [200, 200], data: { text: 'Draft the announcement' } } } }
const noteOf = (d: Doc) => d.widgets.n!.data.text as string
const withNote = (d: Doc, text: string): Doc => ({ ...d, widgets: { n: { ...d.widgets.n!, data: { text } } } })

/** A live, in-memory miniature of the app. It runs the same merge function the real sync uses. */
function Demo() {
  const [base, setBase] = useState(start)
  const [a, setA] = useState(start)
  const [b, setB] = useState(start)
  const [cut, setCut] = useState(false)
  const [asking, setAsking] = useState(false)
  const clashes = merge(base, a, b).clashes

  function change(side: 'a' | 'b', next: Doc) {
    if (asking) return
    if (!cut) return setBase(next), setA(next), setB(next)
    side === 'a' ? setA(next) : setB(next)
  }
  function settle(picks: Record<string, Pick> = {}) {
    const m = merge(base, a, b, picks)
    setBase(m.doc), setA(m.doc), setB(m.doc), setCut(false), setAsking(false)
  }
  const reconnect = () => (clashes.length ? (setCut(false), setAsking(true)) : settle())

  const device = (side: 'a' | 'b', name: string, d: Doc) => (
    <div className={cx('rounded-xl border bg-surface p-3 shadow-sm', side === 'a' && cut ? 'border-dashed border-warn' : 'border-line')}>
      <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
        <DeviceIcon kind={side === 'a' ? 'desktop' : 'tablet'} />
        {name}
        <span className="ml-auto flex items-center gap-1.5 text-xs font-medium text-mute">
          <Dot tone={side === 'a' && cut ? 'off' : 'ok'} />
          {side === 'a' && cut ? 'Offline' : 'Online'}
        </span>
      </div>
      <input aria-label={`${name}: title`} value={d.title} maxLength={40} disabled={asking} onChange={(e) => change(side, { ...d, title: e.target.value })} className="input h-9 font-semibold" />
      <textarea aria-label={`${name}: note`} value={noteOf(d)} maxLength={140} disabled={asking} rows={3} onChange={(e) => change(side, withNote(d, e.target.value))} className="input mt-2 h-auto resize-none py-2" />
    </div>
  )

  return (
    <div className="rounded-2xl border border-line bg-sunken p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {device('a', 'Laptop A', a)}
        {device('b', 'Tablet B', b)}
      </div>
      <div className="mt-3 min-h-24 rounded-xl bg-surface p-3 text-sm" aria-live="polite">
        {asking ? (
          <>
            <p className="font-medium">Both devices changed the {clashes.map((c) => (c.path[0] === 'title' ? 'title' : 'note')).join(' and the ')}. Which should win?</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(['local', 'remote'] as Pick[]).map((p) => (
                <button key={p} type="button" className={buttonClass('line', 'sm')} onClick={() => settle(Object.fromEntries(clashes.map((c) => [c.key, p])))}>
                  Keep {p === 'local' ? 'Laptop A' : 'Tablet B'}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-xs text-mute">{cut ? 'Edit both. Change different fields and they merge; change the same one and you get to choose.' : 'Type on either device. Then cut the laptop off and type on both.'}</p>
            <button type="button" className={buttonClass(cut ? 'primary' : 'line', 'sm')} onClick={() => (cut ? reconnect() : setCut(true))}>
              {cut ? 'Reconnect Laptop A' : 'Disconnect Laptop A'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const restored = [
  ['Layout', 'Where every widget sits and how big it is'],
  ['Words in progress', 'Text, notes and the task you had half typed'],
  ['Your place', 'Selected widget, cursor position, scroll and open panel'],
  ['Workflow', 'The stage you were in: plan, build, review or ship'],
  ['Calculations', 'The unfinished expression and your recent results'],
]

export default function Landing() {
  const user = useApp((s) => s.user)
  return (
    <div className="h-full overflow-y-auto">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <Logo />
        <nav className="flex gap-2">
          {user ? (
            <Link to="/app" className={buttonClass('primary')}>Open your dashboard</Link>
          ) : (
            <>
              <Link to="/login" className={buttonClass('ghost')}>Sign in</Link>
              <Link to="/register" className={buttonClass('primary')}>Create account</Link>
            </>
          )}
        </nav>
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pt-8 pb-16 lg:grid-cols-[1fr_1.15fr] lg:pt-16">
        <div>
          <h1 className="text-4xl leading-[1.05] font-bold sm:text-6xl">Close the lid. Pick up mid-sentence.</h1>
          <p className="mt-5 max-w-md text-lg text-mute">StateSync saves your whole working session, not just your files. It survives dead Wi-Fi, closed tabs and a switch from laptop to tablet.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to={user ? '/app' : '/register'} className={buttonClass('primary', 'lg')}>{user ? 'Open your dashboard' : 'Create your workspace'}</Link>
            {!user && <Link to="/login" className={buttonClass('line', 'lg')}>Sign in</Link>}
          </div>
        </div>
        <Demo />
      </section>
      <section className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-semibold">What comes back</h2>
            <dl className="mt-5 divide-y divide-line border-y border-line">
              {restored.map(([k, v]) => (
                <div key={k} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]">
                  <dt className="font-semibold">{k}</dt>
                  <dd className="text-mute">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h2 className="text-2xl font-semibold">The path of one keystroke</h2>
            <ol className="mt-5 space-y-5 border-l border-line pl-5">
              {[
                ['Written to this device', 'Immediately, so a crash or closed tab loses nothing.'],
                ['Uploaded after a pause', 'Or queued, if there is no connection.'],
                ['Shared with your other devices', 'Live, if they are open.'],
                ['Compared, never overwritten', 'If two devices changed the same thing, both versions wait for your choice.'],
              ].map(([k, v], i) => (
                <li key={k} className="relative">
                  <span className="absolute top-0.5 -left-[1.72rem] flex size-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-ink">{i + 1}</span>
                  <p className="font-semibold">{k}</p>
                  <p className="text-mute">{v}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </div>
  )
}
