import { viaOf, type KgGraph, type KgNode, type KgTitleMatch } from './types'

// Studies Dug found by their title (find_studies with a `query`: its title_matches). One with
// variables on what was asked is drawn as any study, its title match a line in its details; one
// found by its title only (titleOnly) is listed, and drawn only on request (withoutExtras).

/** The studies found by their title only: Dug's title_match, and no variables linked to them. */
export function titleOnly(graph: KgGraph): KgTitleMatch[] {
  const type = new Map(graph.nodes.map((n) => [n.id, n.type]))
  const withVariables = new Set(graph.edges.filter((e) => type.get(e.source) === 'variable').map((e) => e.target))
  return graph.nodes
    .filter((n) => n.type === 'study' && n.attributes?.title_match === true && !withVariables.has(n.id))
    .map((study) => ({
      study,
      concepts: graph.edges
        .filter((e) => e.source === study.id && e.statements?.some((s) => viaOf(s) === 'title_match'))
        .map((e) => e.target),
    }))
}

/** The words looked for in titles: the query of the graph's calls that had one ("asthma"). */
export function titleWords(graph: KgGraph): string[] {
  const words = (graph.calls ?? []).flatMap((c) => (typeof c.args?.query === 'string' ? [c.args.query] : []))
  return [...new Set(words)]
}

/** The title-only studies (withoutExtras' `titleOnly`) whose words resolved to a concept, or
 * to one merged into it. */
export function titleMatchesOf(graph: KgGraph, concept: KgNode): KgNode[] {
  const ids = new Set([concept.id, ...(concept.grouped?.map((n) => n.id) ?? [])])
  return (graph.titleOnly ?? []).filter((t) => t.concepts.some((c) => ids.has(c))).map((t) => t.study)
}

/** Nothing drawn but studies found by their title: the words matched no concept with variables. */
export const onlyTitles = (graph: KgGraph) =>
  graph.nodes.length > 0 && graph.nodes.every((n) => n.type === 'study' && n.attributes?.title_match === true)

/** The drawn node for an id (a study, a variable): itself, or the node its releases were merged into. */
export const drawnNode = (graph: KgGraph, id: string) =>
  graph.nodes.find((n) => n.id === id || n.versions?.includes(id))
