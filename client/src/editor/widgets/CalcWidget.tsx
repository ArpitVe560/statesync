import { Delete } from 'lucide-react'
import { calc } from '../../lib/calc'
import { cx, newId } from '../../lib/util'
import { useEditor } from '../../store/editor'
import { useData, type WidgetProps } from './shared'

const KEYS = ['(', ')', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '⌫', '=']
type Past = { expr: string; result: number; at: number }

export function CalcWidget({ w }: WidgetProps) {
  const set = useData(w)
  const edit = useEditor((s) => s.edit)
  const expr: string = w.data.expr ?? ''
  const result = calc(expr)
  const history = Object.entries<Past>(w.data.history ?? {}).sort((a, b) => b[1].at - a[1].at)

  // the half-typed expression is saved too, so it survives a refresh or a device change
  const type = (v: string) => set(['expr'], v.slice(0, 200), { text: `Calculation edited in “${w.title}”`, key: `expr:${w.id}` })

  function keep() {
    if (result === null) return
    const base = ['widgets', w.id, 'data']
    edit(
      [
        [[...base, 'history', newId()], { expr, result, at: Date.now() }],
        [[...base, 'expr'], ''],
        ...history.slice(19).map(([id]) => [[...base, 'history', id]] as [string[]]),
      ],
      { text: `Calculated ${expr} = ${result}` },
    )
  }

  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <div className="rounded-lg bg-sunken px-3 py-2">
        <input
          data-f="expr"
          aria-label={`${w.title} expression`}
          value={expr}
          inputMode="decimal"
          autoComplete="off"
          placeholder="1200 * 1.18"
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && keep()}
          className="w-full bg-transparent text-right font-mono text-sm outline-none placeholder:text-mute/60"
        />
        <output data-testid="calc-result" className={cx('block truncate text-right font-mono text-2xl font-semibold', result === null && 'text-mute/50')}>
          {result ?? (expr ? '…' : '0')}
        </output>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={k === '⌫' ? 'Delete last character' : k === '=' ? 'Save result' : k}
            onClick={() => (k === '=' ? keep() : type(k === '⌫' ? expr.slice(0, -1) : expr + k))}
            className={cx('flex h-7 items-center justify-center rounded-md font-mono text-sm transition', k === '=' ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-sunken')}
          >
            {k === '⌫' ? <Delete className="size-4" /> : k}
          </button>
        ))}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto font-mono text-xs">
        {history.map(([id, h]) => (
          <li key={id}>
            <button type="button" title="Use this result" onClick={() => type(String(h.result))} className="flex w-full justify-between gap-2 rounded px-1 py-0.5 text-mute hover:bg-sunken hover:text-ink">
              <span className="truncate">{h.expr}</span>
              <span>= {h.result}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
