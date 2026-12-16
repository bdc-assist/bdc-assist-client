import { isAbout } from './about'
import { dugCounts, pairCount } from './counts'
import { lookup } from './query'
import { type KgGraph, type KgNode } from './types'

export type ListVariable = {
  variable: KgNode
  concepts: KgNode[] // the concepts it's linked to
}

export type ListConceptGroup = {
  concept: KgNode | null // null: variables on no concept
  variables: ListVariable[] // the study's variables on it (a concept × study pair), by label, then id
  count: number // how many it has: Dug's count where it gives one (see dugCounts), else as many as are listed
  about?: boolean // whether the study's description mentions the concept, where Dug says (isAbout)
}

export type ListStudy = {
  study: KgNode
  concepts: KgNode[] // every concept its variables are linked to, in graph order
  variables: ListVariable[] // all of them, once each, by label, then id
  byConcept: ListConceptGroup[] // the same, grouped by concept in graph order; a variable
  // on two concepts is in both groups
}

/**
 * The graph as a list, grouped by study: each study with the concepts it covers
 * and its variables, also grouped by concept (study → concept → variables).
 * Studies covering more seeds (or concepts, without seeds) come first, then by name,
 * so with several seeds the shared studies lead. A variable without a study (Dug always
 * gives one) is left out, and one on no concept but by a text match (listed on its own). For a list or table view, or a text alternative to the graph.
 */
export function studyList(graph: KgGraph): ListStudy[] {
  const { byId, studyOf, conceptsOf: conceptIdsOf, textOf } = lookup(graph)
  const dug = dugCounts(graph)
  const conceptOrder = new Map(graph.nodes.filter((n) => n.type === 'concept').map((n, i) => [n.id, i]))
  const conceptsOf = (id: string) => (conceptIdsOf.get(id) ?? []).map((c) => byId.get(c)!)
  const inOrder = (cs: KgNode[]) => [...new Set(cs)].sort((a, b) => conceptOrder.get(a.id)! - conceptOrder.get(b.id)!)

  const groups = new Map<string, ListVariable[]>()
  for (const v of graph.nodes) {
    const key = v.type === 'variable' && studyOf.get(v.id)
    if (!key) continue
    const item = { variable: v, concepts: inOrder(conceptsOf(v.id)) }
    if (!item.concepts.length && (textOf.has(v.id) || !!v.attributes?.text_match)) continue // a text match only: listed on its own
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  // how many of what was asked about a study covers (any concepts when nothing was asked about)
  const anySeeds = graph.nodes.some((n) => n.seed)
  const covered = (cs: KgNode[]) => (anySeeds ? cs.filter((c) => c.seed).length : cs.length)
  const byLabel = (a: ListVariable, b: ListVariable) =>
    a.variable.label.localeCompare(b.variable.label) || a.variable.id.localeCompare(b.variable.id)
  return [...groups]
    .map(([id, variables]) => {
      const sorted = variables.sort(byLabel)
      const concepts = inOrder(variables.flatMap((v) => v.concepts))
      const byConcept: ListConceptGroup[] = concepts.map((c) => {
        const vs = sorted.filter((v) => v.concepts.includes(c))
        const about = isAbout(byId.get(id)!, c)
        return { concept: c, variables: vs, count: pairCount(dug(c.id, id), vs.length), ...(about !== undefined && { about }) }
      })
      const loose = sorted.filter((v) => !v.concepts.length)
      if (loose.length) byConcept.push({ concept: null, variables: loose, count: loose.length })
      return { study: byId.get(id)!, concepts, variables: sorted, byConcept }
    })
    .sort((a, b) => covered(b.concepts) - covered(a.concepts) || a.study.label.localeCompare(b.study.label))
}

/** The graph's concepts, the ones asked about (seeds) first, then in
 * graph order: the list for a graph without variables (e.g. explain_concept),
 * where studyList has nothing. */
export function conceptList(graph: KgGraph): KgNode[] {
  const concepts = graph.nodes.filter((n) => n.type === 'concept')
  return [...concepts.filter((n) => n.seed), ...concepts.filter((n) => !n.seed)]
}
