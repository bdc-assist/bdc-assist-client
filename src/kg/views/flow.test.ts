import { describe, expect, it } from 'vitest'

import { flowData } from './flow'
import { ASTHMA, CAMP, COPD, COPD_EARLY, ICARE, MIXED, ROMICAT, STUDIES } from '../test-fixtures'
import { NO_STUDY } from '../model/types'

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
    const onConcepts = MIXED.edges.filter((e) => type.get(e.target) === 'concept').length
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

  it('alongside real studies, variables without one flow to the placeholder, last', () => {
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
    expect(nodes.map((n) => n.id)).toEqual(['C', 'S', NO_STUDY])
    expect(nodes.at(-1)).toMatchObject({ placeholder: true, node: { label: 'No study provided' } })
    expect(links.find((l) => l.target === NO_STUDY)).toEqual({ source: 'C', target: NO_STUDY, variables: ['loose'] })
  })
})
