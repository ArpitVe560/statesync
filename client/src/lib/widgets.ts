import { BarChart3, Calculator, FileText, Gauge, ListChecks, StickyNote } from 'lucide-react'
import type { Color, Kind, Stage, Widget } from './types'
import { newId } from './util'

export const STAGES: { id: Stage; name: string; hint: string }[] = [
  { id: 'plan', name: 'Plan', hint: 'Decide what this workspace needs to answer.' },
  { id: 'build', name: 'Build', hint: 'Add widgets and arrange them.' },
  { id: 'review', name: 'Review', hint: 'Check the text and the numbers.' },
  { id: 'ship', name: 'Ship', hint: 'Finish up and hand it over.' },
]
export const stageName = (s: Stage) => STAGES.find((x) => x.id === s)?.name ?? s

export const COLORS: Record<Color, string> = {
  slate: '#64748b',
  blue: '#3563e9',
  green: '#1f9163',
  amber: '#c67b12',
  rose: '#d04473',
  violet: '#7c5cd6',
}

export const KINDS: Record<Kind, { name: string; icon: typeof FileText; color: Color; size: [number, number]; min: [number, number]; data: () => Widget['data'] }> = {
  text: { name: 'Text', icon: FileText, color: 'slate', size: [384, 256], min: [224, 160], data: () => ({ text: '' }) },
  note: { name: 'Note', icon: StickyNote, color: 'amber', size: [248, 224], min: [176, 136], data: () => ({ text: '' }) },
  calc: { name: 'Calculator', icon: Calculator, color: 'violet', size: [272, 376], min: [232, 304], data: () => ({ expr: '', history: {} }) },
  chart: { name: 'Chart', icon: BarChart3, color: 'blue', size: [392, 344], min: [280, 280], data: () => ({ style: 'bar', rows: { [newId()]: { label: '', value: '', ord: 0 } } }) },
  tasks: { name: 'Task list', icon: ListChecks, color: 'green', size: [312, 304], min: [240, 200], data: () => ({ items: {}, draft: '' }) },
  progress: { name: 'Progress', icon: Gauge, color: 'rose', size: [296, 224], min: [224, 192], data: () => ({ value: 0, note: '' }) },
}

export const GRID = 8
export const snap = (n: number) => Math.max(0, Math.round(n / GRID) * GRID)

/** First free spot, scanning left to right, then down, starting near the visible corner. */
export function freeSpot(ws: Widget[], [w, h]: [number, number], from: [number, number]): [number, number] {
  const [x0, y0] = [snap(from[0]) + 24, snap(from[1]) + 24]
  for (let y = y0; y < y0 + 4000; y += 40) {
    for (let x = x0; x <= x0 + 880 - Math.min(w, 880); x += 40) {
      if (!ws.some((o) => x < o.pos[0] + o.size[0] + 16 && x + w + 16 > o.pos[0] && y < o.pos[1] + o.size[1] + 16 && y + h + 16 > o.pos[1])) {
        return [x, y]
      }
    }
  }
  return [x0, y0]
}

export function makeWidget(type: Kind, ws: Widget[], from: [number, number]): Widget {
  const k = KINDS[type]
  const n = ws.filter((w) => w.type === type).length
  return { id: newId(), type, title: n ? `${k.name} ${n + 1}` : k.name, color: k.color, pos: freeSpot(ws, k.size, from), size: k.size, data: k.data() }
}

/** Reading order, used by the stacked layout on narrow screens. */
export const ordered = (ws: Record<string, Widget>) => Object.values(ws).sort((a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0] || a.id.localeCompare(b.id))

export const byOrd = <T extends { ord: number }>(m: Record<string, T> | undefined) =>
  Object.entries(m ?? {}).sort((a, b) => a[1].ord - b[1].ord || a[0].localeCompare(b[0]))
