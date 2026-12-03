import { X } from 'lucide-react'
import { cx, newId } from '../../lib/util'
import { byOrd } from '../../lib/widgets'
import { useEditor } from '../../store/editor'
import { useData, type WidgetProps } from './shared'

type Task = { text: string; done: boolean; ord: number }

// tasks are keyed by id, so two devices adding or ticking different tasks merge cleanly
export function TasksWidget({ w }: WidgetProps) {
  const set = useData(w)
  const edit = useEditor((s) => s.edit)
  const items = byOrd<Task>(w.data.items)
  const draft: string = w.data.draft ?? ''

  function add() {
    if (!draft.trim()) return
    const base = ['widgets', w.id, 'data']
    edit(
      [
        [[...base, 'items', newId()], { text: draft.trim(), done: false, ord: Date.now() }],
        [[...base, 'draft'], ''],
      ],
      { text: `Task added: “${draft.trim().slice(0, 60)}”` },
    )
  }

  return (
    <div className="flex h-full flex-col p-3">
      <p className="text-xs text-mute">{items.filter(([, t]) => t.done).length} of {items.length} done</p>
      <ul className="my-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto">
        {items.map(([id, t]) => (
          <li key={id} className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={`Done: ${t.text}`}
              checked={t.done}
              onChange={(e) => set(['items', id, 'done'], e.target.checked, { text: `${e.target.checked ? 'Completed' : 'Reopened'} “${t.text.slice(0, 60)}”` })}
              className="size-4 shrink-0 accent-(--accent)"
            />
            <input
              data-f={`item-${id}`}
              aria-label="Task"
              value={t.text}
              maxLength={200}
              onChange={(e) => set(['items', id, 'text'], e.target.value, { text: `Task edited in “${w.title}”`, key: `item:${id}` })}
              className={cx('bare px-1.5 py-0.5 text-sm', t.done && 'text-mute line-through')}
            />
            <button type="button" aria-label={`Delete task ${t.text}`} onClick={() => set(['items', id], undefined, { text: `Task deleted: “${t.text.slice(0, 60)}”` })} className="rounded p-1 text-mute hover:text-bad">
              <X className="size-3.5" />
            </button>
          </li>
        ))}
        {!items.length && <li className="py-2 text-sm text-mute">No tasks yet.</li>}
      </ul>
      <input
        data-f="draft"
        aria-label={`New task in ${w.title}`}
        value={draft}
        maxLength={200}
        placeholder="Add a task and press Enter"
        enterKeyHint="done"
        onChange={(e) => set(['draft'], e.target.value, { text: `Drafting a task in “${w.title}”`, key: `draft:${w.id}` })}
        onKeyDown={(e) => e.key === 'Enter' && add()}
        className="input h-9"
      />
    </div>
  )
}
