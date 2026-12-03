import type { Doc } from './types'

/** A change to the document: set the value at a path, or delete it when value is undefined. */
export type Patch = [path: string[], value?: unknown]

export type Pick = 'local' | 'remote'
export type Clash = { key: string; path: string[]; base: unknown; local: unknown; remote: unknown }

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]))
  if (!isMap(a) || !isMap(b)) return false
  const k = Object.keys(a)
  return k.length === Object.keys(b).length && k.every((x) => x in b && same(a[x], b[x]))
}

function setIn(o: any, [k, ...rest]: string[], v: unknown): any {
  // a patch inside something that no longer exists (widget removed elsewhere) is dropped
  if (rest.length && !isMap(o[k])) return o
  const c = { ...o }
  if (rest.length) c[k] = setIn(o[k], rest, v)
  else if (v === undefined) delete c[k]
  else c[k] = v
  return c
}

/** Applies patches without mutating. Patches only set or delete, so applying twice is harmless. */
export const patch = <T>(o: T, ps: Patch[]): T => ps.reduce((acc, [p, v]) => setIn(acc, p, v), o)

export const EMPTY: Doc = { title: '', stage: 'plan', widgets: {} }

/**
 * Three-way merge. `base` is the last version both sides had.
 * - changed on one side only: that change is taken
 * - changed the same way on both: taken once
 * - changed differently: a clash. Objects are merged key by key first, so only real overlaps clash.
 * Deterministic: with no pick, the local value stays until the user chooses.
 */
export function merge(base: Doc, local: Doc, remote: Doc, picks: Record<string, Pick> = {}) {
  const clashes: Clash[] = []
  const walk = (b: any, l: any, r: any, path: string[]): any => {
    if (same(l, r) || same(r, b)) return l
    if (same(l, b)) return r
    if (isMap(l) && isMap(r)) {
      const bb: any = isMap(b) ? b : {}
      const out: Record<string, unknown> = {}
      for (const k of new Set([...Object.keys(l), ...Object.keys(r), ...Object.keys(bb)])) {
        const v = walk(bb[k], l[k], r[k], [...path, k])
        if (v !== undefined) out[k] = v
      }
      return out
    }
    const key = path.join('/')
    clashes.push({ key, path, base: b, local: l, remote: r })
    return picks[key] === 'remote' ? r : l
  }
  return { doc: walk(base, local, remote, []) as Doc, clashes }
}
