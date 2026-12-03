import type { ComponentType } from 'react'
import type { Kind } from '../../lib/types'
import { CalcWidget } from './CalcWidget'
import { ChartWidget } from './ChartWidget'
import { NoteWidget } from './NoteWidget'
import { ProgressWidget } from './ProgressWidget'
import type { WidgetProps } from './shared'
import { TasksWidget } from './TasksWidget'
import { TextWidget } from './TextWidget'

export const BODIES: Record<Kind, ComponentType<WidgetProps>> = {
  text: TextWidget,
  note: NoteWidget,
  calc: CalcWidget,
  chart: ChartWidget,
  tasks: TasksWidget,
  progress: ProgressWidget,
}
