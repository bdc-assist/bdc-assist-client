import {
  drawnGraph,
  dugTotal,
  graphTerms,
  isClosest,
  isSample,
  onlyTexts,
  onlyTitles,
  predicateWords,
  textWords,
  titleWords,
  type DrawOptions,
  type KgGraph,
  type KgNode,
  type RelationGroup,
} from '@/kg'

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

/** "No concept matched “inhaler”; 3 variables have the words in their text". */
export function onlyTextsLine(graph: KgGraph): string {
  const n = new Set((graph.textMatches ?? []).map((t) => t.variable.id)).size
  const words = quoted(textWords(graph)) || 'the words'
  return `No concept matched ${words}; ${variables(n)} ${n === 1 ? 'has' : 'have'} the words in ${their(n)} text`
}

/** "3 variables with “asthma inhaler” in their text". */
export function textNote(graph: KgGraph): string {
  const n = new Set((graph.textMatches ?? []).map((t) => t.variable.id)).size
  const words = quoted(textWords(graph))
  return `${variables(n)}${words ? ` with ${words}` : ''} in ${their(n)} text`
}

const many = (n: number, one: string, more: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** What a graph's search was for, in the user's words: each term Dug resolved ("COPD", not its concepts' names;
 * a closest match "Epinephrine (≈ “asthma inhaler”)"), then the seeds no term covers (explain_concept's concept,
 * get_variable's variable), then words that only matched titles or text, quoted (“inhaler”). Seeds as sent, not as
 * drawn: a concept asked about is named even when nothing of it is drawn. */
export function searched(graph: KgGraph): string[] {
  const names: string[] = []
  const covered = new Set<string>()
  for (const t of graphTerms(graph)) {
    t.concepts.forEach((c) => covered.add(c.id))
    const closest = t.concepts.filter((c) => isClosest(c.match))
    names.push(closest.length ? `${closest.map((c) => c.name ?? c.id).join(', ')} (≈ “${t.term}”)` : t.term)
  }
  for (const n of graph.nodes) if (n.seed && !covered.has(n.id)) names.push(n.label)
  // after withoutExtras (drawnGraph), which lists the matches
  const listed = drawnGraph(graph, { titleMatches: false, textMatches: false })
  const matched = [...(listed.titleOnly?.length ? titleWords(listed) : []), ...textWords(listed)]
  const terms = graphTerms(graph).map((t) => t.term)
  for (const w of matched) if (!terms.some((t) => same(t, w))) names.push(`“${w}”`)
  return [...new Set(names)]
}

/**
 * The graph card's (and tool view's) line: what was searched, then what it found, in concepts and studies;
 * variables only when there's neither, or Dug gives their total. "asthma: 99 studies · also 6 by title",
 * "body mass index: 4+ studies, 195 variables", "asthma: 29+ concepts" (explain_concept), "MF4: 1 concept, 1
 * study" (get_variable). Counts are Dug's total where it gives one for the type (dugTotal), else what's drawn,
 * with "+" when the graph is a sample (isSample). Title and text matches are never counted in, only noted
 * after; with nothing else they're the result ("“inhaler”: 3 variables by text"). The same for every tool:
 * nothing here asks which one made the graph. `options`: the grouping drawn (collapseVersions, groupSynonyms).
 */
export function headerLine(
  graph: KgGraph,
  options: Pick<DrawOptions, 'collapseVersions' | 'groupSynonyms'> = {},
): string {
  const linked = drawnGraph(graph, { ...options, titleMatches: false, textMatches: false })
  const titles = linked.titleOnly?.length ?? 0
  const texts = new Set((linked.textMatches ?? []).map((t) => t.variable.id)).size
  const what = searched(graph).join(', ')
  const line = (found: string) => (what ? `${what}: ${found}` : found)

  // nothing but matches: they're what was found
  if (onlyTitles(linked)) return line(`${many(titles, 'study', 'studies')} by title`)
  if (onlyTexts(linked)) return line(`${many(texts, 'variable', 'variables')} by text`)

  const total = dugTotal(graph)
  const sample = isSample(graph)
  const found = (type: KgNode['type']) => linked.nodes.filter((n) => n.type === type && !n.seed).length
  const count = (type: KgNode['type'], one: string, more: string) => {
    if (total?.type === type) return many(total.total, one, more)
    const n = found(type)
    return sample ? `${n.toLocaleString('en-US')}+ ${more}` : many(n, one, more)
  }
  const counts = [
    found('concept') > 0 && count('concept', 'concept', 'concepts'),
    found('study') > 0 && count('study', 'study', 'studies'),
    ((!found('concept') && !found('study')) || total?.type === 'variable') &&
      found('variable') > 0 &&
      count('variable', 'variable', 'variables'),
  ].filter((c): c is string => !!c)
  const also = [titles && `also ${titles} by title`, texts && `also ${texts} by text`].filter(Boolean)
  return [line(counts.join(', ') || 'nothing found'), ...also].join(' · ')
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
