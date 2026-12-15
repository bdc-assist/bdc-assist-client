import { describe, expect, it } from 'vitest'

import { drawnLines, toElements } from './elements'
import { BAND_WIDTH, bandWidth } from './marks'
import { ASTHMA, CAMP, current, MF4, RELATED, STUDIES } from '../test-fixtures'
import { drawnGraph } from '../model/drawn'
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
        ['rel:C->D', 'relation fwd'],
        ['bundle:C->S', 'bundle'],
        ['bundle:C->T', 'bundle'],
      ])
      expect(edges[1].data).toMatchObject({ concept: 'C', study: 'S', variables: ['v', 'w'], count: 2 })
    })

    it('sizes bundles by count on one log scale, the same in every graph', () => {
      const width = (es: typeof els, id: string) => es.find((e) => e.data.id === id)?.data.width
      expect(width(els, 'bundle:C->S')).toBe(bandWidth(2))
      expect(width(els, 'bundle:C->T')).toBe(BAND_WIDTH.min) // 1 variable: the thinnest
    })

    it("counts Dug's variables where it gives them (real asthma studies: CAMP has 124, 3 drawn)", () => {
      const camp = toElements(STUDIES, true).find((e) => e.data.id === `bundle:${ASTHMA}->${CAMP}`)?.data
      expect(camp).toMatchObject({ count: 124, width: bandWidth(124) })
      expect(camp?.variables).toHaveLength(3)
    })
  })
})

describe('bandWidth', () => {
  it('is log10 of the count: 1 thinnest, 1000 and more widest', () => {
    expect([0, 1, 10, 1000, 5000].map(bandWidth)).toEqual([1.5, 1.5, 5, 12, 12])
  })
})

describe('tier marks', () => {
  it("class a variable's weaker concept links (real MF4: Examination tier 2, Exam tier 1)", () => {
    const edges = toElements(MF4).filter((e) => e.group === 'edges')
    const classes = (target: string) => edges.find((e) => e.data.target === target)?.classes
    expect(classes('UMLS:C4321457')).toBe('tier2')
    expect(classes('UMLS:C4284036')).toBeUndefined()
  })

  it('leave bundles unmarked', () => {
    expect(toElements(MF4, true).some((e) => /tier/.test(String(e.classes ?? '')))).toBe(false)
  })
})

describe('not-about links', () => {
  // real asthma + COPD: 3 studies with asthma variables whose descriptions mention COPD only
  const drawn = drawnGraph(current.find_studies_multi)
  const notAbout = (bundled: boolean) => toElements(drawn, bundled).filter((e) => e.classes === 'not-about')

  it('are drawn beside bundles and with variables alike', () => {
    expect(notAbout(true)).toHaveLength(3)
    expect(notAbout(false).map((e) => e.data.id)).toEqual(notAbout(true).map((e) => e.data.id))
    expect(notAbout(true)[0].data).toMatchObject({ source: ASTHMA })
  })

  it('are none where every study is about its concepts (real asthma studies)', () => {
    expect(toElements(drawnGraph(STUDIES), true).some((e) => e.classes === 'not-about')).toBe(false)
  })
})


describe('drawnLines', () => {
  const lines = (g: KgGraph, bundled = false) => [...drawnLines(g, bundled)].sort()

  it('lists the kinds of line drawn, for a legend (real captures)', () => {
    expect(lines(drawnGraph(STUDIES), true)).toEqual(['title-match']) // drawn by default
    expect(lines(drawnGraph(STUDIES, { titleMatches: false }), true)).toEqual([])
    expect(lines(drawnGraph(current.find_studies_multi), true)).toEqual(['not-about'])
    expect(lines(drawnGraph(RELATED))).toEqual(['relation'])
    expect(lines(drawnGraph(current.find_studies_title))).toEqual([])
  })

  it('has tiers with variables only, not with bundles (real MF4, Examination not grouped with Exam)', () => {
    const g = drawnGraph(MF4, { groupSynonyms: false })
    expect(lines(g)).toContain('tier2')
    expect(lines(g, true)).not.toContain('tier2')
    expect(lines(drawnGraph(MF4))).not.toContain('tier2') // grouped: the best tier
  })

  it('follows the draw options (real text matches)', () => {
    const g = current.find_variables_text
    expect(lines(drawnGraph(g, { textMatches: true }), true)).toContain('text-match')
    expect(lines(drawnGraph(g, { textMatches: false }), true)).not.toContain('text-match')
  })
})
