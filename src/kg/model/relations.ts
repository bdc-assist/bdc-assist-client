import { lookup, relations } from './query'
import { drawnNode } from './titles'
import { edgeId, isNegated, type KgAttributes, type KgGraph, type KgStatement } from './types'

// Relationships between concepts (explain_concept): Dug's statements, each a subject, a predicate
// and an object ("Albuterol treats asthma"), some negated ("does not"). Drawn per pair of concepts: one
// link for what holds, one for what Dug says doesn't, arrowheads at each statement's object (DESIGN.md §3).

/** One of Dug's statements between two concepts, which way it reads, and whether Dug says it doesn't hold. */
export type KgRelationStatement = {
  subject: string
  object: string
  predicate?: string
  negated: boolean
  attributes?: KgAttributes
}

/** Two concepts and every statement between them, either way: `source` and `target` are its first
 * edge's (the way the link is drawn); `edges` their ids (edgeId), for highlighting. */
export type RelationLink = { source: string; target: string; statements: KgRelationStatement[]; edges: string[] }

/** The graph's concept → concept edges as links: one per pair of concepts, whichever way, in edge order. */
export function relationLinks(graph: KgGraph): RelationLink[] {
  const out = new Map<string, RelationLink>()
  for (const e of relations(graph)) {
    const key = [e.source, e.target].sort().join(' ')
    const link = out.get(key) ?? { source: e.source, target: e.target, statements: [], edges: [] }
    link.edges.push(edgeId(e.source, e.target))
    const said: KgStatement[] = e.statements?.length ? e.statements : (e.predicates ?? []).map((predicate) => ({ predicate }))
    for (const s of said)
      link.statements.push({
        subject: e.source,
        object: e.target,
        ...(s.predicate && { predicate: s.predicate }),
        negated: isNegated(s),
        ...(s.attributes && { attributes: s.attributes }),
      })
    // an edge Dug named no predicate for: still a relationship
    if (!said.length) link.statements.push({ subject: e.source, object: e.target, negated: false })
    out.set(key, link)
  }
  return [...out.values()]
}

/** The link between two concepts (either way round), if any. */
export function relationLink(graph: KgGraph, a: string, b: string): RelationLink | undefined {
  return relationLinks(graph).find((l) => (l.source === a && l.target === b) || (l.source === b && l.target === a))
}

/** A predicate in words: "treats_or_applied_or_studied_to_treat" → "treats or applied or studied to treat". */
export const predicateWords = (p?: string) => (p ? p.replace(/_/g, ' ') : 'related to')

/** "Albuterol treats asthma", "Albuterol not causes asthma". */
export function sentence(graph: KgGraph, s: KgRelationStatement): string {
  const { byId } = lookup(graph)
  const name = (id: string) => byId.get(id)?.label ?? id
  return `${name(s.subject)} ${s.negated ? 'not ' : ''}${predicateWords(s.predicate)} ${name(s.object)}`
}

/** Where a statement comes from: Dug's primary source, its knowledge level, how many publications
 * (the first few listed in `publications`). */
export function statementSource(s: KgRelationStatement): { source?: string; level?: string; publications: string[]; count: number } {
  const a = s.attributes ?? {}
  const text = (v: unknown) => (typeof v === 'string' && v !== 'not_provided' ? v : undefined)
  const source = text(a.primary_knowledge_source)?.replace(/^infores:/, '')
  const level = text(a.knowledge_level)?.replace(/_/g, ' ')
  const publications = Array.isArray(a.publications) ? a.publications.filter((p): p is string => typeof p === 'string') : []
  const count = typeof a.n_publications === 'number' ? a.n_publications : publications.length
  return { ...(source && { source }), ...(level && { level }), publications, count }
}

/** A kind of relationship to an asked concept, as Dug groups them: its predicate, which way (incoming:
 * the neighbour is the subject, "X treats asthma"), Dug's `total` of them (positive ones only), the
 * statements drawn and their neighbours (drawn ids, in edge order). */
export type RelationGroup = {
  concept: string
  predicate: string
  direction: 'incoming' | 'outgoing'
  negated: boolean
  total?: number
  statements: KgRelationStatement[]
  neighbours: string[]
}

const DIRECTIONS = ['incoming', 'outgoing'] as const

/**
 * Each call's relationships (explain_concept's `relationships`: predicate, direction, total), with
 * the statements drawn for each ("3 of 67"); then the negated ones, grouped the same way (Dug gives no
 * totals for them). In Dug's order; none for a graph without such calls.
 */
export function relationGroups(graph: KgGraph): RelationGroup[] {
  const links = relationLinks(graph)
  const all = links.flatMap((l) => l.statements)
  const out: RelationGroup[] = []
  for (const call of graph.calls ?? []) {
    const asked = call.args?.concept_id
    const kinds = call.attributes?.relationships
    if (typeof asked !== 'string' || !Array.isArray(kinds)) continue
    const concept = drawnNode(graph, asked)?.id ?? asked
    const of = (predicate: string, direction: string, negated: boolean) => {
      const statements = all.filter(
        (s) =>
          s.negated === negated &&
          (s.predicate ?? '') === predicate &&
          (direction === 'incoming' ? s.object === concept : s.subject === concept),
      )
      const neighbours = [...new Set(statements.map((s) => (s.object === concept ? s.subject : s.object)))]
      return { statements, neighbours }
    }
    for (const k of kinds as { predicate?: unknown; direction?: unknown; total?: unknown }[]) {
      if (typeof k?.predicate !== 'string' || !DIRECTIONS.includes(k.direction as never)) continue
      const direction = k.direction as RelationGroup['direction']
      out.push({
        concept,
        predicate: k.predicate,
        direction,
        negated: false,
        ...(typeof k.total === 'number' && { total: k.total }),
        ...of(k.predicate, direction, false),
      })
    }
    // what Dug says doesn't hold, by kind, in the order they come
    const kindsOf = new Map<string, { predicate: string; direction: RelationGroup['direction'] }>()
    for (const s of all.filter((s) => s.negated && (s.subject === concept || s.object === concept))) {
      const direction = s.object === concept ? 'incoming' : 'outgoing'
      kindsOf.set(`${s.predicate ?? ''} ${direction}`, { predicate: s.predicate ?? '', direction })
    }
    for (const { predicate, direction } of kindsOf.values())
      out.push({ concept, predicate, direction, negated: true, ...of(predicate, direction, true) })
  }
  return out
}
