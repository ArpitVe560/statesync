import type { Kind, Widget } from '../lib/types'
import { newId } from '../lib/util'
import { KINDS, makeWidget } from '../lib/widgets'
import { useApp } from '../store/app'
import { useEditor } from '../store/editor'

const reveal = (id: string) => requestAnimationFrame(() => document.querySelector(`[data-wid="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))

function place(w: Widget, text: string | ((n: number) => string), key?: string) {
  const { edit, look } = useEditor.getState()
  edit([[['widgets', w.id], w]], { text, key })
  look({ selected: w.id, editing: null })
  reveal(w.id)
}

export function addWidget(type: Kind) {
  const { doc, view } = useEditor.getState()
  if (!doc) return
  const all = Object.values(doc.widgets)
  if (all.length >= 100) return useApp.getState().toast('A workspace can hold 100 widgets.')
  place(makeWidget(type, all, view.scroll), (n) => (n > 1 ? `${n} widgets added` : `${KINDS[type].name} widget added`), 'add')
}

export function duplicateWidget(w: Widget) {
  const copy = { ...structuredClone(w), id: newId(), title: `${w.title} copy`.slice(0, 120), pos: [w.pos[0] + 32, w.pos[1] + 32] as [number, number] }
  place(copy, `Duplicated “${w.title}”`)
}

export function removeWidget(w: Widget) {
  const { edit, look, key } = useEditor.getState()
  edit([[['widgets', w.id]]], { text: `Removed “${w.title}”` })
  look({ selected: null, editing: null })
  useApp.getState().toast(`Removed “${w.title}”`, {
    label: 'Undo',
    run: () => useEditor.getState().key === key && edit([[['widgets', w.id], w]], { text: `Restored “${w.title}”` }),
  })
}
