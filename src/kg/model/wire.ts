import { edgeId, type KgEdge, type KgGraph, type KgNode, type KgNodeType } from './types.ts' // .ts: npm run fixtures runs this file in plain Node

// The API's `kg` field (the `sources` and `done` events, POST /chat): one graph per
// tool call, attached by the Dug interceptor (bdc-assist: examples/bdc/interceptors.py).

export type KgWireNode = {
  id: string
  name?: string
  type?: string // the node's role (concept | variable | study)
  category?: string // concepts: Dug's biolink category
  description?: string
}

export type KgWireEdge = { subject: string; object: string; predicate?: string }

export type KgWireEntry = {
  tool: string
  args?: Record<string, unknown>
  label?: string // the graph in the user's terms
  seeds?: string[] // ids of the nodes the call asked about (none for searches)
  nodes: KgWireNode[]
  edges: KgWireEdge[]
}

const TYPES: readonly string[] = ['concept', 'variable', 'study'] satisfies KgNodeType[]

/** The role of a wire node: its `type` if it names one we draw, else a concept. */
const nodeType = (n: KgWireNode): KgNodeType => (n.type && TYPES.includes(n.type) ? (n.type as KgNodeType) : 'concept')

/**
 * Merge the API's per-call graphs into one graph for the views: nodes by id (the
 * first call's fields win, except that a missing description is taken from a later
 * call), edges by endpoints (one edge per pair, keeping
 * all its predicates). Concept–concept edges are kept. A node any call asked about
 * (its `seeds`) is a `seed`. Returns null when there is nothing to draw (no list, or no edges).
 */
export function fromKgList(value: unknown): KgGraph | null {
  if (!Array.isArray(value)) return null
  const nodes = new Map<string, KgNode>()
  const edges = new Map<string, KgEdge>()
  const seeds = new Set<string>()
  for (const entry of value as KgWireEntry[]) {
    for (const id of entry?.seeds ?? []) seeds.add(id)
    for (const n of entry?.nodes ?? []) {
      if (!n?.id) continue
      const seen = nodes.get(n.id)
      if (seen) {
        if (!seen.description && n.description) seen.description = n.description
        continue
      }
      const type = nodeType(n)
      const node: KgNode = { id: n.id, label: n.name || n.id, type }
      if (type === 'concept' && n.category) node.concept_type = n.category
      if (n.description) node.description = n.description
      nodes.set(n.id, node)
    }
    for (const e of entry?.edges ?? []) {
      if (!e?.subject || !e.object) continue
      const key = edgeId(e.subject, e.object)
      const edge = edges.get(key) ?? { source: e.subject, target: e.object }
      // one edge per pair; every way they're related is kept on it
      if (e.predicate && !edge.predicates?.includes(e.predicate)) edge.predicates = [...(edge.predicates ?? []), e.predicate]
      edges.set(key, edge)
    }
  }
  // a seed no call described (the server drops those) is ignored
  for (const id of seeds) {
    const node = nodes.get(id)
    if (node) node.seed = true
  }
  // an edge to a node no call described (shouldn't happen): keep the graph consistent
  const kept = [...edges.values()].filter((e) => nodes.has(e.source) && nodes.has(e.target))
  return kept.length ? { nodes: [...nodes.values()], edges: kept } : null
}

export type KgPart = { label: string; graph: KgGraph } // one tool call's graph, for showing it on its own

/** A graph entry in the user's terms: the server's `label` (it always sends one), else the tool's name in words. */
export const kgLabel = (entry: KgWireEntry): string => entry.label || (entry.tool ?? 'graph').replace(/_/g, ' ')

/** Each entry of the API's `kg` that has something to draw, labelled (kgLabel). */
export function kgParts(value: unknown): KgPart[] {
  if (!Array.isArray(value)) return []
  return (value as KgWireEntry[]).flatMap((entry) => {
    const graph = fromKgList([entry])
    return graph ? [{ label: kgLabel(entry), graph }] : []
  })
}
