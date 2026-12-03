import { plural } from '../../lib/util'
import { useData, type WidgetProps } from './shared'

export function TextWidget({ w }: WidgetProps) {
  const set = useData(w)
  const text: string = w.data.text ?? ''
  return (
    <div className="flex h-full flex-col p-2">
      <textarea
        data-f="text"
        aria-label={`${w.title} text`}
        value={text}
        maxLength={20000}
        placeholder="Start writing"
        onChange={(e) => set(['text'], e.target.value, { text: `Text edited in “${w.title}”`, key: `text:${w.id}` })}
        className="bare min-h-0 flex-1 resize-none px-2 py-1 text-[15px] leading-relaxed"
      />
      <p className="px-2 pt-1 text-xs text-mute">{plural(text.trim() ? text.trim().split(/\s+/).length : 0, 'word')}</p>
    </div>
  )
}
