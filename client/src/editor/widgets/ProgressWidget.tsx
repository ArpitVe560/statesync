import { COLORS } from '../../lib/widgets'
import { useData, type WidgetProps } from './shared'

export function ProgressWidget({ w }: WidgetProps) {
  const set = useData(w)
  const v: number = w.data.value ?? 0
  const change = (n: number) => set(['value'], n, { text: `“${w.title}” set to ${n}%`, key: `progress:${w.id}` })
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="font-display text-4xl font-bold tabular-nums">{v}%</p>
      <div className="h-2 shrink-0 overflow-hidden rounded-full bg-sunken">
        <div className="h-full rounded-full transition-[width]" style={{ width: `${v}%`, background: COLORS[w.color] }} />
      </div>
      <input data-f="value" type="range" min="0" max="100" step="5" value={v} aria-label={`${w.title} percent complete`} onChange={(e) => change(Number(e.target.value))} className="w-full accent-(--accent)" />
      <textarea
        data-f="note"
        aria-label={`${w.title} note`}
        value={w.data.note ?? ''}
        maxLength={500}
        placeholder="What is left to do?"
        onChange={(e) => set(['note'], e.target.value, { text: `Progress note edited: “${w.title}”`, key: `pnote:${w.id}` })}
        className="bare min-h-0 flex-1 resize-none px-1.5 py-1 text-sm"
      />
    </div>
  )
}
