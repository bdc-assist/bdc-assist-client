import { describe, expect, it } from 'vitest'

import { bridges } from './bridges'
import { bundles } from './bundle'
import { drawnGraph, withoutExtras } from './drawn'
import { focusConnections, pairVariables } from './focus'
import { studyList } from './list'
import { onlyTexts, textsOnByDefault, textLinks, textMatchesOf, textMatchList, textMatchText, textWords, wordsId, wordsVariables } from './texts'
import { drawnNode } from './titles'
import { isTextMatch } from './query'
import type { KgGraph } from './types'
import { drawnLines, toElements } from '../views/elements'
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
    expect(textsOnByDefault(g)).toBe(true)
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
    expect(textsOnByDefault(withoutExtras(exact))).toBe(false)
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
const WORDS = wordsId('asthma inhaler')

describe('text matches linked to no concept', () => {
  it('are text matches by their node, with their study, score and words, and no concept', () => {
    const texts = textMatchList(UNLINKED)
    expect(texts.map((t) => t.variable.id)).toEqual(TEXT_VARIABLES)
    expect(texts[0]).toEqual({ variable: texts[0].variable, study: texts[0].study, score: 0.2, words: 'asthma inhaler' })
    expect(texts[0].study?.id).toBe(TRIM)
  })

  it('are drawn by default off a node for their words, and listed; not drawn when unticked', () => {
    const g = drawnGraph(UNLINKED)
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS, WORDS]) expect(has(g, id)).toBe(true)
    expect(g.nodes.find((n) => n.id === WORDS)).toEqual({ id: WORDS, label: 'asthma inhaler', type: 'words' })
    expect(g.textMatches?.map((t) => t.variable.id)).toEqual(TEXT_VARIABLES)
    expect(textsOnByDefault(g)).toBe(true)
    // each variable → its words node, as a text match (with its score and words)
    const links = g.edges.filter((e) => e.target === WORDS)
    expect(links.map((e) => e.source)).toEqual(TEXT_VARIABLES.map((id) => drawnNode(g, id)!.id))
    expect(links.every(isTextMatch)).toBe(true)
    expect(links[0].statements).toEqual([{ attributes: { via: 'text_match', score: 0.2, fts_terms: 'asthma inhaler' } }])
    expect(wordsVariables(g, WORDS)).toHaveLength(3)
    const off = drawnGraph(UNLINKED, { textMatches: false })
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS, WORDS]) expect(has(off, id)).toBe(false)
    expect(off.textMatches).toHaveLength(3) // still listed
  })

  it('bundled: the words node links to each study, labelled with its words and count; no lone study', () => {
    const elements = toElements(drawnGraph(UNLINKED), true)
    const words = elements.find((e) => e.data.id === WORDS)!
    expect(words.data).toMatchObject({ type: 'words', label: '“asthma inhaler”\n3 variables', count: 3 })
    const texts = elements.filter((e) => e.classes === 'text-match')
    expect(texts.map((e) => [e.data.source, e.data.target, e.data.variables.length])).toEqual([
      [WORDS, base(TRIM), 1],
      [WORDS, base(SHHS), 2],
    ])
    const edges = elements.filter((e) => e.group === 'edges')
    for (const study of [base(TRIM), base(SHHS)])
      expect(edges.some((e) => e.data.source === study || e.data.target === study)).toBe(true)
  })

  it('with variables: each variable links to the words node (a text match) and to its study', () => {
    const g = drawnGraph(UNLINKED)
    const elements = toElements(g, false)
    const [v] = TEXT_VARIABLES.map((id) => drawnNode(g, id)!.id)
    expect(elements.find((e) => e.data.source === v && e.data.target === WORDS)?.classes).toBe('text-match')
    expect(elements.find((e) => e.data.source === v && e.data.target === base(TRIM))?.classes).toBeUndefined()
    expect(drawnLines(g)).toContain('text-match')
  })

  it('with no study: the words node, on its own (bundled) or with its variables', () => {
    const studies = new Set([TRIM, SHHS])
    const noStudy: KgGraph = {
      ...UNLINKED,
      nodes: UNLINKED.nodes.filter((n) => !studies.has(n.id)),
      edges: UNLINKED.edges.filter((e) => !TEXT_VARIABLES.includes(e.source)),
    }
    const g = drawnGraph(noStudy)
    expect(toElements(g, true).filter((e) => e.data.source === WORDS || e.data.target === WORDS)).toEqual([])
    expect(toElements(g, true).some((e) => e.data.id === WORDS)).toBe(true)
    expect(toElements(g, false).filter((e) => e.data.target === WORDS)).toHaveLength(3)
    // unticked, they go (a variable that came with no links stays, but not a text match)
    for (const id of [...TEXT_VARIABLES, WORDS]) expect(has(drawnGraph(noStudy, { textMatches: false }), id)).toBe(false)
  })

  it('are drawn when there is nothing else, even unticked (onlyTexts)', () => {
    const alone: KgGraph = { ...UNLINKED, nodes: UNLINKED.nodes.filter((n) => TEXT_VARIABLES.includes(n.id)), edges: [] }
    const g = drawnGraph(alone, { textMatches: false })
    for (const id of [...TEXT_VARIABLES, WORDS]) expect(has(g, id)).toBe(true)
    expect(onlyTexts(g)).toBe(true)
    expect(onlyTexts(drawnGraph(UNLINKED))).toBe(false) // Epinephrine's variables too
    expect(onlyTexts(drawnGraph(TEXT))).toBe(false)
  })

  it('get one words node per words, and the node is no concept (not grouped, counted or bundled)', () => {
    const two: KgGraph = {
      ...UNLINKED,
      nodes: UNLINKED.nodes.map((n) =>
        n.id === TEXT_VARIABLES[0] ? { ...n, attributes: { ...n.attributes, text_match: { score: 0.2, fts_terms: 'inhaler' } } } : n,
      ),
    }
    const g = drawnGraph(two)
    expect(g.nodes.filter((n) => n.type === 'words').map((n) => n.label)).toEqual(['inhaler', 'asthma inhaler'])
    expect(bundles(g).some((b) => b.concept.startsWith('words:'))).toBe(false)
    expect(g.nodes.find((n) => n.id === WORDS)?.grouped).toBeUndefined()
  })

  it('focused, the words node lights up its variables and their studies', () => {
    const g = drawnGraph(UNLINKED)
    const lit = focusConnections(g, { node: WORDS }).nodes
    for (const id of [...TEXT_VARIABLES, TRIM, SHHS]) expect(lit.has(drawnNode(g, id)!.id)).toBe(true)
    expect(lit.has(EPINEPHRINE)).toBe(false)
  })

  it('stay out of the study list and bundles when drawn', () => {
    const g = drawnGraph(UNLINKED, { textMatches: true })
    expect(studyList(g).map((s) => s.study.id)).not.toContain(base(TRIM))
    expect(bundles(g).map((b) => b.study)).not.toContain(base(TRIM))
  })
})
