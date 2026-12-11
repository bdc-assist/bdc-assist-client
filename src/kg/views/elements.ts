import type { ElementDefinition } from 'cytoscape'

import { bundles } from '../model/bundle'
import { lookup, relations } from '../model/query'
import { edgeId, type KgGraph } from '../model/types'

/**
 * Cytoscape elements for a graph. Each node's data carries `order`, the key the
 * radial layout sorts by within a ring: studies by id, variables by their study's
 * id, so a study's variables sit together, next to it. Seeds carry `seed`. Concept → concept
 * edges get the class `relation`, and every edge its predicates joined as `predicate`.
 *
 * `bundled`: no variables; instead one edge per concept and study (class `bundle`,
 * id "bundle:concept->study", data `concept`, `study`, its `variables` and their `count`).
 * A bundle's `weight` is its count over the largest (0..1): its width, in proportion; when
 * every bundle has the same count, there's nothing to compare, so they're all EVEN_WEIGHT
 * (not all the widest). `range` defaults to the graph's own (bundleRange); pass another
 * graph's to keep widths when a filter hides some.
 */
export function toElements(graph: KgGraph, bundled = false, range?: BundleRange): ElementDefinition[] {
  if (bundled) return bundledElements(graph, range ?? bundleRange(graph))
  const { studyOf } = lookup(graph)
  const related = new Set(relations(graph))
  const order = (id: string, type: string) => (type === 'variable' ? `${studyOf.get(id) ?? ''} ${id}` : id)
  return [
    ...graph.nodes.map((n) => ({
      group: 'nodes' as const,
      data: {
        id: n.id,
        label: n.label,
        type: n.type,
        order: order(n.id, n.type),
        ...(n.seed && { seed: true }),
      },
    })),
    ...graph.edges.map((e) => {
      // concept → concept: a relationship between concepts (class `relation`), named by Dug
      const relation = related.has(e)
      return {
        group: 'edges' as const,
        data: { id: edgeId(e.source, e.target), source: e.source, target: e.target, predicate: e.predicates?.join(' / ') },
        ...(relation && { classes: 'relation' }),
      }
    }),
  ]
}

/** Bundles' weight when they all have the same count: the middle of the widths. */
export const EVEN_WEIGHT = 0.5

/** The fewest and most variables in one bundle (concept × study); 0 and 0 without variables. */
export type BundleRange = { smallest: number; largest: number }

/** `graph`'s BundleRange. */
export function bundleRange(graph: KgGraph): BundleRange {
  const counts = bundles(graph).map((b) => b.variables.length)
  // a loop, not Math.min(...counts): spreading a very long list overflows the stack
  let [smallest, largest] = [Infinity, 0]
  for (const c of counts) [smallest, largest] = [Math.min(smallest, c), Math.max(largest, c)]
  return { smallest: counts.length ? smallest : 0, largest }
}

function bundledElements(graph: KgGraph, { smallest, largest }: BundleRange): ElementDefinition[] {
  const weight = (count: number) =>
    largest <= 0 ? 1 : smallest === largest ? EVEN_WEIGHT : Math.min(1, count / largest)
  const all = bundles(graph)
  const variables = new Set(graph.nodes.filter((n) => n.type === 'variable').map((n) => n.id))
  const rest: KgGraph = {
    nodes: graph.nodes.filter((n) => !variables.has(n.id)),
    edges: graph.edges.filter((e) => !variables.has(e.source) && !variables.has(e.target)),
  }
  return [
    ...toElements(rest),
    ...all.map((b) => ({
      group: 'edges' as const,
      data: {
        id: `bundle:${edgeId(b.concept, b.study)}`,
        source: b.concept,
        target: b.study,
        concept: b.concept,
        study: b.study,
        variables: b.variables,
        count: b.variables.length,
        weight: weight(b.variables.length),
      },
      classes: 'bundle',
    })),
  ]
}
