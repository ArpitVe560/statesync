import { Loader2, Monitor, Smartphone, Tablet, X } from 'lucide-react'
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import type { DeviceKind } from '../lib/types'
import { cx } from '../lib/util'
import { useApp } from '../store/app'

const looks = {
  primary: 'bg-accent text-accent-ink shadow-sm hover:brightness-110',
  line: 'border border-line bg-surface shadow-xs hover:bg-sunken',
  ghost: 'text-mute hover:bg-sunken hover:text-ink',
  danger: 'border border-line bg-surface text-bad hover:bg-bad/10',
}
const sizes = { sm: 'h-8 gap-1.5 px-2.5 text-[13px]', md: 'h-9 gap-2 px-3.5 text-sm', lg: 'h-11 gap-2 px-5 text-[15px]' }
export const buttonClass = (look: keyof typeof looks = 'line', size: keyof typeof sizes = 'md') =>
  cx('inline-flex shrink-0 items-center justify-center rounded-lg font-medium whitespace-nowrap transition disabled:opacity-50', looks[look], sizes[size])

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof looks; size?: keyof typeof sizes; busy?: boolean }

export function Button({ look, size, busy, className, children, disabled, ...p }: BtnProps) {
  return (
    <button type="button" {...p} disabled={disabled || busy} className={cx(buttonClass(look, size), className)}>
      {busy && <Spinner />}
      {children}
    </button>
  )
}

export const Spinner = ({ className }: { className?: string }) => <Loader2 aria-label="Loading" className={cx('size-4 animate-spin', className)} />

export function Field({ label, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input {...p} className="input" />
      {hint && <span className="mt-1 block text-xs text-mute">{hint}</span>}
    </label>
  )
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} className="w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl">
      {open && (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 className="text-lg font-semibold">{title}</h2>
            <Button look="ghost" size="sm" aria-label="Close" onClick={onClose}>
              <X className="size-4" />
            </Button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}

export function Confirm({ open, title, body, yes, onYes, onClose }: { open: boolean; title: string; body: string; yes: string; onYes: () => Promise<unknown> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const toast = useApp((s) => s.toast)
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-sm text-mute">{body}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          look="danger"
          busy={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onYes()
              onClose()
            } catch (e) {
              toast((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          {yes}
        </Button>
      </div>
    </Modal>
  )
}

export function Toasts() {
  const { toasts, dismiss } = useApp()
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-3 md:bottom-5">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-ink py-2.5 pr-2 pl-4 text-sm text-bg shadow-lg">
          <span>{t.text}</span>
          {t.action && (
            <button
              className="rounded-md px-2 py-1 font-semibold underline underline-offset-2"
              onClick={() => {
                t.action!.run()
                dismiss(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
          <button aria-label="Dismiss" className="rounded-md p-1 opacity-70 hover:opacity-100" onClick={() => dismiss(t.id)}>
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <h3 className="font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm text-mute">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

const tones = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', off: 'bg-mute' }
export type Tone = keyof typeof tones
export const Dot = ({ tone }: { tone: Tone }) => <span aria-hidden className={cx('inline-block size-2 shrink-0 rounded-full', tones[tone])} />

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs font-medium whitespace-nowrap">
      <Dot tone={tone} />
      {children}
    </span>
  )
}

export function DeviceIcon({ kind, className }: { kind: DeviceKind; className?: string }) {
  const I = kind === 'tablet' ? Tablet : kind === 'phone' ? Smartphone : Monitor
  return <I aria-label={kind} className={cx('size-4 shrink-0 text-mute', className)} />
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2 font-display text-[17px] font-bold tracking-tight', className)}>
      <img src="/icon.svg" alt="" className="size-6" />
      StateSync
    </span>
  )
}

export function useMedia(q: string) {
  const [m, set] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const l = matchMedia(q)
    const f = () => set(l.matches)
    f()
    l.addEventListener('change', f)
    return () => l.removeEventListener('change', f)
  }, [q])
  return m
}
