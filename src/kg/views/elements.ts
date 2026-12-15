import type { ElementDefinition } from 'cytoscape'

import { notAbout } from '../model/about'
import { bundles } from '../model/bundle'
import { isTextMatch, lookup, relations } from '../model/query'
import { predicateWords, relationLinks, sentence } from '../model/relations'
import { textLinks, wordsVariables } from '../model/texts'
import { isWeak, tierOf } from '../model/evidence'
import { askedText } from '../model/terms'
import { edgeId, viaOf, type KgGraph, type KgNode } from '../model/types'
import { bandWidth } from './marks'

/**
 * Cytoscape elements for a graph. Each node's data carries `order`, the key the
 * radial layout sorts by within a ring: studies by id, variables by their study's
 * id, so a study's variables sit together, next to it. Seeds carry `seed`; a concept with `asked`
 * (termNodes) carries `asked`, the words as its label's second line; a words node (wordsNodes) its words in
 * quotes and, on a second line, how many variables it found (data `count`). Concept → concept
 * edges are drawn per pair (see relationElements). A variable →
 * concept edge whose evidence is weaker than tier 1 gets `tier2` (or `tier3`, for 3 and weaker).
 * A study's link to a concept by its title only gets `title-match`, and a variable's by a text match only
 * `text-match` (data `words`). A study not about a concept it has variables on gets one more edge (see
 * notAboutElements).
 *
 * `bundled`: no variables; instead one edge per concept and study (class `bundle`,
 * id "bundle:concept->study", data `concept`, `study`, its drawn `variables`, `count`
 * (how many it has: Bundle's) and `width` (bandWidth(count), px: one scale for every graph,
 * so a filter hiding some leaves the rest as they were). Text matches aren't in bundles: one edge per
 * concept and study instead (class `text-match`, id "text:concept->study", data `variables`, `words`), plus
 * `beside` when the pair has a bundle too (drawn curved off it).
 */
export function toElements(graph: KgGraph, bundled = false): ElementDefinition[] {
  if (bundled) return [...bundledElements(graph), ...notAboutElements(graph)]
  return [...plainElements(graph), ...notAboutElements(graph)]
}

/** The kinds of line toElements draws besides plain links and bundles: each is a class it gives. */
export const KG_LINES = ['relation', 'negated', 'not-about', 'title-match', 'text-match', 'tier2', 'tier3'] as const
export type KgLine = (typeof KG_LINES)[number]

/** Which of KG_LINES the graph view draws for `graph` (drawnGraph's), as toElements: for a legend
 * that lists only what's there. */
export function drawnLines(graph: KgGraph, bundled = false): Set<KgLine> {
  const classes = new Set(toElements(graph, bundled).flatMap((e) => String(e.classes ?? '').split(' ')))
  return new Set(KG_LINES.filter((l) => classes.has(l)))
}

/**
 * A study with variables on a concept its description doesn't mention (notAbout): its own
 * edge from the concept, beside any bundle (class `not-about`, id "not-about:concept->study"),
 * drawn whether variables are or not.
 */
function notAboutElements(graph: KgGraph): ElementDefinition[] {
  return notAbout(graph).map((b) => ({
    group: 'edges' as const,
    data: { id: `not-about:${edgeId(b.concept, b.study)}`, source: b.concept, target: b.study },
    classes: 'not-about',
  }))
}

// a node's label: a concept's asked words on a second line, a words node's count of variables (in `full`: the
// graph before bundling took them out)
function nodeLabel(n: KgNode, full: KgGraph): string {
  if (n.type === 'words') return `“${n.label}”\n${variableCount(wordsVariables(full, n.id).length)}`
  return n.asked ? `${n.label}\n${askedText(n.asked)}` : n.label
}
const variableCount = (n: number) => `${n} ${n === 1 ? 'variable' : 'variables'}`

function plainElements(graph: KgGraph, full = graph): ElementDefinition[] {
  const { studyOf, type } = lookup(graph)
  const related = new Set(relations(graph))
  const order = (id: string, type: string) => (type === 'variable' ? `${studyOf.get(id) ?? ''} ${id}` : id)
  return [
    ...graph.nodes.map((n) => ({
      group: 'nodes' as const,
      data: {
        id: n.id,
        label: nodeLabel(n, full),
        type: n.type,
        ...(n.type === 'words' && { count: wordsVariables(full, n.id).length }),
        order: order(n.id, n.type),
        ...(n.seed && { seed: true }),
        ...(n.asked && { asked: true }),
      },
    })),
    ...graph.edges.filter((e) => !related.has(e)).map((e) => {
      // variable → concept: a weaker match than tier 1 (Dug's evidence) gets `tier2` or `tier3`
      const tier = type.get(e.source) === 'variable' && type.get(e.target) === 'concept' ? tierOf(e) : undefined
      const weak = isWeak(tier) ? `tier${Math.min(3, tier!)}` : undefined
      // study → concept by its title only (drawn with titleMatches: see withoutExtras)
      const title = type.get(e.source) === 'study' && !!e.statements?.every((s) => viaOf(s) === 'title_match')
      // variable → concept by its text only (drawn with textMatches: see withoutExtras)
      const text = isTextMatch(e)
      const words = text ? e.statements?.find((s) => viaOf(s) === 'text_match')?.attributes?.fts_terms : undefined
      const classes = [weak, title && 'title-match', text && 'text-match'].filter(Boolean).join(' ')
      return {
        group: 'edges' as const,
        data: {
          id: edgeId(e.source, e.target),
          source: e.source,
          target: e.target,
          ...(typeof words === 'string' && { words }),
        },
        ...(classes && { classes }),
      }
    }),
    ...relationElements(graph),
  ]
}

/** How far a pair's positive and negated links curve apart (px), when it has both. */
export const RELATION_APART = 12

/**
 * Relationships between concepts (relationLinks): per pair, one edge for the statements that hold
 * (class `relation`, id "rel:source->target") and one for those Dug says don't (`relation negated`,
 * "not:source->target"), each with `fwd` / `back` for an arrowhead at the target / source (a statement's
 * object), and data `edges` (the graph's edges it stands for), `label` (its predicates, one per line;
 * "not …" when negated), `title` (its statements as sentences) and `dist`. A pair with both curves
 * them apart (class `apart`: `dist` RELATION_APART, positive below, negated above), else straight.
 */
function relationElements(graph: KgGraph): ElementDefinition[] {
  return relationLinks(graph).flatMap((l) => {
    const both = l.statements.some((s) => s.negated) && l.statements.some((s) => !s.negated)
    return ([false, true] as const).flatMap((negated) => {
      const said = l.statements.filter((s) => s.negated === negated)
      if (!said.length) return []
      const words = [...new Set(said.map((s) => `${negated ? 'not ' : ''}${predicateWords(s.predicate)}`))]
      const classes = [
        'relation',
        negated && 'negated',
        both && 'apart',
        said.some((s) => s.subject === l.source) && 'fwd',
        said.some((s) => s.subject === l.target) && 'back',
      ]
      return [
        {
          group: 'edges' as const,
          data: {
            id: `${negated ? 'not' : 'rel'}:${edgeId(l.source, l.target)}`,
            source: l.source,
            target: l.target,
            edges: l.edges,
            label: words.join('\n'),
            title: [...new Set(said.map((s) => sentence(graph, s)))].join(' · '),
            dist: both ? (negated ? -RELATION_APART : RELATION_APART) : 0,
          },
          classes: classes.filter(Boolean).join(' '),
        },
      ]
    })
  })
}

function bundledElements(graph: KgGraph): ElementDefinition[] {
  const all = bundles(graph)
  const paired = new Set(all.map((b) => edgeId(b.concept, b.study)))
  const variables = new Set(graph.nodes.filter((n) => n.type === 'variable').map((n) => n.id))
  const rest: KgGraph = {
    nodes: graph.nodes.filter((n) => !variables.has(n.id)),
    edges: graph.edges.filter((e) => !variables.has(e.source) && !variables.has(e.target)),
  }
  return [
    ...plainElements(rest, graph),
    ...all.map((b) => ({
      group: 'edges' as const,
      data: {
        id: `bundle:${edgeId(b.concept, b.study)}`,
        source: b.concept,
        target: b.study,
        concept: b.concept,
        study: b.study,
        variables: b.variables,
        count: b.count,
        width: bandWidth(b.count),
      },
      classes: 'bundle',
    })),
    // text matches: from the term's concept (or words node) to the study, not in its bundle; `beside` one (curved off it)
    ...textLinks(graph).map((t) => ({
      group: 'edges' as const,
      data: {
        id: `text:${edgeId(t.concept, t.study)}`,
        source: t.concept,
        target: t.study,
        variables: t.variables,
        ...(t.words && { words: t.words }),
      },
      classes: paired.has(edgeId(t.concept, t.study)) ? 'text-match beside' : 'text-match',
    })),
  ]
}
