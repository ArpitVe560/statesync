import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cx, newId } from '../../lib/util'
import { byOrd, COLORS } from '../../lib/widgets'
import { useData, type WidgetProps } from './shared'

type Row = { label: string; value: string; ord: number }

function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [s, set] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const o = new ResizeObserver(([e]) => set({ w: e!.contentRect.width, h: e!.contentRect.height }))
    o.observe(ref.current!)
    return () => o.disconnect()
  }, [])
  return [ref, s] as const
}

function Plot({ rows, line, color }: { rows: [string, Row][]; line: boolean; color: string }) {
  const [ref, { w, h }] = useSize()
  const [hover, setHover] = useState<number | null>(null)
  const vals = rows.map(([, r]) => Number(r.value) || 0)
  const hi = Math.max(0, ...vals)
  const lo = Math.min(0, ...vals)
  const span = hi - lo || 1
  const top = 18
  const bottom = 18
  const y = (v: number) => top + ((hi - v) / span) * Math.max(0, h - top - bottom)
  const slot = w / Math.max(1, rows.length)
  const x = (i: number) => slot * i + slot / 2
  const bw = Math.min(28, Math.max(4, slot - 8))
  // rounded at the data end, square on the baseline
  const bar = (i: number, v: number) => {
    const a = y(0)
    const b = y(v)
    const r = Math.min(4, Math.abs(a - b), bw / 2) * (v >= 0 ? 1 : -1)
    const l = x(i) - bw / 2
    return `M${l} ${a}V${b + r}Q${l} ${b} ${l + Math.abs(r)} ${b}H${l + bw - Math.abs(r)}Q${l + bw} ${b} ${l + bw} ${b + r}V${a}Z`
  }
  const peak = vals.indexOf(hi)
  const shown = hover ?? (hi > 0 ? peak : null)
  return (
    <div ref={ref} className="relative min-h-24 flex-1">
      {!vals.some(Boolean) && <p className="absolute inset-0 flex items-center justify-center text-xs text-mute">Enter values below to draw the chart</p>}
      <svg width={w} height={h} role="img" aria-label={rows.map(([, r]) => `${r.label || 'unnamed'} ${r.value || 0}`).join(', ')} className="absolute inset-0">
        <line x1="0" x2={w} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        {line ? (
          <>
            <polyline points={vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
            {vals.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 4} fill={color} stroke="var(--surface)" strokeWidth="2" />
            ))}
          </>
        ) : (
          vals.map((v, i) => v !== 0 && <path key={i} d={bar(i, v)} fill={color} opacity={hover === null || hover === i ? 1 : 0.55} />)
        )}
        {shown !== null && vals[shown] !== undefined && (
          <text x={Math.min(w - 4, Math.max(4, x(shown)))} y={Math.max(11, y(Math.max(0, vals[shown]!)) - 6)} textAnchor={shown === 0 && slot < 60 ? 'start' : 'middle'} className="fill-ink text-[11px] font-semibold">
            {hover !== null ? `${rows[shown]![1].label || 'Row ' + (shown + 1)}: ${vals[shown]}` : vals[shown]}
          </text>
        )}
        {rows.map(([id, r], i) => (
          <g key={id} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <rect x={slot * i} y="0" width={slot} height={h} fill="transparent" />
            <text x={x(i)} y={h - 4} textAnchor="middle" className="fill-mute text-[11px]">
              {r.label.slice(0, Math.max(1, Math.floor(slot / 7)))}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

export function ChartWidget({ w }: WidgetProps) {
  const set = useData(w)
  const rows = byOrd<Row>(w.data.rows)
  const op = { text: `Chart edited: “${w.title}”`, key: `chart:${w.id}` }
  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <div role="group" aria-label="Chart style" className="flex gap-1 self-end text-xs">
        {['bar', 'line'].map((s) => (
          <button key={s} type="button" aria-pressed={w.data.style === s} onClick={() => set(['style'], s, op)} className={cx('rounded-md px-2 py-0.5 capitalize', w.data.style === s ? 'bg-sunken font-semibold' : 'text-mute')}>
            {s}
          </button>
        ))}
      </div>
      <Plot rows={rows} line={w.data.style === 'line'} color={COLORS[w.color]} />
      <div className="max-h-[40%] shrink-0 overflow-y-auto">
        {rows.map(([id, r], i) => (
          <div key={id} className="flex items-center gap-1 text-[13px]">
            <input data-f={`label-${id}`} aria-label={`Row ${i + 1} label`} value={r.label} maxLength={40} placeholder={`Row ${i + 1}`} onChange={(e) => set(['rows', id, 'label'], e.target.value, op)} className="bare px-1.5 py-0.5" />
            <input data-f={`value-${id}`} aria-label={`Row ${i + 1} value`} value={r.value} inputMode="decimal" maxLength={14} placeholder="0" onChange={(e) => set(['rows', id, 'value'], e.target.value.replace(/[^\d.-]/g, ''), op)} className="bare max-w-24 px-1.5 py-0.5 text-right tabular-nums" />
            <button type="button" aria-label={`Remove row ${i + 1}`} onClick={() => set(['rows', id], undefined, op)} className="rounded p-1 text-mute hover:text-bad">
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        {rows.length < 12 && (
          <button type="button" onClick={() => set(['rows', newId()], { label: '', value: '', ord: Date.now() }, op)} className="flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-accent">
            <Plus className="size-3.5" /> Add row
          </button>
        )}
      </div>
    </div>
  )
}
