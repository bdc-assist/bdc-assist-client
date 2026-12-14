import type { ElementDefinition } from 'cytoscape'

import { notAbout } from '../model/about'
import { bundles } from '../model/bundle'
import { isTextMatch, lookup, relations } from '../model/query'
import { textLinks } from '../model/texts'
import { isWeak, tierOf } from '../model/evidence'
import { askedText } from '../model/terms'
import { edgeId, viaOf, type KgGraph } from '../model/types'
import { bandWidth } from './marks'

/**
 * Cytoscape elements for a graph. Each node's data carries `order`, the key the
 * radial layout sorts by within a ring: studies by id, variables by their study's
 * id, so a study's variables sit together, next to it. Seeds carry `seed`; a concept with `asked`
 * (termNodes) carries `asked`, the words as its label's second line. Concept → concept
 * edges get the class `relation`, and every edge its predicates joined as `predicate`. A variable →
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

function plainElements(graph: KgGraph): ElementDefinition[] {
  const { studyOf, type } = lookup(graph)
  const related = new Set(relations(graph))
  const order = (id: string, type: string) => (type === 'variable' ? `${studyOf.get(id) ?? ''} ${id}` : id)
  return [
    ...graph.nodes.map((n) => ({
      group: 'nodes' as const,
      data: {
        id: n.id,
        // the words that found a concept, when they aren't its name: a second line
        label: n.asked ? `${n.label}\n${askedText(n.asked)}` : n.label,
        type: n.type,
        order: order(n.id, n.type),
        ...(n.seed && { seed: true }),
        ...(n.asked && { asked: true }),
      },
    })),
    ...graph.edges.map((e) => {
      // concept → concept: a relationship between concepts (class `relation`), named by Dug
      const relation = related.has(e)
      // variable → concept: a weaker match than tier 1 (Dug's evidence) gets `tier2` or `tier3`
      const tier = type.get(e.source) === 'variable' && type.get(e.target) === 'concept' ? tierOf(e) : undefined
      const weak = isWeak(tier) ? `tier${Math.min(3, tier!)}` : undefined
      // study → concept by its title only (drawn with titleMatches: see withoutExtras)
      const title = type.get(e.source) === 'study' && !!e.statements?.every((s) => viaOf(s) === 'title_match')
      // variable → concept by its text only (drawn with textMatches: see withoutExtras)
      const text = isTextMatch(e)
      const words = text ? e.statements?.find((s) => viaOf(s) === 'text_match')?.attributes?.fts_terms : undefined
      const classes = [relation && 'relation', weak, title && 'title-match', text && 'text-match'].filter(Boolean).join(' ')
      return {
        group: 'edges' as const,
        data: {
          id: edgeId(e.source, e.target),
          source: e.source,
          target: e.target,
          predicate: e.predicates?.join(' / '),
          ...(typeof words === 'string' && { words }),
        },
        ...(classes && { classes }),
      }
    }),
  ]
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
    ...plainElements(rest),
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
    // text matches: from the term's concept to the study, not in its bundle; `beside` one (curved off it)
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
