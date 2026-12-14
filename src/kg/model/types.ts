// The knowledge graph the views draw: the API's per-call `kg` graphs merged into one
// (see fromKgList in wire.ts).

export type KgNodeType = 'concept' | 'variable' | 'study'

export type KgNode = {
  id: string // concept id, dbGaP variable accession, or dbGaP study accession (with version)
  label: string
  type: KgNodeType
  concept_type?: string // concepts: Dug's category, verbatim
  seed?: true // a call asked about it (the API's `seeds`): what the user asked about, not what came back
  description?: string // Dug's, verbatim
  grouped?: KgNode[] // after groupSynonyms: the concepts merged into this node, first first
  versions?: string[] // after collapseVersions: the versioned ids merged into this node
}

/** variable → concept, variable → study, and concept → concept (e.g. from
 * explain_concept) with Dug's predicates: two concepts can be related in
 * more than one way (asthma — ameliorates condition, applied to treat — epinephrine). */
export type KgEdge = { source: string; target: string; predicates?: string[] }

/** An edge's id, as the views and highlighting (Connections) use it: "source->target". */
export const edgeId = (source: string, target: string) => `${source}->${target}`

export type KgGraph = { nodes: KgNode[]; edges: KgEdge[] }

/** Edges with their ends renamed (`idOf`: old id → new id; others stay), one per
 * pair, keeping every predicate of the edges merged into it. For merging nodes. */
export function repointEdges(edges: KgEdge[], idOf: Map<string, string>): KgEdge[] {
  const out = new Map<string, KgEdge>()
  for (const e of edges) {
    const source = idOf.get(e.source) ?? e.source
    const target = idOf.get(e.target) ?? e.target
    const key = JSON.stringify([source, target])
    const seen = out.get(key)
    const predicates = [...new Set([...(seen?.predicates ?? []), ...(e.predicates ?? [])])]
    out.set(key, { source, target, ...(predicates.length && { predicates }) })
  }
  return [...out.values()]
}
