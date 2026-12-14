import { describe, expect, it } from 'vitest'

import { bundleRange, EVEN_WEIGHT, toElements } from './elements'
import { ASTHMA, CAMP, STUDIES } from '../test-fixtures'
import type { KgGraph } from '../model/types'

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
        { id: 'x', label: 'x', type: 'variable' },
        { id: 'S', label: 's', type: 'study' },
        { id: 'T', label: 't', type: 'study' },
      ],
      edges: [
        { source: 'C', target: 'D', predicates: ['related_to'] },
        { source: 'v', target: 'C' },
        { source: 'v', target: 'S' },
        { source: 'w', target: 'C' },
        { source: 'w', target: 'S' },
        { source: 'x', target: 'C' },
        { source: 'x', target: 'T' },
      ],
    }
    const els = toElements(graph, true)

    it('drops variables for one edge per concept and study, keeping inter-concept links', () => {
      expect(els.filter((e) => e.group === 'nodes').map((e) => e.data.id)).toEqual(['C', 'D', 'S', 'T'])
      const edges = els.filter((e) => e.group === 'edges')
      expect(edges.map((e) => [e.data.id, e.classes])).toEqual([
        ['C->D', 'relation'],
        ['bundle:C->S', 'bundle'],
        ['bundle:C->T', 'bundle'],
      ])
      expect(edges[1].data).toMatchObject({ concept: 'C', study: 'S', variables: ['v', 'w'], count: 2 })
    })

    it('weights bundles in proportion: their variables over the largest bundle', () => {
      const weight = (es: typeof els, id: string) => es.find((e) => e.data.id === id)?.data.weight
      expect(bundleRange(graph)).toEqual({ smallest: 1, largest: 2 })
      expect(weight(els, 'bundle:C->S')).toBe(1) // 2 variables: the largest
      expect(weight(els, 'bundle:C->T')).toBe(0.5) // 1 variable: half
      // another graph's range (before a filter): this graph's bundles scale to it
      expect(weight(toElements(graph, true, { smallest: 1, largest: 8 }), 'bundle:C->S')).toBe(0.25)
    })

    it('draws bundles mid-width when they all have the same count: nothing to compare', () => {
      const bundleWeights = (es: typeof els) => es.filter((e) => e.classes === 'bundle').map((e) => e.data.weight)
      const single = toElements({ ...graph, edges: graph.edges.filter((e) => e.source !== 'w') }, true)
      expect(bundleWeights(single)).toEqual([EVEN_WEIGHT, EVEN_WEIGHT])
      // real asthma studies: 3 variables each
      expect(new Set(bundleWeights(toElements(STUDIES, true)))).toEqual(new Set([EVEN_WEIGHT]))
      // even before a filter, so still even after it
      expect(bundleWeights(toElements(graph, true, { smallest: 2, largest: 2 }))).toEqual([EVEN_WEIGHT, EVEN_WEIGHT])
      expect(bundleRange({ nodes: [], edges: [] })).toEqual({ smallest: 0, largest: 0 })
    })
  })
})
