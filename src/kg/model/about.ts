import { bundles, type Bundle } from './bundle'
import { strength, supportText, type KgEvidence } from './evidence'
import { isNegated, viaOf, type KgAbout, type KgGraph, type KgNode } from './types'

// What a study is about: Dug's study evidence (find_studies' study_evidence, sent as study →
// concept edges via study_mentions) names the concepts its description mentions. A study can
// have variables on a concept its description doesn't mention (e.g. Framingham's asthma
// variables; its description mentions COPD): "not about" it, the case marked in the views.

/**
 * Each study whose call says what it's about (Dug's `about_concept`, find_studies) gets `about`:
 * the concepts its study_mentions edges name, with their evidence ([] for none). Other studies
 * (e.g. find_cohort's) get nothing: unknown, not "about nothing". The edges stay (withoutExtras
 * leaves them out of what's drawn). Pure; the graph itself when no study says.
 */
export function studyAbout(graph: KgGraph): KgGraph {
  const said = graph.nodes.filter((n) => n.type === 'study' && typeof n.attributes?.about_concept === 'boolean')
  if (!said.length) return graph
  const label = new Map(graph.nodes.map((n) => [n.id, n.label]))
  const about = new Map<string, KgAbout[]>(said.map((n) => [n.id, []]))
  for (const e of graph.edges) {
    const list = about.get(e.source)
    if (!list) continue
    for (const s of e.statements ?? []) {
      if (viaOf(s) !== 'study_mentions' || isNegated(s)) continue
      list.push({ concept: e.target, label: label.get(e.target) ?? e.target, evidence: s.attributes ?? {} })
    }
  }
  return { ...graph, nodes: graph.nodes.map((n) => (about.has(n.id) ? { ...n, about: about.get(n.id) } : n)) }
}

/** Whether a study's description mentions a concept (or one merged into it): undefined when
 * Dug doesn't say what the study is about. */
export function isAbout(study: KgNode, concept: KgNode): boolean | undefined {
  if (!study.about) return undefined
  const ids = new Set([concept.id, ...(concept.grouped?.map((n) => n.id) ?? [])])
  return study.about.some((a) => ids.has(a.concept))
}

/** The concept × study pairs whose study has variables on the concept but a description
 * that doesn't mention it (as Dug says: isAbout false). */
export function notAbout(graph: KgGraph): Bundle[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  return bundles(graph).filter((b) => {
    const [concept, study] = [byId.get(b.concept), byId.get(b.study)]
    return concept && study && isAbout(study, concept) === false
  })
}

/** 'Its description mentions “chronic obstructive lung diseases” (token) · tier 2 · score 0.498'. */
export function aboutText(about: KgAbout): string {
  const e = about.evidence as KgEvidence
  const fields = [...new Set(e.span_fields?.length ? e.span_fields : ['description'])]
  // the words once each, whatever their case ("Asthma", "asthma"): as first written
  const spans: string[] = []
  for (const s of (e.matched_spans ?? []).map((s) => s.trim()))
    if (s && !spans.some((x) => x.toLowerCase() === s.toLowerCase())) spans.push(s)
  const words = spans.length ? spans.map((s) => `“${s}”`).join(' and ') : about.label
  const support = supportText(e)
  const verb = fields.length > 1 ? 'mention' : 'mentions'
  return [`Its ${fields.join(' and ')} ${verb} ${words}${support ? ` (${support})` : ''}`, ...strength(e)].join(' · ')
}
