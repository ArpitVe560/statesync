import { useLayoutEffect, useRef, type SyntheticEvent } from 'react'
import { cx } from '../lib/util'
import { KINDS, ordered } from '../lib/widgets'
import type { Kind } from '../lib/types'
import { useEditor } from '../store/editor'
import { addWidget } from './actions'
import { Frame } from './Frame'

export function Canvas({ list }: { list: boolean }) {
  const doc = useEditor((s) => s.doc)!
  const look = useEditor((s) => s.look)
  const ref = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const widgets = ordered(doc.widgets)
  const width = Math.max(960, ...widgets.map((w) => w.pos[0] + w.size[0] + 240))
  const height = Math.max(600, ...widgets.map((w) => w.pos[1] + w.size[1] + 240))

  // put the person back exactly where they were: scroll position, focused field and caret
  useLayoutEffect(() => {
    const el = ref.current!
    const { view } = useEditor.getState()
    const ed = view.editing
    const field = ed && el.querySelector<HTMLInputElement>(`[data-wid="${ed.wid}"] [data-f="${ed.field}"]`)
    if (field) {
      field.focus({ preventScroll: true })
      if (ed.s !== null && field.selectionStart !== null) field.setSelectionRange(ed.s, ed.e ?? ed.s)
    }
    el.scrollTo(view.scroll[0], view.scroll[1])
    return () => clearTimeout(timer.current)
  }, [list])

  function capture(e: SyntheticEvent) {
    const t = e.target as HTMLInputElement
    const field = t.dataset?.f
    const wid = t.closest<HTMLElement>('[data-wid]')?.dataset.wid
    if (!field || !wid || document.activeElement !== t) return
    look({ selected: wid, editing: { wid, field, s: t.selectionStart ?? null, e: t.selectionEnd ?? null } })
  }

  return (
    <div
      ref={ref}
      data-testid="canvas"
      className="dotgrid relative min-h-0 min-w-0 flex-1 overflow-auto"
      onFocus={capture}
      onSelect={capture}
      onKeyUp={capture}
      onClick={capture}
      onInput={capture}
      onScroll={(e) => {
        if (e.target !== e.currentTarget) return
        const t = e.currentTarget
        clearTimeout(timer.current)
        timer.current = window.setTimeout(() => look({ scroll: [Math.round(t.scrollLeft), Math.round(t.scrollTop)] }), 120)
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).dataset.surface !== undefined) look({ selected: null, editing: null })
      }}
    >
      <div data-surface="" className={cx(list ? 'mx-auto flex min-h-full max-w-xl flex-col gap-3 p-3 pb-24' : 'relative')} style={list ? undefined : { width, height }}>
        {widgets.map((w) => (
          <Frame key={w.id} w={w} list={list} />
        ))}
      </div>
      {!widgets.length && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="pointer-events-auto max-w-sm text-center">
            <h2 className="text-xl font-semibold">This workspace is empty</h2>
            <p className="mt-1 text-sm text-mute">Add your first widget. Everything is saved as you go.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {(['text', 'tasks', 'calc'] as Kind[]).map((k) => (
                <button key={k} type="button" onClick={() => addWidget(k)} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium shadow-xs hover:bg-sunken">
                  Add {KINDS[k].name.toLowerCase()}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
