import { describe, expect, it } from 'vitest'

import { ASTHMA, bmiKg, CAMP, cohortKg, COPD, COPD_EARLY, count, current, currentKg, mf4Kg, relatedKg, studiesKg, unseeded } from '../test-fixtures'
import type { KgGraph } from './types'
import { fromKgList, kgLabel, kgParts, type KgWireEntry } from './wire'

describe('fromKgList', () => {
  it("merges the interceptor's per-call graphs into the same graph as before", () => {
    expect(Object.keys(current).sort()).toEqual(Object.keys(currentKg).sort()) // each of today's results, merged
    expect(Object.keys(current)).toContain('find_studies')
    const pairs = Object.keys(current).map((tool): [KgWireEntry[], KgGraph] => [currentKg[tool], current[tool]])
    for (const [wire, b] of pairs) {
      const g = fromKgList(wire)
      if (!g) throw new Error('no graph')
      expect(['concept', 'variable', 'study'].map((t) => count(g, t))).toEqual(
        ['concept', 'variable', 'study'].map((t) => count(b, t)),
      )
      const edges = (x: KgGraph) => x.edges.map((e) => `${e.source}->${e.target}`).sort()
      expect(edges(g)).toEqual(edges(b))
    }
  })

  it('takes the role from type, the label from name, the category as concept_type (real asthma studies)', () => {
    const g = fromKgList(studiesKg)!
    expect(g.nodes.find((n) => n.id === CAMP)).toEqual({
      id: CAMP,
      label: 'Childhood Asthma Management Program (CAMP-BioLINCC)',
      type: 'study',
      attributes: expect.objectContaining({ n_variables: 124, about_concept: true }),
    })
    expect(g.nodes.find((n) => n.id === ASTHMA)).toMatchObject({ type: 'concept', concept_type: 'biolink:Disease' })
  })

  it('keeps predicates; an unknown type is a concept', () => {
    const g = fromKgList([
      {
        tool: 'explain_concept',
        nodes: [
          { id: 'C', name: 'c', type: 'concept', category: 'biolink:Disease' },
          { id: 'D', name: 'd', type: 'gene' },
          { id: 'v', name: 'V', type: 'variable' },
        ],
        edges: [
          { subject: 'v', object: 'C' },
          { subject: 'C', object: 'D', predicate: 'related_to' },
        ],
      },
    ])!
    expect(g.nodes).toEqual([
      { id: 'C', label: 'c', type: 'concept', concept_type: 'biolink:Disease' },
      { id: 'D', label: 'd', type: 'concept' },
      { id: 'v', label: 'V', type: 'variable' },
    ])
    expect(g.edges).toContainEqual({
      source: 'C',
      target: 'D',
      predicates: ['related_to'],
      statements: [{ predicate: 'related_to' }],
    })
  })

  it("keeps Dug's attributes: a node's, an edge's statements, each call's (real Dug results)", () => {
    const g = fromKgList([...studiesKg, ...mf4Kg])!
    expect(g.calls).toEqual([
      expect.objectContaining({ tool: 'find_studies', label: 'asthma studies', attributes: expect.objectContaining({ total: 99 }) }),
      { tool: 'get_variable', label: 'MF4 variable', args: { variable_id: 'phv00000479' } },
    ])
    const exam = g.edges.find((e) => e.target === 'UMLS:C4321457')!
    expect(exam.statements).toEqual([{ attributes: expect.objectContaining({ via: 'mentions', confidence_tier: 2 }) }])
    // TRIM: its description and its title both match asthma: two statements on one edge
    const trim = g.edges.find((e) => e.source === 'phs004732.v1.p1' && e.target === ASTHMA)!
    expect(trim.statements?.map((s) => s.attributes?.via)).toEqual(['study_mentions', 'title_match'])
  })

  it('keeps negated statements out of predicates, one statement each, once', () => {
    const entry = (negated: boolean) => ({
      tool: 'explain_concept',
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [{ subject: 'A', object: 'B', predicate: 'treats', ...(negated && { attributes: { negated: true } }) }],
    })
    const g = fromKgList([entry(true), entry(false), entry(true)])!
    expect(g.edges).toEqual([
      {
        source: 'A',
        target: 'B',
        predicates: ['treats'],
        statements: [{ predicate: 'treats', attributes: { negated: true } }, { predicate: 'treats' }],
      },
    ])
  })

  it('merges attributes over calls, the first value of each staying', () => {
    const call = (attributes: Record<string, unknown>) => ({
      tool: 't',
      nodes: [{ id: 's', type: 'study', attributes }, { id: 'v', type: 'variable' }],
      edges: [{ subject: 'v', object: 's' }],
    })
    const g = fromKgList([call({ n_variables: 3 }), call({ n_variables: 9, link: 'L' })])!
    expect(g.nodes.find((n) => n.id === 's')?.attributes).toEqual({ n_variables: 3, link: 'L' })
  })

  it('is null for no list, an empty list, or graphs without nodes', () => {
    expect(fromKgList(undefined)).toBeNull()
    expect(fromKgList({})).toBeNull()
    expect(fromKgList([])).toBeNull()
    expect(fromKgList([{ tool: 't', nodes: [], edges: [] }])).toBeNull()
  })

  it('keeps a graph without edges (real title match: no concept for "asthma COPD", TRIM by its title)', () => {
    const g = fromKgList(currentKg.find_studies_title)!
    expect(g.nodes.map((n) => [n.id, n.attributes?.title_match])).toEqual([['phs004732.v1.p1', true]])
    expect(g.edges).toEqual([])
    expect(g.calls?.[0].args).toEqual({ query: 'asthma COPD', limit: 5 })
  })
})

describe('kgLabel', () => {
  it("uses the server's label (real Dug results)", () => {
    expect(kgLabel(studiesKg[0])).toBe('asthma studies')
    expect(kgLabel(cohortKg[0])).toBe('asthma + COPD cohort')
    expect(kgLabel(relatedKg[0])).toBe('asthma related concepts')
    expect(kgLabel(mf4Kg[0])).toBe('MF4 variable')
  })

  it("falls back to the tool's name in words", () => {
    expect(kgLabel({ tool: 'some_new_tool', nodes: [], edges: [] })).toBe('some new tool')
    expect(kgLabel({ tool: 'find_studies', label: '', nodes: [], edges: [] })).toBe('find studies')
  })
})

describe('seeds', () => {
  const seedIds = (g: KgGraph | null) => g!.nodes.filter((n) => n.seed).map((n) => n.id)

  it('marks what each call asked about (real Dug results)', () => {
    expect(seedIds(fromKgList(studiesKg))).toEqual([ASTHMA])
    expect(seedIds(fromKgList(cohortKg)).sort()).toEqual([ASTHMA, COPD, COPD_EARLY]) // what its terms resolved to
    expect(seedIds(fromKgList(mf4Kg))).toEqual(['phv00000479.v1.p1']) // a variable
    expect(seedIds(fromKgList(unseeded(bmiKg)))).toEqual([])
  })

  it('combines the seeds of every call, once each', () => {
    // asthma is asked about in all three: its studies, the cohort and its related concepts
    const g = fromKgList([...studiesKg, ...cohortKg, ...relatedKg])
    expect(seedIds(g).sort()).toEqual([ASTHMA, COPD, COPD_EARLY])
  })

  it("gives one call's graph only its own seeds", () => {
    expect(kgParts([...studiesKg, ...mf4Kg]).map((p) => seedIds(p.graph))).toEqual([[ASTHMA], ['phv00000479.v1.p1']])
  })

  it('ignores a seed that is not a node', () => {
    const entry = { tool: 't', seeds: ['a', 'nowhere'], nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ subject: 'a', object: 'b' }] }
    expect(seedIds(fromKgList([entry]))).toEqual(['a'])
  })
})

describe('descriptions', () => {
  it("keeps Dug's description (real BMI variables)", () => {
    const v = fromKgList(bmiKg)!.nodes.find((n) => n.id === 'phs002348_bmi.v1.p1')
    expect(v?.description).toBe('body mass index (bmi)')
  })

  it('takes a missing description from a later call', () => {
    const edges = [{ subject: 'v', object: 'c' }]
    const g = fromKgList([
      { tool: 'a', nodes: [{ id: 'v', type: 'variable' }, { id: 'c' }], edges },
      { tool: 'b', nodes: [{ id: 'v', type: 'variable', description: 'later' }, { id: 'c' }], edges },
      { tool: 'c', nodes: [{ id: 'v', type: 'variable', description: 'latest' }, { id: 'c' }], edges },
    ])
    expect(g!.nodes.find((n) => n.id === 'v')?.description).toBe('later')
  })
})

describe('kgParts', () => {
  it('gives each call its own graph and label', () => {
    const parts = kgParts([...studiesKg, ...cohortKg])
    expect(parts.map((p) => p.label)).toEqual(['asthma studies', 'asthma + COPD cohort'])
    expect(parts.map((p) => p.graph.nodes.filter((n) => n.type === 'concept').length)).toEqual([1, 3])
  })
})
