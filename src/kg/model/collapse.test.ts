import { describe, expect, it } from 'vitest'

import { baseId, collapseVersions } from './collapse'
import { count, current, MIXED } from '../test-fixtures'
import type { KgGraph } from './types'

describe('baseId', () => {
  it('strips the dbGaP version', () => {
    expect(baseId('phs000007.v34.p15')).toBe('phs000007')
    expect(baseId('phv00001546.v1.p12')).toBe('phv00001546')
  })

  it('leaves ids without one alone', () => {
    expect(baseId('MONDO:0005453')).toBe('MONDO:0005453')
    expect(baseId('phs000007')).toBe('phs000007')
  })
})

// Dug can name a study and its variables in more than one release (the previous server did:
// Framingham's v31 and v34). Today's real results have one each, so made by hand.
const HEART = 'MONDO:0005453' // congenital heart disease
const RELEASES: KgGraph = {
  nodes: [
    { id: HEART, label: 'congenital heart disease', type: 'concept' },
    { id: 'phv00001546.v1.p15', label: 'FC219', type: 'variable' },
    { id: 'phv00001546.v1.p12', label: 'FC219', type: 'variable' },
    { id: 'phv00001350.v1.p15', label: 'FB230', type: 'variable' },
    { id: 'phv00202373.v1.p1', label: 'F33ANGHRTHSP', type: 'variable' },
    { id: 'phv00202361.v1.p1', label: 'F33ANGHRTHSP', type: 'variable' },
    { id: 'phs000007.v34.p15', label: 'Framingham Cohort', type: 'study' },
    { id: 'phs000007.v31.p12', label: 'Framingham Cohort', type: 'study' },
    { id: 'phs000200.v12.p1', label: "Women's Health Initiative", type: 'study' },
  ],
  edges: [
    ['phv00001546.v1.p15', 'phs000007.v34.p15'],
    ['phv00001546.v1.p12', 'phs000007.v31.p12'],
    ['phv00001350.v1.p15', 'phs000007.v34.p15'],
    ['phv00202373.v1.p1', 'phs000200.v12.p1'],
    ['phv00202361.v1.p1', 'phs000200.v12.p1'],
  ].flatMap(([variable, study]) => [
    { source: variable, target: HEART },
    { source: variable, target: study },
  ]),
}

describe('collapseVersions', () => {
  it('merges releases of a study and its variables', () => {
    const g = collapseVersions(RELEASES)
    // FC219 is in two Framingham releases; Framingham itself is two
    expect([count(g, 'concept'), count(g, 'variable'), count(g, 'study')]).toEqual([1, 4, 2])
    expect(g.edges).toHaveLength(8) // each variable: one edge to the concept, one to its study
    expect(g.nodes.find((n) => n.id === 'phs000007')).toEqual({
      id: 'phs000007',
      label: 'Framingham Cohort',
      type: 'study',
      versions: ['phs000007.v34.p15', 'phs000007.v31.p12'],
    })
    expect(g.nodes.find((n) => n.id === 'phv00001546')?.versions).toEqual(['phv00001546.v1.p15', 'phv00001546.v1.p12'])
  })

  it('keeps same-named variables with different accessions apart', () => {
    const g = collapseVersions(RELEASES)
    expect(g.nodes.filter((n) => n.label === 'F33ANGHRTHSP').map((n) => n.id)).toEqual(['phv00202373', 'phv00202361'])
  })

  it('gives every study and variable its versions, and concepts none (real Dug results)', () => {
    const graphs = Object.values(current).filter((g) => g !== null) // a title match only: no graph (yet)
    for (const n of [RELEASES, ...graphs].flatMap((g) => collapseVersions(g).nodes)) {
      if (n.type === 'concept') expect(n.versions).toBeUndefined()
      else expect(n.versions?.length).toBeGreaterThan(0)
    }
  })

  it('leaves a graph with one release of each as it was, but for the ids (real asthma + COPD)', () => {
    const g = collapseVersions(MIXED)
    expect(['concept', 'variable', 'study'].map((t) => count(g, t))).toEqual(
      ['concept', 'variable', 'study'].map((t) => count(MIXED, t)),
    )
    expect(g.edges).toHaveLength(MIXED.edges.length)
    expect(g.nodes.find((n) => n.id === 'phs004665')?.versions).toEqual(['phs004665.v1.p1'])
  })

  it("keeps edges' predicates, merging those of releases that become one pair", () => {
    const g = collapseVersions({
      nodes: [
        { id: 'C', label: 'c', type: 'concept' },
        { id: 'D', label: 'd', type: 'concept' },
        { id: 'phv1.v1.p1', label: 'V', type: 'variable' },
        { id: 'phv1.v1.p2', label: 'V', type: 'variable' },
      ],
      edges: [
        { source: 'C', target: 'D', predicates: ['treats', 'related_to'] },
        { source: 'phv1.v1.p1', target: 'C', predicates: ['a'] },
        { source: 'phv1.v1.p2', target: 'C', predicates: ['a', 'b'] },
      ],
    })
    expect(g.edges).toEqual([
      { source: 'C', target: 'D', predicates: ['treats', 'related_to'] },
      { source: 'phv1', target: 'C', predicates: ['a', 'b'] },
    ])
  })

  it('re-points and deduplicates edges', () => {
    const g = collapseVersions({
      nodes: [
        { id: 'C', label: 'c', type: 'concept' },
        { id: 'phv1.v1.p1', label: 'V', type: 'variable' },
        { id: 'phv1.v1.p2', label: 'V', type: 'variable' },
        { id: 'phs1.v1.p1', label: 'S', type: 'study' },
        { id: 'phs1.v2.p2', label: 'S', type: 'study' },
      ],
      edges: [
        { source: 'phv1.v1.p1', target: 'C' },
        { source: 'phv1.v1.p1', target: 'phs1.v1.p1' },
        { source: 'phv1.v1.p2', target: 'C' },
        { source: 'phv1.v1.p2', target: 'phs1.v2.p2' },
      ],
    })
    expect(g.edges).toEqual([
      { source: 'phv1', target: 'C' },
      { source: 'phv1', target: 'phs1' },
    ])
  })

  it('does not modify its input', () => {
    const before = JSON.stringify(RELEASES)
    collapseVersions(RELEASES)
    expect(JSON.stringify(RELEASES)).toBe(before)
  })
})
