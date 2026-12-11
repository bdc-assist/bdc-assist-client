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
      const g = fromKgList(wire)!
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
    })
    expect(g.nodes.find((n) => n.id === ASTHMA)).toMatchObject({ type: 'concept', concept_type: 'biolink:Disease' })
  })

  it('takes the proposed fields too: type, attributes.related_concepts_count, predicate', () => {
    const g = fromKgList([
      {
        tool: 'get_concept_graph',
        nodes: [
          { id: 'C', name: 'c', type: 'concept', category: 'biolink:Disease' },
          { id: 'D', name: 'd', type: 'concept' },
          { id: 'v', name: 'V', type: 'variable', attributes: { related_concepts_count: 9 } },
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
      { id: 'v', label: 'V', type: 'variable', related_concepts_count: 9 },
    ])
    expect(g.edges).toContainEqual({ source: 'C', target: 'D', predicates: ['related_to'] })
  })

  it('is null for no list, an empty list, or graphs without edges', () => {
    expect(fromKgList(undefined)).toBeNull()
    expect(fromKgList({})).toBeNull()
    expect(fromKgList([])).toBeNull()
    expect(fromKgList([{ tool: 't', nodes: [{ id: 'a' }], edges: [] }])).toBeNull()
  })
})

describe('kgLabel', () => {
  it("names a graph in the user's terms, never by tool", () => {
    expect(kgLabel(studiesKg[0])).toBe('asthma studies')
    expect(kgLabel(cohortKg[0])).toBe('asthma + COPD cohort')
    expect(kgLabel(relatedKg[0])).toBe('asthma related concepts')
    expect(kgLabel(mf4Kg[0])).toBe('MF4 variable')
    const entry = (tool: string, args: Record<string, unknown>) => ({ tool, args, nodes: [], edges: [] })
    expect(kgLabel(entry('find_cohort_variables', { concepts: ['asthma', 'copd'], require_all: true }))).toBe(
      'asthma + copd cohort variables',
    )
    expect(kgLabel(entry('search_concepts', { search_term: 'asthma' }))).toBe('asthma concept search')
    expect(kgLabel(entry('some_new_tool', {}))).toBe('some new tool')
  })

  it("prefers the server's label", () => {
    expect(kgLabel({ tool: 'get_concept_graph', label: 'Asthma studies', nodes: [], edges: [] })).toBe('Asthma studies')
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
