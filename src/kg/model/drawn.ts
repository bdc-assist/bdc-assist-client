import { sharedOnly } from './bridges'
import { collapseVersions } from './collapse'
import { groupSynonyms } from './group'
import { termNodes } from './terms'
import { studyAbout } from './about'
import { titleOnly } from './titles'
import { closestConcept, textMatchList, wordsNodes } from './texts'
import { isTextMatch, lookup } from './query'
import { isNegated, viaOf, type KgEdge, type KgGraph, type KgStatement } from './types'

/** How a graph is drawn: what's merged, and what's left out. Every view takes these. */
export type DrawOptions = {
  /** Merge the releases of a study or variable into one node (default true). */
  collapseVersions?: boolean
  /** Merge each term's concepts into one node (see termNodes), and concepts with exactly the
   * same neighbours, e.g. a search's synonyms (see groupSynonyms; default true). */
  groupSynonyms?: boolean
  /** Show only what two or more seeds share (see bridges/sharedOnly; default false). */
  sharedOnly?: boolean
  /** Draw studies found by their title only (see withoutExtras; default true; false: listed, not drawn). */
  titleMatches?: boolean
  /** Draw the variables found by their text, not a concept (see withoutExtras; default 'closest': those of
   * a term Dug matched to its closest concept, and those linked to no concept; false: listed, not drawn). */
  textMatches?: boolean | 'closest'
}

export const DRAW_DEFAULTS = {
  collapseVersions: true,
  groupSynonyms: true,
  sharedOnly: false,
  titleMatches: true,
  textMatches: 'closest',
} as const satisfies DrawOptions

/** The options that change what's drawn (a redraw), as opposed to how. */
export const DRAW_OPTIONS = Object.keys(DRAW_DEFAULTS) as (keyof DrawOptions)[]

/**
 * The graph as the views draw it with `options`: studies told what they're about (studyAbout), what
 * isn't drawn left out (withoutExtras; title-only studies with `titleMatches`, text matches with `textMatches`), releases merged, concepts labelled with the words that found them (merged by term when grouping:
 * termNodes), then synonyms, then reduced to what the seeds share (after merging: it can
 * create bridges). Use it for anything shown next to a view (a list, details), so ids match what's drawn.
 */
export function drawnGraph(graph: KgGraph, options: DrawOptions = {}): KgGraph {
  const o = { ...DRAW_DEFAULTS, ...options }
  let g = withoutExtras(studyAbout(graph), o.titleMatches, o.textMatches)
  if (o.collapseVersions) g = collapseVersions(g)
  g = termNodes(g, o.groupSynonyms)
  if (o.groupSynonyms) g = groupSynonyms(g)
  return o.sharedOnly ? sharedOnly(g) : g
}

// what a study's description (kept as its `about`: studyAbout), its title, or a variable's words
// matched: drawn their own way, or not at all
const EXTRA_VIAS = new Set(['study_mentions', 'title_match', 'text_match'])
const isExtra = (s: KgStatement) => isNegated(s) || EXTRA_VIAS.has(viaOf(s) ?? '')

/**
 * The graph without what the views don't draw: edges with nothing but negated statements (except
 * between two concepts: explain_concept's "does not", drawn as negated links) or matches by a study's
 * description or title or a variable's words (study → concept, text matches); then the nodes those
 * edges alone linked, and studies found by their title only. Variables' own links and concept
 * relationships stay.
 * `titleMatches`: the title-only studies stay, with their title links (the views draw those
 * their own way). `textMatches`: the text matches stay (variable → concept), with their variables and
 * studies; 'closest': only those of a term Dug matched to its closest concept (closestConcept), and those
 * linked to no concept. Those linked to no concept are drawn off a node for their words (wordsNodes). Without,
 * a variable on no concept but by a text match goes, with its study link. Either kind also stays when
 * there'd be nothing else to draw. The title-only studies are listed as `titleOnly` and the text
 * matches as `textMatches` either way. The graph itself when there's nothing to leave out or list.
 */
export function withoutExtras(
  graph: KgGraph,
  titleMatches = false,
  textMatches: boolean | 'closest' = false,
): KgGraph {
  const titles = titleOnly(graph)
  const texts = textMatchList(graph)
  const titled = new Set(titles.map((t) => t.study.id))
  const textVariables = new Set(texts.map((t) => t.variable.id))
  const unlinked = new Set(texts.filter((t) => t.concept === undefined).map((t) => t.variable.id)) // no concept to draw off
  const { type } = lookup(graph)
  const before = new Set(graph.edges.flatMap((e) => [e.source, e.target]))
  const words = wordsNodes(texts)
  const keep = (withTitles: boolean, withTexts: boolean | 'closest') => {
    const withUnlinked = withTexts !== false // drawn by default: nothing else explains them
    const keptText = (e: KgEdge) =>
      isTextMatch(e) && (withTexts === true || (withTexts === 'closest' && closestConcept(graph, e.target)))
    // between two concepts, what Dug says doesn't hold is drawn too (a negated link)
    const relation = (e: KgEdge) => type.get(e.source) === 'concept' && type.get(e.target) === 'concept'
    const isCore = (e: KgEdge) =>
      !e.statements?.length ||
      keptText(e) ||
      (relation(e) && e.statements.some((s) => !EXTRA_VIAS.has(viaOf(s) ?? ''))) ||
      e.statements.some((s) => !isExtra(s) || (withTitles && viaOf(s) === 'title_match' && titled.has(e.source)))
    const core = graph.edges.filter(isCore)
    // a variable found by its text alone, its text match left out: it goes, with its study link (one linked to
    // no concept stays with its study link, and a link to its words node, when those are drawn)
    const onConcept = new Set(core.filter((e) => type.get(e.target) === 'concept').map((e) => e.source))
    const edges = [
      ...core.filter((e) => !textVariables.has(e.source) || onConcept.has(e.source) || (withUnlinked && unlinked.has(e.source))),
      ...(withUnlinked ? words.edges : []),
    ]
    const linked = new Set(edges.flatMap((e) => [e.source, e.target]))
    // a node that came with no links stays (Dug found it), but not a text match: it goes with the others
    const nodes = [
      ...graph.nodes.filter(
        (n) =>
          linked.has(n.id) ||
          (!before.has(n.id) && !n.attributes?.title_match && !unlinked.has(n.id)) ||
          (withTitles && titled.has(n.id)),
      ),
      ...(withUnlinked ? words.nodes : []),
    ]
    return { nodes, edges }
  }
  let { nodes, edges } = keep(titleMatches, textMatches)
  // nothing else: the title and text matches
  if (!nodes.length && (titles.length || texts.length)) ({ nodes, edges } = keep(true, true))
  if (edges.length === graph.edges.length && nodes.length === graph.nodes.length && !titles.length && !texts.length)
    return graph
  return {
    ...graph,
    nodes,
    edges,
    ...(titles.length && { titleOnly: titles }),
    ...(texts.length && { textMatches: texts }),
  }
}
