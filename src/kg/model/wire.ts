import {
  addStatements,
  edgeId,
  isNegated,
  type KgAttributes,
  type KgCall,
  type KgEdge,
  type KgGraph,
  type KgNode,
  type KgNodeType,
  type KgStatement,
} from './types.ts' // .ts: npm run fixtures runs this file in plain Node

// The API's `kg` field (the `sources` and `done` events, POST /chat): one graph per
// tool call, attached by the Dug interceptor (bdc-assist: examples/bdc/interceptors.py).

export type KgWireNode = {
  id: string
  name?: string
  type?: string // the node's role (concept | variable | study)
  category?: string // concepts: Dug's biolink category
  description?: string
  attributes?: KgAttributes // Dug's other fields (bdc-assist README: the kg contract)
}

export type KgWireEdge = { subject: string; object: string; predicate?: string; attributes?: KgAttributes }

export type KgWireEntry = {
  tool: string
  args?: Record<string, unknown>
  label?: string // the graph in the user's terms
  seeds?: string[] // ids of the nodes the call asked about (none for searches)
  attributes?: KgAttributes // the graph's own: Dug's total, terms, warnings, …
  nodes: KgWireNode[]
  edges: KgWireEdge[]
}

const TYPES: readonly string[] = ['concept', 'variable', 'study'] satisfies KgNodeType[]

/** The role of a wire node: its `type` if it names one we draw, else a concept. */
const nodeType = (n: KgWireNode): KgNodeType => (n.type && TYPES.includes(n.type) ? (n.type as KgNodeType) : 'concept')

/**
 * Merge the API's per-call graphs into one graph for the views: nodes by id (the
 * first call's fields win, except that a missing description is taken from a later
 * call; attributes add up, the first value of each staying), edges by endpoints (one
 * edge per pair, keeping everything said about it as `statements`, and the
 * predicates of those that hold as `predicates`). A node any call asked about
 * (its `seeds`) is a `seed`. Each call is listed in `calls`, with its graph attributes.
 * Returns null when there is nothing to draw (no list, or no nodes). A graph can have nodes
 * and no edges: e.g. studies found by their title only, when the words matched no concept.
 */
export function fromKgList(value: unknown): KgGraph | null {
  if (!Array.isArray(value)) return null
  const nodes = new Map<string, KgNode>()
  const edges = new Map<string, KgEdge>()
  const seeds = new Set<string>()
  const calls: KgCall[] = []
  for (const entry of value as KgWireEntry[]) {
    if (!entry) continue
    calls.push({
      tool: entry.tool,
      label: kgLabel(entry),
      ...(entry.args && { args: entry.args }),
      ...(entry.attributes && { attributes: entry.attributes }),
    })
    for (const id of entry.seeds ?? []) seeds.add(id)
    for (const n of entry.nodes ?? []) {
      if (!n?.id) continue
      const seen = nodes.get(n.id)
      if (seen) {
        if (!seen.description && n.description) seen.description = n.description
        if (n.attributes) seen.attributes = { ...n.attributes, ...seen.attributes }
        continue
      }
      const type = nodeType(n)
      const node: KgNode = { id: n.id, label: n.name || n.id, type }
      if (type === 'concept' && n.category) node.concept_type = n.category
      if (n.description) node.description = n.description
      if (n.attributes) node.attributes = { ...n.attributes }
      nodes.set(n.id, node)
    }
    for (const e of entry.edges ?? []) {
      if (!e?.subject || !e.object) continue
      const key = edgeId(e.subject, e.object)
      const edge: KgEdge = edges.get(key) ?? { source: e.subject, target: e.object }
      // one edge per pair; every way they're related is kept on it
      const statement: KgStatement = { ...(e.predicate && { predicate: e.predicate }), ...(e.attributes && { attributes: e.attributes }) }
      if (e.predicate && !isNegated(statement) && !edge.predicates?.includes(e.predicate))
        edge.predicates = [...(edge.predicates ?? []), e.predicate]
      if (Object.keys(statement).length) edge.statements = addStatements(edge.statements, [statement])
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
  return nodes.size ? { nodes: [...nodes.values()], edges: kept, calls } : null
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
