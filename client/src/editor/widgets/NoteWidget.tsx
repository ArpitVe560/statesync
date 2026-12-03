import { COLORS } from '../../lib/widgets'
import { useData, type WidgetProps } from './shared'

export function NoteWidget({ w }: WidgetProps) {
  const set = useData(w)
  return (
    <div className="h-full p-2" style={{ background: `color-mix(in oklab, ${COLORS[w.color]} 16%, var(--surface))` }}>
      <textarea
        data-f="note"
        aria-label={`${w.title} note`}
        value={w.data.text ?? ''}
        maxLength={5000}
        placeholder="Jot something down"
        onChange={(e) => set(['text'], e.target.value, { text: `Note edited: “${w.title}”`, key: `note:${w.id}` })}
        className="h-full w-full resize-none rounded-md bg-transparent px-2 py-1 leading-relaxed outline-none placeholder:text-mute"
      />
    </div>
  )
}
