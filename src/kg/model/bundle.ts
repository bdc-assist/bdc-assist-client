import { dugCounts, pairCount } from './counts'
import { lookup } from './query'
import type { KgGraph } from './types'

/** The variables a study has on a concept, as one link: those drawn (`variables`) and how
 * many it has in all (`count`: Dug's, where it says, else as many as are drawn). */
export type Bundle = { concept: string; study: string; variables: string[]; count: number }

/**
 * The graph's variables as bundles: one per concept and study, listing the study's
 * variables on that concept (graph order). A variable on two concepts is in both; one
 * without a study (Dug always gives one) is in none. Bundles are in the order their
 * first variable appears. Flow draws them as bands, node-link as links. `count`: see dugCounts.
 */
export function bundles(graph: KgGraph): Bundle[] {
  const { studyOf, conceptsOf } = lookup(graph)
  const out = new Map<string, Bundle>()
  for (const n of graph.nodes) {
    const study = n.type === 'variable' && studyOf.get(n.id)
    if (!study) continue
    for (const concept of conceptsOf.get(n.id) ?? []) {
      const key = JSON.stringify([concept, study])
      const bundle = out.get(key) ?? { concept, study, variables: [], count: 0 }
      bundle.variables.push(n.id)
      out.set(key, bundle)
    }
  }
  const dug = dugCounts(graph)
  return [...out.values()].map((b) => ({ ...b, count: pairCount(dug(b.concept, b.study), b.variables.length) }))
}
