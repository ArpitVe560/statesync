import { GripVertical, X } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { getDevice } from '../lib/device'
import type { Widget } from '../lib/types'
import { cx } from '../lib/util'
import { COLORS, GRID, KINDS, snap } from '../lib/widgets'
import { useEditor } from '../store/editor'
import { useNet } from '../sync/engine'
import { removeWidget } from './actions'
import { BODIES } from './widgets'

type Box = { x: number; y: number; w: number; h: number }

export function Frame({ w, list }: { w: Widget; list: boolean }) {
  const selected = useEditor((s) => s.view.selected === w.id)
  const wid = useEditor((s) => s.rec?.id)
  const { edit, look } = useEditor.getState()
  const presence = useNet((s) => s.presence)
  const here = presence.filter((p) => p.id !== getDevice().id && p.wid === wid && p.selected === w.id)
  const [live, setLive] = useState<Box | null>(null)
  const grip = useRef<{ x: number; y: number; mode: 'move' | 'size' } | null>(null)
  const kind = KINDS[w.type]
  const Body = BODIES[w.type]
  const box = live ?? { x: w.pos[0], y: w.pos[1], w: w.size[0], h: w.size[1] }

  const move = (x: number, y: number) => edit([[['widgets', w.id, 'pos'], [x, y]]], { text: `Moved “${w.title}”`, key: `move:${w.id}` })
  const resize = (x: number, y: number) => edit([[['widgets', w.id, 'size'], [x, y]]], { text: `Resized “${w.title}”`, key: `size:${w.id}` })

  // pointer events cover mouse, pen and touch
  const handlers = (mode: 'move' | 'size') => ({
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0 || (e.target as HTMLElement).closest('[data-nodrag]')) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.focus({ preventScroll: true })
      grip.current = { x: e.clientX, y: e.clientY, mode }
      look({ selected: w.id })
    },
    onPointerMove(e: PointerEvent) {
      const g = grip.current
      if (!g) return
      const dx = e.clientX - g.x
      const dy = e.clientY - g.y
      if (!live && Math.abs(dx) + Math.abs(dy) < 4) return
      setLive(
        g.mode === 'move'
          ? { x: snap(w.pos[0] + dx), y: snap(w.pos[1] + dy), w: w.size[0], h: w.size[1] }
          : { x: w.pos[0], y: w.pos[1], w: Math.max(kind.min[0], snap(w.size[0] + dx)), h: Math.max(kind.min[1], snap(w.size[1] + dy)) },
      )
    },
    onPointerUp() {
      const g = grip.current
      grip.current = null
      if (!g || !live) return
      if (g.mode === 'move') {
        if (live.x !== w.pos[0] || live.y !== w.pos[1]) move(live.x, live.y)
      } else if (live.w !== w.size[0] || live.h !== w.size[1]) resize(live.w, live.h)
      setLive(null)
    },
    onPointerCancel() {
      grip.current = null
      setLive(null)
    },
  })

  function keys(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return
    const step = e.shiftKey ? GRID * 4 : GRID
    const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key]
    if (d && !list) {
      e.preventDefault()
      move(Math.max(0, w.pos[0] + d[0]!), Math.max(0, w.pos[1] + d[1]!))
    }
    if (e.key === 'Delete') removeWidget(w)
  }

  return (
    <article
      data-wid={w.id}
      data-type={w.type}
      aria-label={w.title || kind.name}
      aria-current={selected || undefined}
      onPointerDownCapture={() => look({ selected: w.id })}
      className={cx(
        'flex flex-col overflow-hidden rounded-xl border bg-surface',
        list ? 'relative w-full' : 'absolute',
        selected ? 'z-10 border-accent shadow-lg ring-2 ring-accent/30' : 'border-line shadow-sm',
        live && 'z-20 opacity-90 shadow-2xl',
      )}
      style={list ? { height: w.size[1] } : { left: box.x, top: box.y, width: box.w, height: box.h }}
    >
      <header
        tabIndex={0}
        onKeyDown={keys}
        {...(list ? {} : handlers('move'))}
        title={list ? undefined : 'Drag to move. Arrow keys also work.'}
        data-testid="drag"
        className={cx('flex h-9 shrink-0 items-center gap-2 border-b border-line pr-1 pl-2 select-none', !list && 'cursor-grab touch-none active:cursor-grabbing')}
      >
        {!list && <GripVertical aria-hidden className="size-3.5 text-mute" />}
        <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: COLORS[w.color] }} />
        <h3 className="min-w-0 flex-1 truncate font-sans text-[13px] font-semibold tracking-normal">{w.title || kind.name}</h3>
        {here.map((p) => (
          <span key={p.id} className="max-w-28 truncate rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink" title={`${p.name} has this selected`}>
            {p.name}
          </span>
        ))}
        <button type="button" data-nodrag aria-label={`Remove ${w.title}`} onClick={() => removeWidget(w)} className="rounded-md p-1.5 text-mute hover:bg-sunken hover:text-bad">
          <X className="size-3.5" />
        </button>
      </header>
      <div className="min-h-0 flex-1">
        <Body w={w} />
      </div>
      {!list && (
        <div {...handlers('size')} tabIndex={-1} data-testid="resize" title="Drag to resize" className="absolute right-0 bottom-0 size-5 cursor-nwse-resize touch-none">
          <span className="absolute right-1 bottom-1 size-2 border-r-2 border-b-2 border-mute/60" />
        </div>
      )}
    </article>
  )
}
