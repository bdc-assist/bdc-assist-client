import { edgeId, isNegated, viaOf, type KgEdge, type KgGraph, type KgNode, type KgNodeType } from './types'

/** A graph's lookups, worked out once: what the model's functions keep asking. */
export type Lookup = {
  byId: Map<string, KgNode>
  type: Map<string, KgNodeType>
  seeds: Set<string>
  /** A node's edges' targets, in edge order. */
  targets: Map<string, string[]>
  /** Both ways: each neighbour, with the edge's id (edgeId), in edge order. */
  around: Map<string, { other: string; edge: string }[]>
  /** A variable's study (its edge to a study). */
  studyOf: Map<string, string>
  /** A variable's concepts (those it mentions: not a text match's), in edge order. */
  conceptsOf: Map<string, string[]>
  /** A variable's concepts by a text match only (isTextMatch), in edge order. */
  textOf: Map<string, string[]>
}

// Graphs are never changed once made (every function here returns a new one), so their
// lookups can be kept for as long as the graph is
const cache = new WeakMap<KgGraph, Lookup>()

const add = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
  const list = m.get(k)
  if (list) list.push(v)
  else m.set(k, [v])
}

/** The graph's lookups (see Lookup), cached: a graph must not be changed after this. */
export function lookup(graph: KgGraph): Lookup {
  const seen = cache.get(graph)
  if (seen) return seen
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const type = new Map(graph.nodes.map((n) => [n.id, n.type]))
  const l: Lookup = {
    byId,
    type,
    seeds: new Set(graph.nodes.filter((n) => n.seed).map((n) => n.id)),
    targets: new Map(),
    around: new Map(),
    studyOf: new Map(),
    conceptsOf: new Map(),
    textOf: new Map(),
  }
  for (const e of graph.edges) {
    const edge = edgeId(e.source, e.target)
    add(l.targets, e.source, e.target)
    add(l.around, e.source, { other: e.target, edge })
    add(l.around, e.target, { other: e.source, edge })
    if (type.get(e.source) !== 'variable') continue
    const t = type.get(e.target)
    if (t === 'study') l.studyOf.set(e.source, e.target)
    if (t === 'concept' && mentions(e)) add(l.conceptsOf, e.source, e.target)
    else if (t === 'concept' && isTextMatch(e)) add(l.textOf, e.source, e.target)
  }
  cache.set(graph, l)
  return l
}

/** A variable → concept edge says the variable mentions the concept: not only a text match (its words
 * matched the search, Dug names no concept) or a negated statement. */
export const mentions = (e: KgEdge) =>
  !e.statements?.length || e.statements.some((s) => !isNegated(s) && viaOf(s) !== 'text_match')

/** A variable → concept edge that's only a text match: Dug found the variable by the words of the term
 * in its text, and linked it to no concept (the server links it to the term's). */
export const isTextMatch = (e: KgEdge) =>
  !mentions(e) && !!e.statements?.some((s) => !isNegated(s) && viaOf(s) === 'text_match')

/** The concept → concept edges: relationships between concepts (e.g. from
 * explain_concept), as opposed to variables' links. */
export function relations(graph: KgGraph): KgEdge[] {
  const { type } = lookup(graph)
  return graph.edges.filter((e) => type.get(e.source) === 'concept' && type.get(e.target) === 'concept')
}
