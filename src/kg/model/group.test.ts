import { describe, expect, it } from 'vitest'

import { groupSynonyms } from './group'
import { BMI, bmiKg, RELATED, unseeded } from '../test-fixtures'
import type { KgGraph } from './types'
import { fromKgList } from './wire'

// BMI variables, every one linked to the same 3 concepts; nobody asked about them here
const SYNONYMS = fromKgList(unseeded(bmiKg))!

describe('groupSynonyms', () => {
  it('merges synonyms into one node (real BMI variables)', () => {
    const g = groupSynonyms(SYNONYMS)
    const concepts = g.nodes.filter((n) => n.type === 'concept')
    expect(concepts).toHaveLength(1)
    const [group] = concepts
    const first = SYNONYMS.nodes.find((n) => n.type === 'concept')!
    expect(group.id).toBe(first.id)
    expect(group.label).toBe(`${first.label} + 2 more`)
    expect(group.grouped?.map((c) => c.id)).toEqual(SYNONYMS.nodes.filter((n) => n.type === 'concept').map((n) => n.id))
    // one edge from each variable to the group, none left to the others
    const variables = g.nodes.filter((n) => n.type === 'variable')
    const toConcepts = g.edges.filter((e) => e.target === group.id)
    expect(toConcepts).toHaveLength(variables.length)
    expect(g.edges.filter((e) => g.nodes.find((n) => n.id === e.target)?.type === 'concept')).toEqual(toConcepts)
  })

  it('never merges concepts that were asked about (real BMI variables: their 3 concepts are seeds)', () => {
    expect(groupSynonyms(BMI).nodes.filter((n) => n.type === 'concept')).toHaveLength(3)
  })

  it('leaves concepts without variables alone (real related concepts: a star)', () => {
    expect(groupSynonyms(RELATED)).toBe(RELATED)
  })

  const mesh = (extra: Partial<Record<'A' | 'B' | 'C', object>> = {}): KgGraph => ({
    nodes: [
      { id: 'A', label: 'a', type: 'concept', ...extra.A },
      { id: 'B', label: 'b', type: 'concept', ...extra.B },
      { id: 'C', label: 'c', type: 'concept', ...extra.C },
      { id: 'v1', label: 'v1', type: 'variable' },
      { id: 'v2', label: 'v2', type: 'variable' },
    ],
    edges: ['A', 'B', 'C'].flatMap((c) => [
      { source: 'v1', target: c, predicates: [`p${c}`] },
      { source: 'v2', target: c },
    ]),
  })

  it("keeps every predicate of the merged concepts' edges", () => {
    const g = groupSynonyms(mesh())
    expect(g.edges).toEqual([
      { source: 'v1', target: 'A', predicates: ['pA', 'pB', 'pC'] },
      { source: 'v2', target: 'A' },
    ])
  })

  it('never merges a seed: it stays on its own, the others group', () => {
    const g = groupSynonyms(mesh({ A: { seed: true } }))
    expect(g.nodes.filter((n) => n.type === 'concept').map((n) => [n.id, n.label])).toEqual([
      ['A', 'a'],
      ['B', 'b + 1 more'],
    ])
  })

  it('keeps concepts with different neighbours apart', () => {
    const g = mesh()
    g.edges = g.edges.filter((e) => !(e.source === 'v2' && e.target === 'C')) // C: only v1
    expect(groupSynonyms(g).nodes.filter((n) => n.type === 'concept').map((n) => n.label)).toEqual(['a + 1 more', 'c'])
  })

  it('leaves the input alone', () => {
    const g = mesh()
    const before = JSON.stringify(g)
    groupSynonyms(g)
    expect(JSON.stringify(g)).toBe(before)
  })
})
