import type { EdgeSingular, StylesheetJson } from 'cytoscape'

import { AMOUNTS, BAND_WIDTH, HALO_PAD, resolvedColors } from './marks'

// node sizes (px across)
const SIZE = { concept: 24, study: 16, variable: 12, words: 22 } as const
// how far a link beside a bundle curves off it (px): not-about one way, a text match the other
const BESIDE = 22

/** mountGraph's Cytoscape style, with the --kg-* colours read from `el` (see marks.ts).
 * Exported for pages that draw toElements' elements their own way (e.g.
 * design/force-layouts.html). */
export function styleFor(el: HTMLElement): StylesheetJson {
  const css = getComputedStyle(el)
  const c = resolvedColors(el)
  const halo = c.halo
  return [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        'font-family': css.fontFamily,
        'font-size': 10,
        color: c.label,
        'text-valign': 'bottom',
        'text-margin-y': 3,
        'text-wrap': 'ellipsis',
        'text-max-width': '110px',
        width: SIZE.variable,
        height: SIZE.variable,
      },
    },
    {
      selector: 'node[type = "concept"]',
      style: {
        'background-color': c.concept,
        width: SIZE.concept,
        height: SIZE.concept,
        'font-size': 12,
        'font-weight': 'bold',
        'text-max-width': '200px',
      },
    },
    {
      selector: 'node[type = "variable"]',
      style: { 'background-color': c.variable },
    },
    {
      selector: 'node[type = "study"]',
      style: { 'background-color': c.study, shape: 'round-rectangle', width: SIZE.study, height: SIZE.study },
    },
    {
      // the words of a search that resolved to no concept, standing in for it (wordsNodes): a concept's
      // circle left hollow, its outline dashed like the text-match links off it; the words and a count, two lines
      selector: 'node[type = "words"]',
      style: {
        'background-opacity': 0,
        'border-width': 1.5,
        'border-style': 'dashed',
        'border-color': c.concept,
        width: SIZE.words,
        height: SIZE.words,
        'font-size': 11,
        'text-wrap': 'wrap',
        'text-max-width': '160px',
      },
    },
    {
      // a concept with the words that found it under its name (toElements' `asked`): two lines
      selector: 'node[?asked]',
      style: { 'text-wrap': 'wrap' },
    },
    {
      // round ends reach under the node: a wide bundle's flat end stops at the node's edge,
      // leaving its corners off the curve
      selector: 'edge',
      style: { width: 1, 'line-color': c.edge, 'curve-style': 'straight', 'line-cap': 'round' },
    },
    {
      // a concept's variables in one study: --kg-band (a summary of variables, as
      // Flow's bands), as wide as it has variables (toElements' `width`: bandWidth)
      selector: 'edge.bundle',
      style: {
        'line-color': c.band,
        width: (e: EdgeSingular) => (e.data('width') as number | undefined) ?? BAND_WIDTH.min,
      },
    },
    {
      // a variable's link to a concept that Dug matched less surely (its evidence's tier, see
      // toElements): tier 2 dashed, tier 3 dotted. Bundles show none (it's in the details)
      selector: 'edge.tier2',
      style: { 'line-style': 'dashed' },
    },
    {
      selector: 'edge.tier3',
      style: { 'line-style': 'dotted', width: 1.5 },
    },
    {
      // a study with variables on a concept its description doesn't mention (toElements'
      // not-about): a thin dashed curve beside the bundle, a slash through its middle
      selector: 'edge.not-about',
      style: {
        'curve-style': 'unbundled-bezier',
        'control-point-distances': [BESIDE],
        'control-point-weights': [0.5],
        'line-color': c.label, // grey, as labels: follows the theme
        'line-style': 'dashed',
        width: 1.2,
        events: 'no',
        label: '/',
        'font-size': 16,
        'font-weight': 'bold',
        color: c.selected,
        'text-rotation': 'autorotate',
      },
    },
    {
      // a study found by its title only (drawn with titleMatches): a thin dashed link in the
      // study colour, straight (the not-about link is the curved one)
      selector: 'edge.title-match',
      style: { 'line-color': c.study, 'line-style': 'dashed', width: 1.2 },
    },
    {
      // a variable found by its text, not a concept (toElements' text-match; bundled: to its study): a thin
      // dashed link in the concept colour, off the term's concept
      selector: 'edge.text-match',
      style: { 'line-color': c.concept, 'line-style': 'dashed', width: 1.2 },
    },
    {
      // …beside a bundle on the same pair (bundled): curved off it, the other way from a not-about
      // link, so bundle, not-about and text match stay apart
      selector: 'edge.text-match.beside',
      style: {
        'curve-style': 'unbundled-bezier',
        'control-point-distances': [-BESIDE],
        'control-point-weights': [0.5],
      },
    },
    {
      // concept → concept: a light tint of the concept colour (not opacity: that means faded)
      selector: 'edge.relation',
      style: { 'line-color': c.relation, width: 1.5 },
    },
    {
      // arrowheads at each statement's object (toElements' fwd: the target, back: the source), in the
      // concept colour (the line's light tint is faint at that size)
      selector: 'edge.relation.fwd',
      style: { 'target-arrow-shape': 'triangle', 'target-arrow-color': c.concept, 'arrow-scale': 0.8 },
    },
    {
      selector: 'edge.relation.back',
      style: { 'source-arrow-shape': 'triangle', 'source-arrow-color': c.concept, 'arrow-scale': 0.8 },
    },
    {
      // a pair with links both positive and negated: curved apart (data dist, positive below)
      selector: 'edge.relation.apart',
      style: {
        'curve-style': 'unbundled-bezier',
        'control-point-distances': 'data(dist)',
        'control-point-weights': [0.5],
      },
    },
    {
      // what Dug says doesn't hold: dashed, the slash through its middle (as a not-about link)
      selector: 'edge.relation.negated',
      style: {
        'line-style': 'dashed',
        label: '/',
        'font-size': 16,
        'font-weight': 'bold',
        color: c.selected,
        'text-rotation': 'autorotate',
      },
    },
    {
      // the focus's links (graph.ts): their predicates, one per line ("not …" replacing the slash),
      // moved off a curved link to its far side (data mx, my: graph.ts's placeLabels)
      selector: 'edge.relation.labelled',
      style: {
        label: 'data(label)',
        'font-family': css.fontFamily,
        'font-size': 9,
        'font-weight': 'normal',
        color: c.label,
        'text-wrap': 'wrap',
        'text-max-width': '400px',
        'line-height': 1.15,
        'text-rotation': 'autorotate',
        'text-margin-x': (e: EdgeSingular) => (e.data('mx') as number | undefined) ?? 0,
        'text-margin-y': (e: EdgeSingular) => (e.data('my') as number | undefined) ?? 0,
        'text-background-color': c.background,
        'text-background-opacity': 0.85,
        'text-background-padding': '1px',
      },
    },
    {
      // connects two or more seeds (shared): a narrow halo
      selector: 'node.bridge',
      style: {
        'underlay-color': halo.color,
        'underlay-padding': HALO_PAD.graph.shared,
        'underlay-opacity': halo.opacity,
        'underlay-shape': 'ellipse',
      },
    },
    {
      // what a call asked about (the API's seeds), of any type: a wide halo, and the
      // label highlighted in the same colour. After .bridge, so a shared seed gets the wide one
      selector: 'node[?seed]',
      style: {
        'underlay-color': halo.color,
        'underlay-padding': HALO_PAD.graph.seed,
        'underlay-opacity': halo.opacity,
        'underlay-shape': 'ellipse',
        'text-background-color': halo.color,
        'text-background-opacity': halo.opacity,
        'text-background-padding': '2px',
        'text-background-shape': 'roundrectangle', // the types only know the old spelling
        color: halo.text, // black or white, for the highlight as it looks over the background
        'text-margin-y': 5,
      },
    },
    { selector: 'node.bridge[type = "study"], node[?seed][type = "study"]', style: { 'underlay-shape': 'round-rectangle' } },
    { selector: '.faded', style: { opacity: AMOUNTS.faded } },
    {
      // the focus: a ring outside the node
      selector: 'node:selected',
      style: { 'outline-width': 2, 'outline-color': c.selected, 'outline-offset': 3, 'outline-opacity': 1 },
    },
  ]
}
