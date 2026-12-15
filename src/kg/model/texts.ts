import { isTextMatch, lookup } from './query'
import { isClosest, termConcept } from './terms'
import { edgeId, viaOf, type KgAttributes, type KgGraph, type KgNode, type KgTextMatch } from './types'

// Variables Dug found by the words of a term in their text (find_variables' text_matches), not by a
// concept: the server links each to the term's concept with a text_match edge. Drawn off that
// concept's node as dashed links (to the variable, or to its study when bundled), never in bundles
// or counts; with Text matches on, or by default for a closest-match term (withoutExtras). One whose
// query resolved to no concept (with concepts= too) has no such edge: drawn with its study, with Text matches on.

/** Every text match in the graph, in edge order: the variable, the concept its term found, its study,
 * Dug's score and the words matched; then those linked to no concept (the server links a match only to
 * what the call's query resolved to), known by their node's text_match. */
export function textMatchList(graph: KgGraph): KgTextMatch[] {
  const { byId, studyOf, conceptsOf, textOf } = lookup(graph)
  const match = (variable: KgNode, a: KgAttributes, concept?: string): KgTextMatch => {
    const study = byId.get(studyOf.get(variable.id) ?? '')
    return {
      variable,
      ...(concept && { concept }),
      ...(study && { study }),
      ...(typeof a.score === 'number' && { score: a.score }),
      ...(typeof a.fts_terms === 'string' && { words: a.fts_terms }),
    }
  }
  const linked = graph.edges.filter(isTextMatch).flatMap((e) => {
    const variable = byId.get(e.source)
    const a = e.statements?.find((s) => viaOf(s) === 'text_match')?.attributes ?? {}
    return variable ? [match(variable, a, e.target)] : []
  })
  const unlinked = graph.nodes.filter(
    (n) => n.type === 'variable' && isAttributes(n.attributes?.text_match) && !conceptsOf.has(n.id) && !textOf.has(n.id),
  )
  return [...linked, ...unlinked.map((n) => match(n, n.attributes!.text_match as KgAttributes))]
}

const isAttributes = (v: unknown): v is KgAttributes => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Dug matched the term of concept `id` to it as the closest match (no exact concept): its text
 * matches are drawn by default. */
export const closestConcept = (graph: KgGraph, id: string) => isClosest(termConcept(graph, id)?.match)

/** Some text match (withoutExtras' `textMatches`) is on a closest-match term: what Text matches starts as. */
export const closestTexts = (graph: KgGraph) =>
  (graph.textMatches ?? []).some((t) => t.concept !== undefined && closestConcept(graph, t.concept))

/** The text matches (withoutExtras' `textMatches`) on a concept, or on one merged into it. */
export function textMatchesOf(graph: KgGraph, concept: KgNode): KgTextMatch[] {
  const ids = new Set([concept.id, ...(concept.grouped?.map((n) => n.id) ?? [])])
  return (graph.textMatches ?? []).filter((t) => t.concept !== undefined && ids.has(t.concept))
}

/** The words the text matches matched ("asthma inhaler"), each once. */
export const textWords = (graph: KgGraph) => [
  ...new Set((graph.textMatches ?? []).flatMap((t) => (t.words ? [t.words] : []))),
]

/** "Has “asthma inhaler” in its text, not linked to a concept · score 0.2". */
export function textMatchText(t: Pick<KgTextMatch, 'words' | 'score'>): string {
  const words = t.words ? `“${t.words}”` : 'the words'
  return [`Has ${words} in its text, not linked to a concept`, t.score !== undefined && `score ${t.score}`]
    .filter(Boolean)
    .join(' · ')
}

/** A concept's text matches in one study, as one link (bundled views): the drawn variables. */
export type TextLink = { concept: string; study: string; variables: string[]; words?: string }

/** The drawn text-match edges as one link per concept and study (variables without a study are
 * left out), in the order their first variable appears: drawn instead of the variables, kept out of bundles. */
export function textLinks(graph: KgGraph): TextLink[] {
  const { studyOf } = lookup(graph)
  const out = new Map<string, TextLink>()
  for (const e of graph.edges.filter(isTextMatch)) {
    const study = studyOf.get(e.source)
    if (!study) continue
    const key = edgeId(e.target, study)
    const link = out.get(key) ?? { concept: e.target, study, variables: [] }
    const words = e.statements?.find((s) => viaOf(s) === 'text_match')?.attributes?.fts_terms
    if (!link.words && typeof words === 'string') link.words = words
    if (!link.variables.includes(e.source)) link.variables.push(e.source)
    out.set(key, link)
  }
  return [...out.values()]
}
