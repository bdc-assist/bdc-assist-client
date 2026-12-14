import { isNegated, viaOf, type KgEdge, type KgGraph, type KgStatement } from './types'

// Why Dug links a variable to a concept: its evidence, on each `mentions` statement (see
// bdc-assist's README): the words it matched, in which of the variable's fields, how exactly
// (`lexical_support`), a `confidence_tier` (1 strongest) and a score.

/** One piece of Dug's evidence for a variable → concept link, as sent. */
export type KgEvidence = {
  matched_spans?: string[]
  span_fields?: string[]
  lexical_support?: string
  confidence_tier?: number
  score?: number
}

const isMention = (s: KgStatement) => viaOf(s) === 'mentions' && !isNegated(s)

/** An edge's evidence: its mentions statements' attributes (several when concepts were merged). */
export function evidenceOf(edge: KgEdge): KgEvidence[] {
  return (edge.statements ?? []).filter(isMention).map((s) => s.attributes as KgEvidence)
}

/** An edge's tier: the strongest (lowest) its evidence gives, if any. */
export function tierOf(edge: KgEdge): number | undefined {
  const tiers = evidenceOf(edge).flatMap((e) => (typeof e.confidence_tier === 'number' ? [e.confidence_tier] : []))
  return tiers.length ? Math.min(...tiers) : undefined
}

/** Weaker than tier 1: Dug found no exact wording. */
export const isWeak = (tier: number | undefined) => tier !== undefined && tier > 1

const and = (xs: string[]) => [...new Set(xs)].join(' and ')

/**
 * Evidence in words: 'Matched “asthma” in its description (exact) · tier 1 · score 0.899', or for
 * a weaker tier 'Weak match: “exam” in its description (no exact wording) · tier 2 · score 0.398'.
 */
export function evidenceText(e: KgEvidence): string {
  const spans = (e.matched_spans ?? []).map((s) => s.trim()).filter(Boolean)
  const words = spans.length ? and(spans.map((s) => `“${s}”`)) : undefined
  const fields = e.span_fields?.length ? `in its ${and(e.span_fields)}` : undefined
  const support = supportText(e)
  const match = [words, fields, support && `(${support})`].filter(Boolean).join(' ')
  const lead = isWeak(e.confidence_tier) ? `Weak match${match ? `: ${match}` : ''}` : `Matched${match ? ` ${match}` : ''}`
  return [lead, ...strength(e)].join(' · ')
}

/** How exactly the words matched, in words: "exact", "no exact wording", else Dug's word (e.g. "token"). */
export function supportText(e: KgEvidence): string | undefined {
  return e.lexical_support === 'none' ? 'no exact wording' : e.lexical_support
}

/** ["tier 1", "score 0.899"], those Dug gives. */
export function strength(e: KgEvidence): string[] {
  return [
    ...(e.confidence_tier !== undefined ? [`tier ${e.confidence_tier}`] : []),
    ...(e.score !== undefined ? [`score ${e.score}`] : []),
  ]
}

/** A variable's links to concepts with their evidence (graph order), for its details. */
export function variableEvidence(graph: KgGraph, variable: string): { concept: string; evidence: KgEvidence[] }[] {
  const concepts = new Set(graph.nodes.filter((n) => n.type === 'concept').map((n) => n.id))
  return graph.edges
    .filter((e) => e.source === variable && concepts.has(e.target))
    .map((e) => ({ concept: e.target, evidence: evidenceOf(e) }))
    .filter((x) => x.evidence.length)
}
