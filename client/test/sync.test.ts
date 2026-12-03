import { describe, expect, it } from 'vitest'
import { calc } from '../src/lib/calc'
import { merge, patch, same } from '../src/lib/merge'
import type { Doc, Rec, Remote, Widget } from '../src/lib/types'
import { newView, reconcile } from '../src/sync/core'

const w = (id: string, text = ''): Widget => ({ id, type: 'text', title: id, color: 'blue', pos: [0, 0], size: [200, 200], data: { text } })
const base: Doc = { title: 'Plan', stage: 'plan', widgets: { a: w('a', 'one'), b: w('b') } }

describe('three-way merge', () => {
  it('combines changes to different fields without a clash', () => {
    const local = patch(base, [[['widgets', 'a', 'data', 'text'], 'mine'], [['stage'], 'review']])
    const remote = patch(base, [[['widgets', 'a', 'pos'], [80, 40]], [['widgets', 'c'], w('c')]])
    const m = merge(base, local, remote)
    expect(m.clashes).toHaveLength(0)
    expect(m.doc.stage).toBe('review')
    expect(m.doc.widgets.a!.data.text).toBe('mine')
    expect(m.doc.widgets.a!.pos).toEqual([80, 40])
    expect(Object.keys(m.doc.widgets).sort()).toEqual(['a', 'b', 'c'])
  })

  it('reports a clash and applies the chosen side', () => {
    const local = patch(base, [[['widgets', 'a', 'data', 'text'], 'mine']])
    const remote = patch(base, [[['widgets', 'a', 'data', 'text'], 'theirs']])
    const m = merge(base, local, remote)
    expect(m.clashes.map((c) => c.key)).toEqual(['widgets/a/data/text'])
    expect(m.doc.widgets.a!.data.text).toBe('mine')
    expect(merge(base, local, remote, { 'widgets/a/data/text': 'remote' }).doc.widgets.a!.data.text).toBe('theirs')
  })

  it('never merges half of a position', () => {
    const m = merge(base, patch(base, [[['widgets', 'a', 'pos'], [100, 0]]]), patch(base, [[['widgets', 'a', 'pos'], [0, 100]]]))
    expect(m.clashes).toHaveLength(1)
  })

  it('asks before a removal swallows an edit, in both directions', () => {
    const removed = patch(base, [[['widgets', 'a']]])
    const edited = patch(base, [[['widgets', 'a', 'data', 'text'], 'still working']])
    expect(merge(base, removed, edited).clashes).toHaveLength(1)
    expect(merge(base, edited, removed).clashes).toHaveLength(1)
    expect(merge(base, removed, edited, { 'widgets/a': 'remote' }).doc.widgets.a!.data.text).toBe('still working')
    expect(merge(base, edited, removed, { 'widgets/a': 'remote' }).doc.widgets.a).toBeUndefined()
  })

  it('lets an unopposed removal through', () => {
    expect(merge(base, patch(base, [[['widgets', 'b']]]), base).doc.widgets.b).toBeUndefined()
  })

  it('is deterministic and does not mutate its inputs', () => {
    const copy = structuredClone(base)
    const local = patch(base, [[['title'], 'L']])
    const remote = patch(base, [[['title'], 'R']])
    expect(merge(base, local, remote)).toEqual(merge(base, local, remote))
    expect(same(base, copy)).toBe(true)
  })
})

describe('reconcile', () => {
  const rec = (over: Partial<Rec>): Rec => ({ key: 'u:x', uid: 'u', id: 'x', doc: base, base, version: 3, view: newView('x'), updatedAt: 0, conflict: null, sent: null, gone: false, error: null, ...over })
  const remote = (doc: Doc, version: number, lastPush: Remote['lastPush'] = {}): Remote => ({ id: 'x', doc, version, updatedAt: new Date().toISOString(), lastPush })

  it('keeps both versions when they clash', () => {
    const mine = patch(base, [[['title'], 'Mine']])
    const out = reconcile(rec({ doc: mine }), remote(patch(base, [[['title'], 'Theirs']]), 4), 'd1')
    expect(out.event).toBe('conflict')
    expect(out.rec.doc.title).toBe('Mine')
    expect(out.rec.conflict!.doc.title).toBe('Theirs')
    expect(out.rec.version).toBe(3)
  })

  it('recognises its own upload when only the reply was lost', () => {
    const sentDoc = patch(base, [[['widgets', 'a', 'data', 'text'], 'on']])
    const typedMore = patch(base, [[['widgets', 'a', 'data', 'text'], 'one more']])
    const out = reconcile(rec({ doc: typedMore, sent: { id: 'p9', doc: sentDoc } }), remote(sentDoc, 4, { d1: { id: 'p9', version: 4 } }), 'd1')
    expect(out.rec.conflict).toBeNull()
    expect(out.rec.version).toBe(4)
    expect(out.rec.doc.widgets.a!.data.text).toBe('one more')
  })

  it('ignores stale server copies', () => {
    const r = rec({})
    expect(reconcile(r, remote(base, 2), 'd1').rec).toBe(r)
  })
})

describe('calculator', () => {
  it('follows operator precedence, brackets and percent', () => {
    expect(calc('2+3*4')).toBe(14)
    expect(calc('(2+3)×4')).toBe(20)
    expect(calc('1200 * 18%')).toBe(216)
    expect(calc('0.1+0.2')).toBe(0.3)
    expect(calc('-4 / 2')).toBe(-2)
  })
  it('rejects unfinished, unsafe and impossible input', () => {
    for (const bad of ['', '2+', '(1', '1/0', 'alert(1)', '2..3']) expect(calc(bad)).toBeNull()
  })
})
