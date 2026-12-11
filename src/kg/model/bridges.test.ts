import { describe, expect, it } from 'vitest'

import { bridges, sharedOnly } from './bridges'
import { collapseVersions } from './collapse'
import { ASTHMA, bmiKg, COPD, COPD_EARLY, ICARE, MIXED, ROMICAT, STUDIES, unseeded } from '../test-fixtures'
import type { KgGraph } from './types'
import { fromKgList } from './wire'

const COHORT_STUDIES = ['phs003968.v1.p1', ROMICAT, ICARE] // each with variables on two seeds

describe('bridges', () => {
  it('finds the studies with variables on two seeds (real asthma studies + asthma/COPD cohort)', () => {
    expect([...bridges(MIXED)].sort()).toEqual(COHORT_STUDIES)
  })

  it("doesn't count concepts nobody asked about (real BMI variables: every one on 3 synonyms)", () => {
    const g = fromKgList(unseeded(bmiKg))!
    expect(g.nodes.some((n) => n.seed)).toBe(false)
    expect(bridges(g).size).toBe(0)
  })

  it('counts only seeds when there are other concepts too', () => {
    const g: KgGraph = {
      nodes: [
        { id: 'A', label: 'a', type: 'concept', seed: true },
        { id: 'S', label: 'synonym of a', type: 'concept' },
        { id: 'v', label: 'v', type: 'variable' },
      ],
      edges: [
        { source: 'v', target: 'A' },
        { source: 'v', target: 'S' },
      ],
    }
    expect(bridges(g).size).toBe(0)
  })

  it('finds none with a single seed (real asthma studies)', () => {
    expect(bridges(STUDIES).size).toBe(0)
  })

  it('counts a study whose releases only become shared once merged', () => {
    const g: KgGraph = {
      nodes: [
        { id: 'A', label: 'a', type: 'concept', seed: true },
        { id: 'B', label: 'b', type: 'concept', seed: true },
        { id: 'phv1.v1.p1', label: 'v1', type: 'variable' },
        { id: 'phv2.v1.p2', label: 'v2', type: 'variable' },
        { id: 'phs1.v1.p1', label: 's', type: 'study' },
        { id: 'phs1.v2.p2', label: 's', type: 'study' },
      ],
      edges: [
        { source: 'phv1.v1.p1', target: 'A' },
        { source: 'phv1.v1.p1', target: 'phs1.v1.p1' },
        { source: 'phv2.v1.p2', target: 'B' },
        { source: 'phv2.v1.p2', target: 'phs1.v2.p2' },
      ],
    }
    expect(bridges(g).size).toBe(0) // each release has one concept
    expect([...bridges(collapseVersions(g))]).toEqual(['phs1'])
  })

  it('counts a variable on two seeds, and its study', () => {
    const g: KgGraph = {
      nodes: [
        { id: 'A', label: 'a', type: 'concept', seed: true },
        { id: 'B', label: 'b', type: 'concept', seed: true },
        { id: 'v', label: 'copd or asthma', type: 'variable' },
        { id: 's', label: 's', type: 'study' },
      ],
      edges: [
        { source: 'v', target: 'A' },
        { source: 'v', target: 'B' },
        { source: 'v', target: 's' },
      ],
    }
    expect([...bridges(g)].sort()).toEqual(['s', 'v'])
  })

  it('does not count a concept related to other concepts', () => {
    const g: KgGraph = {
      nodes: [
        { id: 'A', label: 'a', type: 'concept', seed: true },
        { id: 'B', label: 'b', type: 'concept', seed: true },
        { id: 'C', label: 'c', type: 'concept' },
      ],
      edges: [
        { source: 'A', target: 'B', predicates: ['related_to'] },
        { source: 'A', target: 'C', predicates: ['related_to'] },
      ],
    }
    expect(bridges(g).size).toBe(0)
  })
})

describe('sharedOnly', () => {
  it('keeps the concepts, the shared studies and their variables (real asthma + COPD)', () => {
    const g = sharedOnly(MIXED)
    const ids = (t: string) => g.nodes.filter((n) => n.type === t).map((n) => n.id).sort()
    expect(ids('concept')).toEqual([ASTHMA, COPD, COPD_EARLY])
    expect(ids('study')).toEqual(COHORT_STUDIES)
    const variables = MIXED.edges.filter((e) => COHORT_STUDIES.includes(e.target)).map((e) => e.source)
    expect(ids('variable')).toEqual(variables.sort())
    const kept = new Set(g.nodes.map((n) => n.id))
    expect(g.edges.every((e) => kept.has(e.source) && kept.has(e.target))).toBe(true)
  })

  it('leaves just the concepts when nothing is shared (real asthma studies)', () => {
    expect(sharedOnly(STUDIES).nodes.map((n) => n.type)).toEqual(['concept'])
    expect(sharedOnly(STUDIES).edges).toEqual([])
  })
})
