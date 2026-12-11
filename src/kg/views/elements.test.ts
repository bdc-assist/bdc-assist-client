import { describe, expect, it } from 'vitest'

import { largestBundle, toElements } from './elements'
import { ASTHMA, CAMP, STUDIES } from '../test-fixtures'
import { NO_STUDY, type KgGraph } from '../model/types'

describe('toElements', () => {
  it('makes one element per node and edge', () => {
    const els = toElements(STUDIES)
    expect(els.filter((e) => e.group === 'nodes')).toHaveLength(STUDIES.nodes.length)
    expect(els.filter((e) => e.group === 'edges')).toHaveLength(STUDIES.edges.length)
    expect(els.find((e) => e.data.id === CAMP)?.data).toEqual({
      id: CAMP,
      label: 'Childhood Asthma Management Program (CAMP-BioLINCC)',
      type: 'study',
      order: CAMP,
    })
  })

  it('marks the seed (real asthma studies: asthma was asked about)', () => {
    const seeds = toElements(STUDIES).filter((e) => e.data.seed)
    expect(seeds.map((e) => e.data.id)).toEqual([ASTHMA])
  })

  it("orders variables by their study, so they sit next to it", () => {
    const order = (id: string) => toElements(STUDIES).find((e) => e.data.id === id)?.data.order
    expect(order('phs004733_AA129.v1.p1')).toBe(`${CAMP} phs004733_AA129.v1.p1`) // a CAMP variable
    const sorted = toElements(STUDIES)
      .filter((e) => e.data.type === 'variable')
      .map((e) => String(e.data.order))
      .sort()
    // the asthma SNP study's variables come first: phs000166 sorts before every other study
    expect(sorted.slice(0, 3).every((o) => o.startsWith('phs000166.v2.p1 '))).toBe(true)
  })

  it('weights variables 1 when Dug sends no counts (real asthma studies), studies not at all', () => {
    const els = toElements(STUDIES)
    expect(els.filter((e) => e.data.type === 'variable').every((e) => e.data.weight === 1)).toBe(true)
    expect(els.find((e) => e.data.type === 'study')?.data.weight).toBeUndefined()
  })

  it('weights variables by related_concepts_count, highest 1, lowest 0', () => {
    const g: KgGraph = {
      nodes: [
        { id: 'a', label: 'a', type: 'variable', related_concepts_count: 9 },
        { id: 'b', label: 'b', type: 'variable', related_concepts_count: 12 },
        { id: 'c', label: 'c', type: 'variable', related_concepts_count: 35 },
      ],
      edges: [],
    }
    expect(toElements(g).map((e) => e.data.weight)).toEqual([0, (12 - 9) / (35 - 9), 1])
  })

  it('weights every variable 1 when the counts are equal or missing', () => {
    const g: KgGraph = {
      nodes: [
        { id: 'a', label: 'a', type: 'variable', related_concepts_count: 5 },
        { id: 'b', label: 'b', type: 'variable', related_concepts_count: 5 },
        { id: 'c', label: 'c', type: 'variable' },
      ],
      edges: [],
    }
    expect(toElements(g).map((e) => e.data.weight)).toEqual([1, 1, 1])
    // one missing count doesn't flatten the others
    g.nodes[1].related_concepts_count = 9
    expect(toElements(g).map((e) => e.data.weight)).toEqual([0, 1, 1])
  })

  it('gives edges stable ids', () => {
    const edge = toElements(STUDIES).find((e) => e.group === 'edges')!
    expect(edge.data.id).toBe(`${edge.data.source}->${edge.data.target}`)
  })

  describe('bundled', () => {
    const graph: KgGraph = {
      nodes: [
        { id: 'C', label: 'c', type: 'concept' },
        { id: 'D', label: 'd', type: 'concept' },
        { id: 'v', label: 'v', type: 'variable' },
        { id: 'w', label: 'w', type: 'variable' },
        { id: 'loose', label: 'l', type: 'variable' },
        { id: 'S', label: 's', type: 'study' },
      ],
      edges: [
        { source: 'C', target: 'D', predicates: ['related_to'] },
        { source: 'v', target: 'C' },
        { source: 'v', target: 'S' },
        { source: 'w', target: 'C' },
        { source: 'w', target: 'S' },
        { source: 'loose', target: 'C' },
      ],
    }
    const els = toElements(graph, true)

    it('drops variables for one edge per concept and study, keeping inter-concept links', () => {
      expect(els.filter((e) => e.group === 'nodes').map((e) => e.data.id)).toEqual(['C', 'D', 'S', NO_STUDY])
      const edges = els.filter((e) => e.group === 'edges')
      expect(edges.map((e) => [e.data.id, e.classes])).toEqual([
        ['C->D', 'relation'],
        ['bundle:C->S', 'bundle'],
        [`bundle:C->${NO_STUDY}`, 'bundle'],
      ])
      expect(edges[1].data).toMatchObject({ concept: 'C', study: 'S', variables: ['v', 'w'], count: 2 })
    })

    it('adds the placeholder, last in its ring, only for variables without a study', () => {
      const placeholder = els.find((e) => e.data.id === NO_STUDY)
      expect(placeholder?.classes).toBe('placeholder')
      expect(placeholder?.data.order > 'phs999999').toBe(true)
      const withStudies = toElements({ ...graph, edges: graph.edges.filter((e) => e.source !== 'loose') }, true)
      expect(withStudies.some((e) => e.data.id === NO_STUDY)).toBe(false)
    })

    it('weights bundles in proportion: their variables over the largest bundle', () => {
      const weight = (es: typeof els, id: string) => es.find((e) => e.data.id === id)?.data.weight
      expect(largestBundle(graph)).toBe(2)
      expect(weight(els, 'bundle:C->S')).toBe(1) // 2 variables: the largest
      expect(weight(els, `bundle:C->${NO_STUDY}`)).toBe(0.5) // 1 variable: half
      // another graph's largest (before a filter): this graph's bundles scale to it
      expect(weight(toElements(graph, true, 8), 'bundle:C->S')).toBe(0.25)
      // every bundle one variable: all the largest
      const single = toElements({ ...graph, edges: graph.edges.filter((e) => e.source !== 'w') }, true)
      expect(single.filter((e) => e.classes === 'bundle').map((e) => e.data.weight)).toEqual([1, 1])
    })
  })
})
