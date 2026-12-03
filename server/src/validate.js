import { z } from 'zod'
import { fail } from './errors.js'

export const STAGES = ['plan', 'build', 'review', 'ship']
const KINDS = ['text', 'note', 'calc', 'chart', 'tasks', 'progress']
const COLORS = ['slate', 'blue', 'green', 'amber', 'rose', 'violet']
const BANNED = ['__proto__', 'constructor', 'prototype']

export const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
const num = z.number().min(0).max(20000)
const name = z.string().trim().min(1).max(60)

// object keys inside widget data become MongoDB field names, so keep them plain
function safe(v, d = 0) {
  if (d > 8) return false
  if (Array.isArray(v)) return v.every((x) => safe(x, d + 1))
  if (v && typeof v === 'object') {
    return Object.entries(v).every(([k, x]) => id.safeParse(k).success && !BANNED.includes(k) && safe(x, d + 1))
  }
  return true
}

const widget = z.strictObject({
  id,
  type: z.enum(KINDS),
  title: z.string().max(120),
  color: z.enum(COLORS),
  pos: z.tuple([num, num]),
  size: z.tuple([num, num]),
  data: z.record(z.string(), z.any()),
})

const doc = z
  .strictObject({
    title: z.string().max(120),
    stage: z.enum(STAGES),
    widgets: z.record(id, widget),
  })
  .refine((d) => Object.keys(d.widgets).length <= 100, 'A workspace can hold 100 widgets')
  .refine((d) => safe(d), 'Widget data contains an unsupported field name')

const email = z.string().trim().toLowerCase().pipe(z.email().max(120))

export const registerBody = z.object({ name, email, password: z.string().min(8, 'Use at least 8 characters').max(72) })
export const loginBody = z.object({ email, password: z.string().min(1).max(72) })
export const profileBody = z.object({ name })

export const pushBody = z.object({
  baseVersion: z.number().int().min(0),
  doc,
  pushId: id,
  deviceId: id,
  deviceName: name,
  ops: z.array(z.object({ id, text: z.string().min(1).max(200), at: z.number().int().positive() })).max(500).default([]),
})

const view = z.object({
  page: z.string().max(200),
  selected: id.nullable(),
  editing: z.object({ wid: id, field: id, s: z.number().int().nullable(), e: z.number().int().nullable() }).nullable(),
  scroll: z.tuple([z.number(), z.number()]),
  panel: z.enum(['inspect', 'sync']).nullable(),
  layout: z.enum(['auto', 'canvas', 'list']),
  at: z.number(),
})

export const sessionBody = z.object({
  workspaceId: id,
  deviceId: id,
  deviceName: name,
  deviceKind: z.enum(['desktop', 'tablet', 'phone']),
  lastActiveAt: z.number().int().positive(),
  workflowStage: z.enum(STAGES),
  syncStatus: z.enum(['synced', 'pending', 'offline', 'conflict']),
  pending: z.number().int().min(0),
  view,
})

export const presenceBody = z.object({
  id,
  name,
  kind: z.enum(['desktop', 'tablet', 'phone']),
  wid: id.nullable(),
  selected: id.nullable(),
})

export function parse(schema, v) {
  const r = schema.safeParse(v ?? {})
  if (r.success) return r.data
  const i = r.error.issues[0]
  throw fail(400, i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)
}
