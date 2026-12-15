import { predicateWords, textWords, titleWords, type KgGraph, type RelationGroup } from '@/kg'

// The graph panel's sentences about what's found but not drawn, or drawn apart: plain text, so the
// panel and an email of the answer (email-export.tsx) say the same

export const quoted = (words: string[]) => words.map((w) => `“${w}”`).join(', ')
const studies = (n: number) => (n === 1 ? '1 study' : `${n} studies`)
const variables = (n: number) => (n === 1 ? '1 variable' : `${n} variables`)
const their = (n: number) => (n === 1 ? 'its' : 'their')

/** "No concept matched “asthma COPD”; 1 study has the words in its title". */
export function onlyTitlesLine(graph: KgGraph): string {
  const n = graph.titleOnly?.length ?? 0
  const words = quoted(titleWords(graph)) || 'the words'
  return `No concept matched ${words}; ${studies(n)} ${n === 1 ? 'has' : 'have'} the words in ${their(n)} title`
}

/** "6 more studies with “asthma” in their title". */
export function titleNote(graph: KgGraph): string {
  const n = graph.titleOnly?.length ?? 0
  const words = quoted(titleWords(graph))
  return `${n} more ${n === 1 ? 'study' : 'studies'}${words ? ` with ${words}` : ''} in ${their(n)} title`
}

/** "3 variables with “asthma inhaler” in their text". */
export function textNote(graph: KgGraph): string {
  const n = new Set((graph.textMatches ?? []).map((t) => t.variable.id)).size
  const words = quoted(textWords(graph))
  return `${variables(n)}${words ? ` with ${words}` : ''} in ${their(n)} text`
}

/** A relationship group's heading, the asked concept where the statements put it: "treats asthma"
 * (its neighbours treat it), "asthma related to", "not causes asthma". */
export function relationHeading(g: RelationGroup, asked: string): string {
  const kind = predicateWords(g.predicate)
  const words = g.direction === 'incoming' ? `${kind} ${asked}` : `${asked} ${kind}`
  return g.negated ? `not ${words}` : words
}

/** "3", or "3 of 11" when Dug has more than it gave. */
export const relationCount = (g: RelationGroup) => {
  const n = g.statements.length
  return g.total !== undefined && g.total > n ? `${n} of ${g.total}` : String(n)
}
