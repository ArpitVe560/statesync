import { Copy, Trash2 } from 'lucide-react'
import type { Color, Widget } from '../lib/types'
import { cx, plural } from '../lib/util'
import { COLORS, KINDS, STAGES } from '../lib/widgets'
import { Button } from '../components/ui'
import { useEditor } from '../store/editor'
import { duplicateWidget, removeWidget } from './actions'

function Num({ label, value, min, onSet }: { label: string; value: number; min: number; onSet: (n: number) => void }) {
  return (
    <label className="text-xs text-mute">
      {label}
      <input
        key={value}
        type="number"
        defaultValue={value}
        min={min}
        max={4000}
        step={8}
        onBlur={(e) => {
          const n = Math.min(4000, Math.max(min, Math.round(Number(e.target.value) || 0)))
          e.target.value = String(n)
          if (n !== value) onSet(n)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="input mt-1 h-8 text-ink"
      />
    </label>
  )
}

function Props({ w }: { w: Widget }) {
  const edit = useEditor((s) => s.edit)
  const at = (k: string) => ['widgets', w.id, k]
  const [minW, minH] = KINDS[w.type].min
  const pos = (x: number, y: number) => edit([[at('pos'), [x, y]]], { text: `Moved “${w.title}”`, key: `move:${w.id}` })
  const size = (x: number, y: number) => edit([[at('size'), [x, y]]], { text: `Resized “${w.title}”`, key: `size:${w.id}` })
  return (
    <div className="space-y-4">
      <label className="block text-xs text-mute">
        Widget name
        <input value={w.title} maxLength={120} onChange={(e) => edit([[at('title'), e.target.value]], { text: `Widget renamed to “${e.target.value}”`, key: `wname:${w.id}` })} className="input mt-1 text-ink" />
      </label>
      <fieldset>
        <legend className="mb-1.5 text-xs text-mute">Colour</legend>
        <div className="flex gap-2">
          {(Object.keys(COLORS) as Color[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={w.color === c}
              onClick={() => edit([[at('color'), c]], { text: `Colour changed: “${w.title}”`, key: `color:${w.id}` })}
              className={cx('size-7 rounded-lg border-2', w.color === c ? 'border-ink' : 'border-transparent')}
              style={{ background: COLORS[c] }}
            />
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <Num label="Left" value={w.pos[0]} min={0} onSet={(n) => pos(n, w.pos[1])} />
        <Num label="Top" value={w.pos[1]} min={0} onSet={(n) => pos(w.pos[0], n)} />
        <Num label="Width" value={w.size[0]} min={minW} onSet={(n) => size(n, w.size[1])} />
        <Num label="Height" value={w.size[1]} min={minH} onSet={(n) => size(w.size[0], n)} />
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => duplicateWidget(w)}>
          <Copy className="size-3.5" /> Duplicate
        </Button>
        <Button size="sm" look="danger" onClick={() => removeWidget(w)}>
          <Trash2 className="size-3.5" /> Remove
        </Button>
      </div>
    </div>
  )
}

export function Inspector() {
  const doc = useEditor((s) => s.doc)!
  const selected = useEditor((s) => s.view.selected)
  const w = selected ? doc.widgets[selected] : undefined
  if (w) return <Props key={w.id} w={w} />
  return (
    <div className="text-sm">
      <p className="font-medium">{plural(Object.keys(doc.widgets).length, 'widget')} in this workspace</p>
      <p className="mt-1 text-mute">{STAGES.find((s) => s.id === doc.stage)?.hint}</p>
      <p className="mt-3 text-mute">Select a widget to rename it, recolour it or set its exact position.</p>
    </div>
  )
}
