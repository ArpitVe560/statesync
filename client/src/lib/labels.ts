import type { Clash } from './merge'
import type { Doc, Widget } from './types'
import { stageName } from './widgets'

const FIELDS: Record<string, string> = {
  text: 'text',
  note: 'note',
  expr: 'calculation',
  draft: 'unfinished task',
  value: 'progress',
  style: 'chart style',
  items: 'tasks',
  rows: 'chart values',
  history: 'calculation history',
}
const PROPS: Record<string, string> = { title: 'name', pos: 'position', size: 'size', color: 'colour' }

/** Plain-language name of the field two devices disagree on. */
export function fieldName(c: Clash, ...docs: Doc[]): string {
  const [a, wid, b, data, item, sub] = c.path
  if (a === 'title') return 'Workspace name'
  if (a === 'stage') return 'Workflow stage'
  const w = docs.map((d) => d.widgets[wid!]).find(Boolean)
  const t = `“${w?.title || 'Untitled widget'}”`
  if (!b) return `${t} was removed on one device and changed on the other`
  if (b !== 'data') return `${t} ${PROPS[b] ?? b}`
  if (!item) return `${t} ${FIELDS[data!] ?? data}`
  if (data === 'items') return `${t} ${sub === 'done' ? 'task checkbox' : 'task'}`
  if (data === 'rows') return `${t} chart ${sub ?? 'row'}`
  return `${t} ${FIELDS[data!] ?? data}`
}

export function summary(w: Widget): string {
  const d = w.data
  if (w.type === 'text' || w.type === 'note') return d.text || 'Empty'
  if (w.type === 'calc') return d.expr || 'No expression'
  if (w.type === 'tasks') return Object.values<any>(d.items ?? {}).map((i) => `${i.done ? '☑' : '☐'} ${i.text}`).join('\n') || 'No tasks'
  if (w.type === 'chart') return Object.values<any>(d.rows ?? {}).map((r) => `${r.label || 'unnamed'}: ${r.value || 0}`).join('\n')
  return `${d.value ?? 0}% ${d.note ?? ''}`
}

/** Readable form of one side of a conflict. */
export function show(c: Clash, v: unknown): string {
  if (v === undefined) return 'Removed'
  const last = c.path[c.path.length - 1]
  if (c.path[0] === 'stage') return stageName(v as Doc['stage'])
  if (c.path.length === 2) return `Kept, containing:\n${summary(v as Widget)}`
  if (last === 'pos') return `${(v as number[])[0]} px from the left, ${(v as number[])[1]} px from the top`
  if (last === 'size') return `${(v as number[])[0]} × ${(v as number[])[1]} px`
  if (last === 'done') return v ? 'Done' : 'Not done'
  if (last === 'value' && c.path[3] !== 'rows') return `${v}%`
  if (v === '') return 'Empty'
  if (typeof v === 'object') {
    const o = v as any
    if ('text' in o) return `${o.done ? '☑' : '☐'} ${o.text}`
    if ('label' in o) return `${o.label || 'unnamed'}: ${o.value || 0}`
    if ('expr' in o) return `${o.expr} = ${o.result}`
    return JSON.stringify(v, null, 2)
  }
  return String(v)
}
