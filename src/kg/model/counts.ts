import type { KgCall, KgGraph, KgNode } from './types'

// Dug's own counts, from the attributes the API sends (see bdc-assist's README). A graph
// shows a sample (a few variables per study, the top studies); where Dug says how many
// there are in all, the views size and label by that, and say how many are shown.

type Term = { term?: string; group?: number; concepts?: { id?: string }[] }

const STUDY_COUNTS = new Set(['find_studies', 'find_cohort']) // calls whose studies carry n_variables
const TOTALS: Record<string, KgNode['type']> = { find_studies: 'study', find_cohort: 'study', find_variables: 'variable' }

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const listOf = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const termsOf = (call: KgCall) => listOf<Term>(call.attributes?.terms)
const conceptIds = (terms: Term[]) => terms.flatMap((t) => (t.concepts ?? []).flatMap((c) => (c.id ? [c.id] : [])))
const sameSet = (a: string[], b: string[]) => {
  const [x, y] = [new Set(a), new Set(b)]
  return x.size === y.size && [...x].every((id) => y.has(id))
}

/**
 * Dug's count of a study's variables on a concept, where Dug gives one for exactly that
 * pair; else undefined (count what's drawn). Dug counts a study's variables on all a
 * search's concepts together, so its count is a concept's only when the search was for
 * that concept alone:
 * - find_studies: the study's `n_variables`, when the drawn concept (with the concepts
 *   grouped into it) is every concept the search's terms resolved to;
 * - find_cohort: the study's `per_group` count for a group whose concepts are the drawn
 *   concept's.
 * `field` 'n_tier1': how many of them are tier 1 (find_studies only).
 * Only with one such call in the graph: node attributes from several are merged, so
 * which call a study's count came from is lost. Not for a study merged from several
 * versions: Dug counts each version.
 */
export function dugCounts(
  graph: KgGraph,
  field: 'n_variables' | 'n_tier1' = 'n_variables',
): (concept: string, study: string) => number | undefined {
  const calls = (graph.calls ?? []).filter((c) => STUDY_COUNTS.has(c.tool))
  if (calls.length !== 1) return () => undefined
  const [call] = calls
  const terms = termsOf(call)
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  return (conceptId, studyId) => {
    const [concept, study] = [byId.get(conceptId), byId.get(studyId)]
    if (!concept || !study || (study.versions?.length ?? 0) > 1) return undefined
    const ids = concept.grouped?.map((n) => n.id) ?? [concept.id]
    if (call.tool === 'find_studies') {
      return sameSet(ids, conceptIds(terms)) ? num(study.attributes?.[field]) : undefined
    }
    const groups = [...new Set(terms.map((t) => t.group))]
    const group = groups.find((g) => sameSet(ids, conceptIds(terms.filter((t) => t.group === g))))
    if (group === undefined) return undefined
    const perGroup = listOf<Record<string, unknown>>(study.attributes?.per_group)
    return num(perGroup.find((p) => p.group === group)?.[field])
  }
}

/** A pair's count: Dug's where it gives one (never fewer than are drawn), else what's drawn. */
export function pairCount(dug: number | undefined, shown: number): number {
  return dug === undefined ? shown : Math.max(dug, shown)
}

/** How many of a type Dug found in all, when the graph is one call that says: e.g. find_studies'
 * `total` studies, find_variables' `total` variables. */
export function dugTotal(graph: KgGraph): { type: KgNode['type']; total: number } | undefined {
  const calls = graph.calls ?? []
  if (calls.length !== 1) return undefined
  const [call] = calls
  const [type, total] = [TOTALS[call.tool], num(call.attributes?.total)]
  return type && total !== undefined ? { type, total } : undefined
}

/** Whether the graph shows only some of what Dug found: a call's total is more than the graph has of
 * its type (find_studies' and find_cohort's studies, find_variables' variables, explain_concept's
 * relationships, as related concepts). Several calls each count apart, so one sampled call is enough. */
export function isSample(graph: KgGraph): boolean {
  const has = (type: KgNode['type']) => graph.nodes.filter((n) => n.type === type && !n.seed).length
  return (graph.calls ?? []).some((call) => {
    if (call.tool === 'explain_concept') {
      const relationships = listOf<{ total?: unknown }>(call.attributes?.relationships)
      return relationships.reduce((sum, r) => sum + (num(r.total) ?? 0), 0) > has('concept')
    }
    const [type, total] = [TOTALS[call.tool], num(call.attributes?.total)]
    return !!type && total !== undefined && total > has(type)
  })
}

/** "124 variables (3 shown)", or just "3 variables" when all are shown. */
export function variablesShown(count: number, shown: number): string {
  const all = `${count} ${count === 1 ? 'variable' : 'variables'}`
  return shown < count ? `${all} (${shown} shown)` : all
}
