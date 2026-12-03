import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, Field, Logo } from '../components/ui'
import { useApp } from '../store/app'
import { firstSync } from '../store/app'
import { findResume } from '../sync/resume'

export default function Auth({ mode }: { mode: 'login' | 'register' }) {
  const signIn = useApp((s) => s.signIn)
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from
  const [already] = useState(() => !!useApp.getState().user)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const join = mode === 'register'
  if (already) return <Navigate to="/app" replace />

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError('')
    try {
      await signIn(mode, f)
      await firstSync()
      const work = await findResume(useApp.getState().user!.id)
      const deep = from && !['/', '/app'].includes(from) ? from : null
      navigate(deep ?? (work ? '/recovery' : '/app'), { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-4 py-10">
      <Link to="/" className="mb-8">
        <Logo />
      </Link>
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-semibold">{join ? 'Create your account' : 'Sign in'}</h1>
          <p className="mt-1 text-sm text-mute">{join ? 'One account keeps your devices in step.' : 'Your work is where you left it.'}</p>
        </div>
        {join && <Field label="Name" name="name" autoComplete="name" maxLength={60} required />}
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete={join ? 'new-password' : 'current-password'} minLength={join ? 8 : 1} maxLength={72} hint={join ? 'At least 8 characters' : undefined} required />
        {error && (
          <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
            {error}
          </p>
        )}
        <Button type="submit" look="primary" size="lg" busy={busy} className="w-full">
          {join ? 'Create account' : 'Sign in'}
        </Button>
        <p className="text-center text-sm text-mute">
          {join ? 'Already have an account?' : 'New to StateSync?'}{' '}
          <Link to={join ? '/login' : '/register'} className="font-medium text-accent">
            {join ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </form>
    </div>
  )
}
