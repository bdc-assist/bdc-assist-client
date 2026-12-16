// The knowledge graph the views draw: the API's per-call `kg` graphs merged into one
// (see fromKgList in wire.ts).

/** `words`: the words of a search that resolved to no concept, standing in for it: made by withoutExtras for
 * text matches linked to no concept (id "words:<the words>"), never sent. */
export type KgNodeType = 'concept' | 'variable' | 'study' | 'words'

/** Fields the source gives beyond the ones below, under its own names (Dug's: bdc-assist README, the kg
 * contract), e.g. a study's n_variables, a variable's relevance_score, a call's total. */
export type KgAttributes = Record<string, unknown>

export type KgNode = {
  id: string // concept id, dbGaP variable accession, or dbGaP study accession (with version)
  label: string
  type: KgNodeType
  concept_type?: string // concepts: Dug's category, verbatim
  seed?: true // a call asked about it (the API's `seeds`): what the user asked about, not what came back
  description?: string // Dug's, verbatim
  grouped?: KgNode[] // after groupSynonyms or termNodes: the concepts merged into this node, first first
  asked?: KgAsked // after termNodes: the words a concept was found by, when they're not its name
  about?: KgAbout[] // after studyAbout: the concepts a study's description mentions (Dug's study evidence)
  versions?: string[] // after collapseVersions: the versioned ids merged into this node
  attributes?: KgAttributes // Dug's other fields (the first call's value of each)
}

/** The words a call was asked (Dug's resolved `term`) that found a concept, shown under its name;
 * `closest`: no concept has them as a name or synonym, so Dug took the closest match. */
export type KgAsked = { words: string; closest?: true }

/** A concept a study's description mentions, as Dug's evidence says (see studyAbout): the concept's id
 * and name, and the evidence (matched_spans, span_fields, lexical_support, confidence_tier, score). */
export type KgAbout = { concept: string; label: string; evidence: KgAttributes }

/** One thing a call said about a pair, as sent: a predicate (concept → concept), how a match was found
 * (`attributes.via`: mentions, study_mentions, title_match, text_match) and its evidence;
 * `attributes.negated`: Dug says it does NOT hold. */
export type KgStatement = { predicate?: string; attributes?: KgAttributes }

/** variable → concept, variable → study, study → concept, and concept → concept (e.g. from
 * explain_concept), one per pair: `statements` is everything said about the pair, `predicates` the
 * predicates of those that hold (not negated): two concepts can be related in more than one way
 * (asthma — ameliorates condition, applied to treat — epinephrine). */
export type KgEdge = { source: string; target: string; predicates?: string[]; statements?: KgStatement[] }

/** An edge's id, as the views and highlighting (Connections) use it: "source->target". */
export const edgeId = (source: string, target: string) => `${source}->${target}`

/** A tool call that made the graph: its tool, its label, its arguments (e.g. the `query` asked), its
 * graph attributes (Dug's total, terms, warnings, …). */
export type KgCall = { tool: string; label: string; args?: KgAttributes; attributes?: KgAttributes }

/** A study found only by its title (no variables on what was asked): the concepts the words
 * resolved to (none when they resolved to none). */
export type KgTitleMatch = { study: KgNode; concepts: string[] }

/** A variable Dug found by the words of a term in its text (find_variables' text_matches), not by
 * a concept: its link to the term's concept (`concept`; none when the call's query resolved to none, e.g. with
 * concepts= too), its study, Dug's `score` and the `words` matched. */
export type KgTextMatch = { variable: KgNode; concept?: string; study?: KgNode; score?: number; words?: string }

/** `calls`: the calls it was made from (fromKgList), carried through every model function.
 * `titleOnly`: after withoutExtras, the studies found by their title only, drawn or not.
 * `textMatches`: after withoutExtras, the variables found by their text (text matches), drawn or not. */
export type KgGraph = {
  nodes: KgNode[]
  edges: KgEdge[]
  calls?: KgCall[]
  titleOnly?: KgTitleMatch[]
  textMatches?: KgTextMatch[]
}

/** Dug says the statement does NOT hold. */
export const isNegated = (s: KgStatement) => s.attributes?.negated === true

/** How Dug found the statement (an evidence path's `via`), if it says. */
export const viaOf = (s: KgStatement): string | undefined =>
  typeof s.attributes?.via === 'string' ? s.attributes.via : undefined

/** `statements` with `more` added, each once (same predicate and attributes). */
export function addStatements(statements: KgStatement[] | undefined, more: KgStatement[]): KgStatement[] {
  const out = [...(statements ?? [])]
  const seen = new Set(out.map((s) => JSON.stringify(s)))
  for (const s of more) {
    const key = JSON.stringify(s)
    if (!seen.has(key)) out.push(s)
    seen.add(key)
  }
  return out
}

/** Edges with their ends renamed (`idOf`: old id → new id; others stay), one per
 * pair, keeping every predicate and statement of the edges merged into it. For merging nodes. */
export function repointEdges(edges: KgEdge[], idOf: Map<string, string>): KgEdge[] {
  const out = new Map<string, KgEdge>()
  for (const e of edges) {
    const source = idOf.get(e.source) ?? e.source
    const target = idOf.get(e.target) ?? e.target
    const key = JSON.stringify([source, target])
    const seen = out.get(key)
    const predicates = [...new Set([...(seen?.predicates ?? []), ...(e.predicates ?? [])])]
    const statements = addStatements(seen?.statements, e.statements ?? [])
    out.set(key, { source, target, ...(predicates.length && { predicates }), ...(statements.length && { statements }) })
  }
  return [...out.values()]
}
