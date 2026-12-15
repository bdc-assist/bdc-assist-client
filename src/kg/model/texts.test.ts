import { describe, expect, it } from 'vitest'

import { bridges } from './bridges'
import { bundles } from './bundle'
import { drawnGraph, withoutExtras } from './drawn'
import { pairVariables } from './focus'
import { studyList } from './list'
import { closestTexts, textLinks, textMatchesOf, textMatchList, textMatchText, textWords } from './texts'
import { drawnNode } from './titles'
import { isTextMatch } from './query'
import type { KgGraph } from './types'
import { toElements } from '../views/elements'
import { current } from '../test-fixtures'

// find_variables "asthma inhaler": no exact concept, so the closest, Epinephrine (3 variables, 2 studies);
// and 3 text matches: TRIM's MQ120 (0.2) and SHHS's ISTRD1 and ISTRD2 (0.067), linked to Epinephrine
const TEXT = current.find_variables_text
const EPINEPHRINE = 'CHEBI:28918'
const TRIM = 'phs004732.v1.p1'
const SHHS = 'phs003637.v2.p1'
const TEXT_VARIABLES = ['phs004732_MQ120.v1.p1', 'phs003637_ISTRD1.v1.p1', 'phs003637_ISTRD2.v1.p1']

// the same, as if Dug had matched the words exactly
const exact: KgGraph = {
  ...TEXT,
  calls: TEXT.calls!.map((c) => ({
    ...c,
    attributes: {
      ...c.attributes,
      terms: (c.attributes!.terms as { concepts: object[] }[]).map((t) => ({
        ...t,
        concepts: t.concepts.map((x) => ({ ...x, match: { method: 'local_exact', field: 'name' } })),
      })),
    },
  })),
}
// by its id, or the one its releases were merged into
const has = (g: KgGraph, id: string) => !!drawnNode(g, id)
const base = (id: string) => drawnNode(drawnGraph(TEXT), id)!.id

describe('text matches', () => {
  it('are the variable → concept edges Dug made by the words only, with their study, score and words', () => {
    const texts = textMatchList(TEXT)
    expect(texts.map((t) => t.variable.id)).toEqual(TEXT_VARIABLES)
    expect(texts[0]).toMatchObject({ concept: EPINEPHRINE, score: 0.2, words: 'asthma inhaler' })
    expect(texts[0].study?.id).toBe(TRIM)
    expect(textMatchText(texts[0])).toBe('Has “asthma inhaler” in its text, not linked to a concept · score 0.2')
  })

  it('are drawn by default for a closest-match term, and listed', () => {
    const g = drawnGraph(TEXT)
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS]) expect(has(g, id)).toBe(true)
    expect(g.textMatches).toHaveLength(3)
    expect(closestTexts(g)).toBe(true)
    expect(textWords(g)).toEqual(['asthma inhaler'])
    expect(textMatchesOf(g, g.nodes.find((n) => n.id === EPINEPHRINE)!)).toHaveLength(3)
  })

  it('are listed, not drawn, without textMatches: their variables and studies go', () => {
    const g = drawnGraph(TEXT, { textMatches: false })
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS]) expect(has(g, id)).toBe(false)
    expect(g.textMatches?.map((t) => t.variable.id)).toEqual(TEXT_VARIABLES)
    expect(g.nodes.filter((n) => n.type === 'variable')).toHaveLength(3) // Epinephrine's own
  })

  it('are not drawn by default for an exact term, unless asked for', () => {
    expect(closestTexts(withoutExtras(exact))).toBe(false)
    expect(has(drawnGraph(exact), TRIM)).toBe(false)
    expect(has(drawnGraph(exact, { textMatches: true }), TRIM)).toBe(true)
  })

  it('are drawn when there is nothing else', () => {
    // Epinephrine without its own variables
    const own = (id: string) => id.startsWith('phv') || ['phs000285.v3.p1', 'phs000284.v2.p1'].includes(id)
    const only: KgGraph = {
      ...TEXT,
      nodes: TEXT.nodes.filter((n) => !own(n.id)),
      edges: TEXT.edges.filter((e) => !own(e.source)),
    }
    const g = withoutExtras(only, false, false)
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS]) expect(has(g, id)).toBe(true)
  })

  it('stay out of bundles, the study list, pairs and sharing', () => {
    const g = drawnGraph(TEXT)
    expect(bundles(g).map((b) => b.study)).not.toContain(base(TRIM))
    expect(bundles(g).every((b) => b.concept === EPINEPHRINE)).toBe(true)
    expect(studyList(g).map((s) => s.study.id)).not.toContain(base(TRIM))
    expect(studyList(g).map((s) => s.study.id)).not.toContain(base(SHHS))
    expect(pairVariables(g, EPINEPHRINE, base(TRIM))).toEqual([])
    expect(bridges(g).size).toBe(0)
  })

  it('are drawn as text-match edges: to the variable, or one per study when bundled', () => {
    const g = drawnGraph(TEXT)
    const [trim, shhs, vars] = [base(TRIM), base(SHHS), TEXT_VARIABLES.map(base)]
    expect(textLinks(g)).toEqual([
      { concept: EPINEPHRINE, study: trim, variables: [vars[0]], words: 'asthma inhaler' },
      { concept: EPINEPHRINE, study: shhs, variables: vars.slice(1), words: 'asthma inhaler' },
    ])
    const plain = toElements(g).filter((e) => e.classes === 'text-match')
    expect(plain.map((e) => e.data.source)).toEqual(vars)
    expect(plain[0].data.words).toBe('asthma inhaler')
    const bundled = toElements(g, true).filter((e) => e.classes === 'text-match')
    expect(bundled.map((e) => e.data.id)).toEqual([`text:${EPINEPHRINE}->${trim}`, `text:${EPINEPHRINE}->${shhs}`])
    expect(toElements(g, true).filter((e) => e.classes === 'bundle')).toHaveLength(2)
  })

  it('curve beside a bundle on the same pair (class beside), and only there', () => {
    // SHHS's ISTRD1 mentions Epinephrine instead: SHHS has a bundle and a text link (ISTRD2)
    const mention = { attributes: { via: 'mentions', confidence_tier: 1 } }
    const both: KgGraph = {
      ...TEXT,
      edges: TEXT.edges.map((e) =>
        e.source === TEXT_VARIABLES[1] && e.target === EPINEPHRINE ? { ...e, statements: [mention] } : e,
      ),
    }
    const g = drawnGraph(both)
    const texts = toElements(g, true).filter((e) => e.classes?.includes('text-match'))
    const classes = Object.fromEntries(texts.map((e) => [e.data.target, e.classes]))
    expect(classes).toEqual({ [base(TRIM)]: 'text-match', [base(SHHS)]: 'text-match beside' })
    expect(toElements(g, true).some((e) => e.classes === 'bundle' && e.data.study === base(SHHS))).toBe(true)
  })
})

// the same text matches linked to no concept: the server links them only to what the call's query resolved to,
// and with concepts= too (concepts=["asthma"], query="inhaler") the query resolves to nothing; each variable's
// node still says it's a text match (attributes.text_match)
const UNLINKED: KgGraph = { ...exact, edges: exact.edges.filter((e) => !isTextMatch(e)) }

describe('text matches linked to no concept', () => {
  it('are text matches by their node, with their study, score and words, and no concept', () => {
    const texts = textMatchList(UNLINKED)
    expect(texts.map((t) => t.variable.id)).toEqual(TEXT_VARIABLES)
    expect(texts[0]).toEqual({ variable: texts[0].variable, study: texts[0].study, score: 0.2, words: 'asthma inhaler' })
    expect(texts[0].study?.id).toBe(TRIM)
  })

  it('are listed, not drawn, by default, and drawn when asked for', () => {
    const g = drawnGraph(UNLINKED)
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS]) expect(has(g, id)).toBe(false)
    expect(g.textMatches?.map((t) => t.variable.id)).toEqual(TEXT_VARIABLES)
    expect(closestTexts(g)).toBe(false)
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS]) expect(has(drawnGraph(UNLINKED, { textMatches: true }), id)).toBe(true)
  })

  it('stay out of the study list and bundles when drawn', () => {
    const g = drawnGraph(UNLINKED, { textMatches: true })
    expect(studyList(g).map((s) => s.study.id)).not.toContain(base(TRIM))
    expect(bundles(g).map((b) => b.study)).not.toContain(base(TRIM))
  })
})
