import { describe, expect, it } from 'vitest'

import { drawnGraph } from './drawn'
import { carryFocus, focusConnections, sameFocus } from './focus'
import { relationGroups, relationLink, relationLinks, sentence, statementSource } from './relations'
import type { KgGraph } from './types'
import { RELATION_APART, toElements } from '../views/elements'
import { ASTHMA, RELATED } from '../test-fixtures'

// explain_concept asthma: 30 edges between 29 pairs (Cough → asthma and asthma → Cough), 38 statements
// in 17 of Dug's kinds; none negated
const ALBUTEROL = 'CHEBI:2549'
const COUGH = 'HP:0012735'
const EXAMPLE = 'EXAMPLE:1'

// made up: Dug says Albuterol does not cause asthma (beside what holds), and that an example drug
// does not treat it (alone)
const NEGATED: KgGraph = {
  ...RELATED,
  nodes: [...RELATED.nodes, { id: EXAMPLE, label: 'Example drug', type: 'concept' }],
  edges: [
    ...RELATED.edges.map((e) =>
      e.source === ALBUTEROL
        ? { ...e, statements: [...(e.statements ?? []), { predicate: 'causes', attributes: { negated: true } }] }
        : e,
    ),
    { source: EXAMPLE, target: ASTHMA, statements: [{ predicate: 'treats', attributes: { negated: true } }] },
  ],
}
const relationEdges = (g: KgGraph) => toElements(g).filter((e) => String(e.classes ?? '').split(' ').includes('relation'))

describe('relationships between concepts', () => {
  it('are one link per pair, with every statement either way', () => {
    const links = relationLinks(RELATED)
    expect(links).toHaveLength(29)
    expect(links.flatMap((l) => l.statements)).toHaveLength(38)
    const cough = relationLink(RELATED, ASTHMA, COUGH)!
    expect(cough.edges).toHaveLength(2)
    expect(new Set(cough.statements.map((s) => s.subject))).toEqual(new Set([COUGH, ASTHMA]))
  })

  it('read as sentences, with their source', () => {
    const [adverse, treats] = relationLink(RELATED, ALBUTEROL, ASTHMA)!.statements
    expect(sentence(RELATED, adverse)).toBe('Albuterol has adverse event asthma')
    expect(statementSource(adverse)).toEqual({ source: 'faers', level: 'knowledge assertion', publications: [], count: 0 })
    const { source, publications, count } = statementSource(treats)
    expect(source).toBe('ctd')
    expect(publications.length).toBeGreaterThan(0)
    expect(count).toBeGreaterThanOrEqual(publications.length)
  })

  it("are grouped by Dug's kinds, with its totals", () => {
    const groups = relationGroups(RELATED)
    expect(groups).toHaveLength(17)
    expect(groups[0]).toMatchObject({ concept: ASTHMA, predicate: 'has_adverse_event', direction: 'incoming', total: 67 })
    expect(groups[0].statements.length).toBeGreaterThan(0)
    expect(groups[0].neighbours).toContain(ALBUTEROL)
    expect(groups.reduce((n, g) => n + g.statements.length, 0)).toBe(38)
  })

  it('negated: drawn, beside what holds (curved apart) or alone (straight), and grouped after', () => {
    const g = drawnGraph(NEGATED)
    expect(g.nodes.some((n) => n.id === EXAMPLE)).toBe(true) // its only edge is negated: kept
    const els = relationEdges(g)
    const of = (id: string) => els.find((e) => e.data.id === id)!
    expect(of(`rel:${ALBUTEROL}->${ASTHMA}`)).toMatchObject({ classes: 'relation apart fwd', data: { dist: RELATION_APART } })
    expect(of(`not:${ALBUTEROL}->${ASTHMA}`)).toMatchObject({
      classes: 'relation negated apart fwd',
      data: { dist: -RELATION_APART, label: 'not causes', title: 'Albuterol not causes asthma' },
    })
    expect(of(`not:${EXAMPLE}->${ASTHMA}`)).toMatchObject({ classes: 'relation negated fwd', data: { dist: 0 } })
    const negated = relationGroups(g).filter((x) => x.negated)
    expect(negated.map((x) => [x.predicate, x.direction, x.neighbours])).toEqual([
      ['causes', 'incoming', [ALBUTEROL]],
      ['treats', 'incoming', [EXAMPLE]],
    ])
  })

  it('focus as a link: its two concepts and the edges between them, either way', () => {
    const c = focusConnections(RELATED, { link: [ASTHMA, COUGH] })
    expect([...c.nodes].sort()).toEqual([ASTHMA, COUGH].sort())
    expect(c.edges.size).toBe(2)
    expect(focusConnections(RELATED, { link: [ALBUTEROL, COUGH] }).nodes.size).toBe(0) // not linked
    expect(carryFocus({ link: [ALBUTEROL, ASTHMA] }, RELATED)).toEqual({ link: [ALBUTEROL, ASTHMA] })
    expect(carryFocus({ link: [ALBUTEROL, COUGH] }, RELATED)).toBeNull()
    expect(sameFocus({ link: [ALBUTEROL, ASTHMA] }, { link: [ALBUTEROL, ASTHMA] })).toBe(true)
    expect(sameFocus({ link: [ALBUTEROL, ASTHMA] }, { node: ALBUTEROL })).toBe(false)
  })
})
