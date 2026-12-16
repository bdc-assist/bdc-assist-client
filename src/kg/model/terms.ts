import { repointEdges, type KgAsked, type KgGraph, type KgNode } from './types'

// What the user asked about, as Dug resolved it: each call's `terms` attribute (the user's
// words → the concepts Dug took them to mean, how it matched each). See bdc-assist's README.

/** How Dug matched a term to a concept: `method` e.g. local_exact (by `field`: name or
 * synonym), local_fts (closest match by text search), name_resolution. */
export type KgMatch = { method?: string; field?: string | null }

/** One of a term's concepts, as Dug sent it: `n_variables` in BDC, `hub` a very general concept. */
export type KgTermConcept = { id: string; name?: string; match?: KgMatch; n_variables?: number; hub?: boolean }

/** A term a call resolved: the user's words, its concepts in Dug's order, find_cohort's `group`,
 * and the call's warnings (e.g. "no exact concept for 'asthma inhaler'; using closest match …"). */
export type KgTerm = { term: string; group?: number; concepts: KgTermConcept[]; warnings: string[] }

const CLOSEST = new Set(['local_fts', 'name_resolution'])

/** Dug matched the words to no name or synonym, but took the closest concept. */
export const isClosest = (match?: KgMatch) => CLOSEST.has(match?.method ?? '')

/** How a concept was matched, in words: "exact, by synonym", "closest match (text search)". */
export function matchText(match?: KgMatch): string | undefined {
  if (!match?.method) return undefined
  if (match.method === 'local_exact') return match.field ? `exact, by ${match.field}` : 'exact'
  if (match.method === 'local_fts') return 'closest match (text search)'
  if (match.method === 'name_resolution') return 'closest match (name resolution)'
  return match.method.replace(/_/g, ' ')
}

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [])

/** Every term the graph's calls resolved, in call order. */
export function graphTerms(graph: KgGraph): KgTerm[] {
  return (graph.calls ?? []).flatMap((call) => {
    const warnings = strings(call.attributes?.warnings)
    const sent = call.attributes?.terms
    const terms = Array.isArray(sent) ? (sent as Partial<KgTerm>[]) : []
    return terms.flatMap((t) => {
      const concepts = (t.concepts ?? []).filter((c) => typeof c?.id === 'string')
      return typeof t.term === 'string' && concepts.length
        ? [{ term: t.term, ...(typeof t.group === 'number' && { group: t.group }), concepts, warnings }]
        : []
    })
  })
}

/** The terms that found a node: its own concept, or any merged into it. */
export function termsOf(graph: KgGraph, node: KgNode): KgTerm[] {
  const ids = new Set(node.grouped?.map((n) => n.id) ?? [node.id])
  return graphTerms(graph).filter((t) => t.concepts.some((c) => ids.has(c.id)))
}

/** What Dug sent about one concept of a term (the first term with it), if any. */
export function termConcept(graph: KgGraph, id: string): KgTermConcept | undefined {
  for (const t of graphTerms(graph)) {
    const c = t.concepts.find((c) => c.id === id)
    if (c) return c
  }
  return undefined
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** "(asthma inhaler)", "(≈ asthma inhaler)": a node's `asked`, as shown under its name. */
export const askedText = (asked: KgAsked) => `(${asked.closest ? '≈ ' : ''}${asked.words})`

/**
 * Concepts as the user asked for them (Dug's terms; nothing inferred). With `group`, a term's
 * concepts become one node: Dug's first one's id and fields, labelled "<first> + N more",
 * listing them in `grouped` (Dug's order); terms that share a concept are one node. Each concept
 * (or term node) gets `asked`, the user's words, when they aren't its name or it's a closest
 * match: "Epinephrine" found by "asthma inhaler" is drawn "Epinephrine\n(≈ asthma inhaler)".
 * Edges are re-pointed and deduplicated. Pure; the graph itself when no call sent terms.
 */
export function termNodes(graph: KgGraph, group = true): KgGraph {
  const terms = graphTerms(graph)
  if (!terms.length) return graph
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))

  // terms sharing a concept are one: union-find over concept ids, in Dug's order
  const parent = new Map<string, string>()
  const root = (id: string): string => {
    const p = parent.get(id) ?? id
    return p === id ? id : root(p)
  }
  const order: string[] = []
  for (const t of terms) {
    for (const c of t.concepts) {
      if (!parent.has(c.id)) {
        parent.set(c.id, c.id)
        order.push(c.id)
      }
      const [a, b] = [root(t.concepts[0].id), root(c.id)]
      if (a !== b) parent.set(b, a)
    }
  }
  // each set: its concepts in the graph (Dug's order), the words that found them, closest or not
  const sets = new Map<string, { members: KgNode[]; words: string[]; closest: boolean }>()
  for (const id of order) {
    const r = root(id)
    const set = sets.get(r) ?? { members: [], words: [], closest: false }
    const node = byId.get(id)
    if (node?.type === 'concept') set.members.push(node)
    sets.set(r, set)
  }
  for (const t of terms) {
    const set = sets.get(root(t.concepts[0].id))!
    if (!set.words.some((w) => same(w, t.term))) set.words.push(t.term)
  }
  const askedFor = (label: string, words: string[], closest: boolean): KgAsked | undefined => {
    const text = words.join(', ')
    return closest ? { words: text, closest: true } : same(label, text) ? undefined : { words: text }
  }
  const closestOf = (id: string) => terms.some((t) => t.concepts.some((c) => c.id === id && isClosest(c.match)))

  const replace = new Map<string, KgNode>() // node id → its new node
  const idOf = new Map<string, string>() // a merged concept → its term node
  for (const { members, words } of sets.values()) {
    if (!members.length) continue
    if (group && members.length > 1) {
      const [first] = members
      const label = `${first.label} + ${members.length - 1} more`
      const asked = askedFor(first.label, words, closestOf(first.id))
      const seed = members.some((m) => m.seed)
      for (const m of members) idOf.set(m.id, first.id)
      replace.set(first.id, { ...first, label, grouped: members, ...(seed && { seed: true }), ...(asked && { asked }) })
    } else {
      for (const m of members) {
        const mine = terms.filter((t) => t.concepts.some((c) => c.id === m.id)).map((t) => t.term)
        const asked = askedFor(m.label, [...new Set(mine)], closestOf(m.id))
        if (asked) replace.set(m.id, { ...m, asked })
      }
    }
  }
  if (!replace.size) return graph
  const nodes = graph.nodes.flatMap((n) => {
    const to = idOf.get(n.id)
    if (to !== undefined && to !== n.id) return []
    return [replace.get(n.id) ?? n]
  })
  const edges = idOf.size ? repointEdges(graph.edges, idOf).filter((e) => e.source !== e.target) : graph.edges
  return { ...graph, nodes, edges }
}
