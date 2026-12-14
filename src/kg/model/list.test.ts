import { describe, expect, it } from 'vitest'

import { conceptList, studyList } from './list'
import { ASTHMA, CAMP, COPD, COPD_EARLY, ICARE, MIXED, RELATED, ROMICAT, STUDIES } from '../test-fixtures'

describe('studyList', () => {
  it('groups every variable under its study (real asthma studies)', () => {
    const list = studyList(STUDIES)
    expect(list).toHaveLength(5)
    expect(list.flatMap((s) => s.variables)).toHaveLength(15)
    const camp = list.find((s) => s.study.id === CAMP)!
    expect(camp.variables.map((v) => v.variable.id).sort()).toEqual([
      'phs004733_AA129.v1.p1',
      'phs004733_AA131.v1.p1',
      'phs004733_AA141C.v1.p1',
    ])
    expect(camp.concepts.map((c) => c.id)).toEqual([ASTHMA])
  })

  it('sorts studies by name when they cover the same concepts', () => {
    const names = studyList(STUDIES).map((s) => s.study!.label)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  })

  it('puts studies shared by several concepts first (real asthma studies + asthma/COPD cohort)', () => {
    const list = studyList(MIXED)
    expect(list.slice(0, 3).map((s) => s.study!.id).sort()).toEqual(['phs003968.v1.p1', ROMICAT, ICARE])
    expect(list[0].study!.id).toBe(ICARE) // then by name: "Improved Cardiovascular Risk …"
    expect(list[0].concepts.map((c) => c.id)).toEqual([ASTHMA, COPD_EARLY]) // graph order
    expect(list.slice(3).every((s) => s.concepts.length === 1)).toBe(true)
  })

  it('groups each study\'s variables by concept', () => {
    const shared = studyList(MIXED).find((s) => s.study.id === ROMICAT)!
    expect(shared.byConcept.map((g) => g.concept?.id)).toEqual([ASTHMA, COPD])
    expect(shared.byConcept.reduce((a, g) => a + g.variables.length, 0)).toBe(shared.variables.length) // none on both here
    for (const g of shared.byConcept) expect(g.variables.every((v) => v.concepts.includes(g.concept!))).toBe(true)
    // one concept: one group per study, holding all its variables
    for (const s of studyList(STUDIES)) expect(s.byConcept.map((g) => g.variables.length)).toEqual([s.variables.length])
  })

  it('puts a variable on two concepts in both groups', () => {
    const [s] = studyList({
      nodes: [
        { id: 'A', label: 'a', type: 'concept' },
        { id: 'B', label: 'b', type: 'concept' },
        { id: 'v', label: 'copd or asthma', type: 'variable' },
        { id: 'S', label: 's', type: 'study' },
      ],
      edges: [
        { source: 'v', target: 'A' },
        { source: 'v', target: 'B' },
        { source: 'v', target: 'S' },
      ],
    })
    expect(s.variables).toHaveLength(1)
    expect(s.byConcept.map((g) => [g.concept?.id, g.variables.length])).toEqual([['A', 1], ['B', 1]])
  })

  it("carries each variable's concepts (real asthma studies)", () => {
    const v = studyList(STUDIES).flatMap((s) => s.variables).find((v) => v.variable.id === 'phs004733_AA129.v1.p1')!
    expect(v.concepts.map((c) => c.id)).toEqual([ASTHMA])
  })

  it('leaves out variables with no study (Dug always gives one)', () => {
    const list = studyList({
      nodes: [
        { id: 'C', label: 'c', type: 'concept' },
        { id: 'v0', label: 'loose', type: 'variable' },
        { id: 'v1', label: 'kept', type: 'variable' },
        { id: 'S', label: 's', type: 'study' },
      ],
      edges: [
        { source: 'v0', target: 'C' },
        { source: 'v1', target: 'C' },
        { source: 'v1', target: 'S' },
      ],
    })
    expect(list.map((s) => s.study.id)).toEqual(['S'])
    expect(list[0].variables.map((v) => v.variable.id)).toEqual(['v1'])
  })

  it('ranks studies by the seeds they cover, not synonyms', () => {
    const list = studyList({
      nodes: [
        { id: 'A', label: 'a', type: 'concept', seed: true },
        { id: 'B', label: 'b', type: 'concept', seed: true },
        { id: 'A2', label: 'synonym of a', type: 'concept' },
        { id: 'A3', label: 'another synonym', type: 'concept' },
        { id: 'v1', label: 'v1', type: 'variable' },
        { id: 'v2', label: 'v2', type: 'variable' },
        { id: 'S1', label: 'a study', type: 'study' }, // a and both synonyms: 3 concepts, 1 seed
        { id: 'S2', label: 'b study', type: 'study' }, // a and b: 2 concepts, 2 seeds
      ],
      edges: [
        { source: 'v1', target: 'A' },
        { source: 'v1', target: 'A2' },
        { source: 'v1', target: 'A3' },
        { source: 'v1', target: 'S1' },
        { source: 'v2', target: 'A' },
        { source: 'v2', target: 'B' },
        { source: 'v2', target: 'S2' },
      ],
    })
    expect(list.map((s) => s.study.id)).toEqual(['S2', 'S1'])
  })
})

describe('conceptList', () => {
  it('lists the concepts, the one asked about first (real asthma related concepts)', () => {
    const list = conceptList(RELATED)
    expect(studyList(RELATED)).toEqual([]) // no variables: nothing to list by study
    expect(list[0].id).toBe(ASTHMA)
    expect(list).toHaveLength(RELATED.nodes.length)
  })
})
