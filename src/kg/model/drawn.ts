import { sharedOnly } from './bridges'
import { collapseVersions } from './collapse'
import { groupSynonyms } from './group'
import { termNodes } from './terms'
import { studyAbout } from './about'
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
}

export const DRAW_DEFAULTS = { collapseVersions: true, groupSynonyms: true, sharedOnly: false } as const satisfies DrawOptions

/** The options that change what's drawn (a redraw), as opposed to how. */
export const DRAW_OPTIONS = Object.keys(DRAW_DEFAULTS) as (keyof DrawOptions)[]

/**
 * The graph as the views draw it with `options`: studies told what they're about (studyAbout), what
 * no view draws yet left out (withoutExtras),
 * releases merged, concepts labelled with the words that found them (merged by term when grouping:
 * termNodes), then synonyms, then reduced to what the seeds share (after merging: it can
 * create bridges). Use it for anything shown next to a view (a list, details), so ids match what's drawn.
 */
export function drawnGraph(graph: KgGraph, options: DrawOptions = {}): KgGraph {
  const o = { ...DRAW_DEFAULTS, ...options }
  let g = withoutExtras(studyAbout(graph))
  if (o.collapseVersions) g = collapseVersions(g)
  g = termNodes(g, o.groupSynonyms)
  if (o.groupSynonyms) g = groupSynonyms(g)
  return o.sharedOnly ? sharedOnly(g) : g
}

// what a study's description (kept as its `about`: studyAbout), its title, or a variable's words
// matched (drawn their own way: not yet)
const EXTRA_VIAS = new Set(['study_mentions', 'title_match', 'text_match'])
const isExtra = (s: KgStatement) => isNegated(s) || EXTRA_VIAS.has(viaOf(s) ?? '')
const isCore = (e: KgEdge) => !e.statements?.length || e.statements.some((s) => !isExtra(s))

/**
 * The graph without what the views don't draw yet: edges with nothing but negated statements
 * (explain_concept's "does not") or matches by a study's description or title or a variable's
 * words (study → concept, text matches); then the nodes those edges alone linked, and studies
 * found by their title only. Variables' own links and concept relationships stay. The graph
 * itself when there's nothing to leave out.
 */
export function withoutExtras(graph: KgGraph): KgGraph {
  const edges = graph.edges.filter(isCore)
  const linked = new Set(edges.flatMap((e) => [e.source, e.target]))
  const before = new Set(graph.edges.flatMap((e) => [e.source, e.target]))
  const nodes = graph.nodes.filter((n) => linked.has(n.id) || (!before.has(n.id) && !n.attributes?.title_match))
  return edges.length === graph.edges.length && nodes.length === graph.nodes.length ? graph : { ...graph, nodes, edges }
}
