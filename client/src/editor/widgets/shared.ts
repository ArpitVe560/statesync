import type { Widget } from '../../lib/types'
import { useEditor, type Op } from '../../store/editor'

export type WidgetProps = { w: Widget }

/** Writes one field of a widget's data. Pass a stable key so a burst of typing logs as one change. */
export function useData(w: Widget) {
  const edit = useEditor((s) => s.edit)
  return (path: string[], value: unknown, op: Op) => edit([[['widgets', w.id, 'data', ...path], value]], op)
}
