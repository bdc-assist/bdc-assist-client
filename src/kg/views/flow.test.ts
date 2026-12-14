import { describe, expect, it } from 'vitest'

import { flowData } from './flow'
import { ASTHMA, CAMP, COPD, COPD_EARLY, current, ICARE, MIXED, ROMICAT, STUDIES } from '../test-fixtures'
import { drawnGraph } from '../model/drawn'

describe('flowData', () => {
  it('one concept: a link to each study, as wide as its variables (real asthma studies)', () => {
    const { nodes, links } = flowData(STUDIES)
    expect(nodes.map((n) => n.node.type).filter((t) => t === 'study')).toHaveLength(5)
    expect(links).toHaveLength(5)
    expect(links.every((l) => l.source === ASTHMA)).toBe(true)
    expect(links.reduce((a, l) => a + l.variables.length, 0)).toBe(15)
    expect(links.find((l) => l.target === CAMP)?.variables.sort()).toEqual([
      'phs004733_AA129.v1.p1',
      'phs004733_AA131.v1.p1',
      'phs004733_AA141C.v1.p1',
    ])
  })

  it('several concepts: shared studies get a link from each (real asthma + COPD)', () => {
    const { links } = flowData(MIXED)
    const into = (study: string) => links.filter((l) => l.target === study).map((l) => l.source).sort()
    expect(into(ROMICAT)).toEqual([ASTHMA, COPD])
    expect(into(ICARE)).toEqual([ASTHMA, COPD_EARLY])
    expect(into(CAMP)).toEqual([ASTHMA])
    // every variable–concept edge is counted once
    const type = new Map(MIXED.nodes.map((n) => [n.id, n.type]))
    const onConcepts = MIXED.edges.filter((e) => type.get(e.source) === 'variable' && type.get(e.target) === 'concept').length
    expect(links.reduce((a, l) => a + l.variables.length, 0)).toBe(onConcepts)
  })

  it('leaves out studies without variables and keeps concepts first', () => {
    const { nodes } = flowData({
      nodes: [
        { id: 'C', label: 'c', type: 'concept' },
        { id: 'v', label: 'v', type: 'variable' },
        { id: 'S', label: 's', type: 'study' },
        { id: 'empty', label: 'e', type: 'study' },
      ],
      edges: [
        { source: 'v', target: 'C' },
        { source: 'v', target: 'S' },
      ],
    })
    expect(nodes.map((n) => n.id)).toEqual(['C', 'S'])
  })

  it('without any real study, draws nothing', () => {
    const { nodes, links } = flowData({
      nodes: [
        { id: 'C', label: 'c', type: 'concept' },
        { id: 'v', label: 'v', type: 'variable' },
      ],
      edges: [{ source: 'v', target: 'C' }],
    })
    expect(links).toEqual([])
    expect(nodes).toEqual([])
  })

  it('leaves out variables without a study (Dug always gives one)', () => {
    const { nodes, links } = flowData({
      nodes: [
        { id: 'C', label: 'c', type: 'concept' },
        { id: 'v', label: 'v', type: 'variable' },
        { id: 'loose', label: 'l', type: 'variable' },
        { id: 'S', label: 's', type: 'study' },
      ],
      edges: [
        { source: 'v', target: 'C' },
        { source: 'v', target: 'S' },
        { source: 'loose', target: 'C' },
      ],
    })
    expect(nodes.map((n) => n.id)).toEqual(['C', 'S'])
    expect(links).toEqual([{ source: 'C', target: 'S', variables: ['v'], count: 1 }])
  })
})

describe('flowData not-about', () => {
  it('flags the bands whose study is not about their concept (real asthma + COPD)', () => {
    const { links } = flowData(drawnGraph(current.find_studies_multi))
    expect(links.filter((l) => l.notAbout)).toHaveLength(3)
    expect(flowData(drawnGraph(STUDIES)).links.some((l) => l.notAbout)).toBe(false)
  })
})

