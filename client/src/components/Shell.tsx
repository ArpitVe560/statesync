import { GitMerge, History, LayoutGrid, LogOut, Settings } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { cx, plural } from '../lib/util'
import { useApp } from '../store/app'
import { SyncPill, useStatus } from './sync'
import { Button, Confirm, Logo } from './ui'

export function useSignOut() {
  const { signOut } = useApp()
  const { pending } = useStatus()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const go = async () => {
    await signOut()
    navigate('/login')
  }
  return {
    ask: () => (pending ? setAsking(true) : void go()),
    dialog: (
      <Confirm
        open={asking}
        onClose={() => setAsking(false)}
        title="Sign out with unsynced changes?"
        body={`${plural(pending, 'change')} not uploaded yet. They stay on this device and upload the next time you sign in here.`}
        yes="Sign out"
        onYes={go}
      />
    ),
  }
}

const links = [
  { to: '/app', name: 'Home', icon: LayoutGrid },
  { to: '/recovery', name: 'Resume', icon: History },
  { to: '/conflicts', name: 'Conflicts', icon: GitMerge },
  { to: '/settings', name: 'Settings', icon: Settings },
]

export function Shell() {
  const user = useApp((s) => s.user)!
  const { conflicts } = useStatus()
  const out = useSignOut()
  const navigate = useNavigate()
  const nav = (mobile: boolean) =>
    links.map((l) => (
      <NavLink
        key={l.to}
        to={l.to}
        className={({ isActive }) =>
          cx(
            'relative flex items-center rounded-lg font-medium transition',
            mobile ? 'flex-1 flex-col gap-0.5 py-1.5 text-[11px]' : 'gap-2.5 px-2.5 py-2 text-sm',
            isActive ? 'bg-sunken text-ink' : 'text-mute hover:bg-sunken/60 hover:text-ink',
          )
        }
      >
        <l.icon className="size-4" />
        {l.name}
        {l.to === '/conflicts' && conflicts > 0 && (
          <span className={cx('rounded-full bg-bad px-1.5 text-[11px] font-bold text-surface', mobile ? 'absolute top-0 right-1/4' : 'ml-auto')}>{conflicts}</span>
        )}
      </NavLink>
    ))
  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-surface p-3 md:flex">
        <Link to="/app" className="px-2 py-2">
          <Logo />
        </Link>
        <nav className="mt-4 flex flex-col gap-0.5">{nav(false)}</nav>
        <div className="mt-auto space-y-3 border-t border-line pt-3">
          <SyncPill onClick={() => navigate('/settings')} />
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-mute">{user.email}</p>
            </div>
            <Button look="ghost" size="sm" aria-label="Sign out" title="Sign out" onClick={out.ask}>
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </aside>
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-2.5 md:hidden">
        <Logo />
        <SyncPill onClick={() => navigate('/settings')} />
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </div>
      </main>
      <nav className="flex gap-1 border-t border-line bg-surface px-2 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">{nav(true)}</nav>
      {out.dialog}
    </div>
  )
}
