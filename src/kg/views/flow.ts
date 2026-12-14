import { sankey, sankeyLinkHorizontal, type SankeyLink, type SankeyNode } from 'd3-sankey'

import { bridges } from '../model/bridges'
import { notAbout } from '../model/about'
import { bundles } from '../model/bundle'
import { variablesShown } from '../model/counts'
import { askedText } from '../model/terms'
import { AMOUNTS, bandWidth, haloOf, HALO_PAD, KG_CSS } from './marks'
import { rasterize } from './raster'
import { DRAW_DEFAULTS, DRAW_OPTIONS, drawnGraph } from '../model/drawn'
import { carryFocus, focusConnections, isPair, sameFocus, type KgFocus } from '../model/focus'
import { edgeId, type KgGraph, type KgNode } from '../model/types'
import type { KgView, KgViewOptions } from './view'

export type FlowNode = { id: string; node: KgNode } // a concept or a study
// concept → study; `notAbout`: the study's description doesn't mention the concept (see notAbout)
export type FlowLink = { source: string; target: string; variables: string[]; count: number; notAbout?: true }
export type FlowData = { nodes: FlowNode[]; links: FlowLink[] }

/**
 * The graph as flows from concepts to studies: one link per concept and study,
 * carrying the study's drawn variables on that concept and how many it has (`count`,
 * Bundle's: its width). A variable on two concepts counts in both. Only studies with variables appear; concepts and links
 * keep graph order.
 */
export function flowData(graph: KgGraph): FlowData {
  const not = new Set(notAbout(graph).map((b) => edgeId(b.concept, b.study)))
  const links = bundles(graph).map((b) => ({
    source: b.concept,
    target: b.study,
    variables: b.variables,
    count: b.count,
    ...(not.has(edgeId(b.concept, b.study)) && { notAbout: true as const }),
  }))
  const used = new Set(links.flatMap((l) => [l.source, l.target]))
  const nodes: FlowNode[] = graph.nodes.filter((n) => used.has(n.id)).map((n) => ({ id: n.id, node: n }))
  return { nodes, links }
}

export type FlowOptions = KgViewOptions
export type FlowView = KgView<FlowOptions>

type SNode = SankeyNode<FlowNode, FlowLink & { value: number }>
type SLink = SankeyLink<FlowNode, FlowLink & { value: number }>

const SVG = 'http://www.w3.org/2000/svg'
const NODE_WIDTH = 10
const RING = 3 // the focus's ring: this far outside its bar

// colours: KG_CSS, the --kg-* custom properties as CSS, which SVG takes as-is. Bands are
// bundles of variables, so they're blue (--kg-band), translucent.

/**
 * Draw `graph` into `container` (which needs a size) as a Sankey diagram: concepts
 * on the left, studies on the right, each concept → study band as wide as the
 * study's variables on that concept, on bandWidth's log scale, as node-link's bundles
 * (layout by d3-sankey, drawn as plain SVG).
 * Clicking a concept or study focuses it, a band its concept × study pair; what the
 * focus connects stays, the rest fades (see focusConnections); clicking the
 * background clears it. Same interface as mountGraph, so a host can switch between
 * them. No framework required.
 */
export function mountFlow(container: HTMLElement, graph: KgGraph, options: FlowOptions = {}): FlowView {
  let opts: FlowOptions = { ...DRAW_DEFAULTS, ...options }
  let current = graph
  let drawn: KgGraph = graph
  let data: FlowData = { nodes: [], links: [] }
  let focused: KgFocus | null = null

  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('role', 'img')
  svg.style.display = 'block'
  svg.style.font = 'inherit'
  container.append(svg)
  svg.addEventListener('click', (e) => {
    // a band (data-concept, data-study) or a bar (data-id)
    const hit = (e.target as Element).closest<SVGElement>('[data-id], [data-concept]')
    const { id, concept, study } = hit?.dataset ?? {}
    const f: KgFocus | null = concept && study ? { concept, study } : id ? { node: id } : null
    focus(f)
    opts.onFocus?.(f)
  })

  function prepare() {
    drawn = drawnGraph(current, opts)
    data = flowData(drawn)
    focused = carryFocus(focused, drawn) // kept, moved to what it's merged into, or gone
  }

  function render() {
    const width = container.clientWidth || 600
    const height = container.clientHeight || 300
    svg.setAttribute('width', String(width))
    svg.setAttribute('height', String(height))
    svg.replaceChildren()
    if (!data.links.length) return
    // room for labels: concepts' on the left, studies' (longer) on the right
    const left = Math.min(150, width * 0.22)
    const right = Math.min(260, width * 0.38)
    const padding = Math.max(2, Math.min(10, height / (data.nodes.length * 3)))
    const layout = sankey<FlowNode, FlowLink & { value: number }>()
      .nodeId((n) => n.id)
      .nodeWidth(NODE_WIDTH)
      .nodePadding(padding)
      .extent([
        [left, 8],
        [width - right, height - 8],
      ])
    const { nodes, links } = layout({
      nodes: data.nodes.map((n) => ({ ...n })),
      links: data.links.map((l) => ({ ...l, value: bandWidth(l.count) })),
    })
    // a bar's variables: its bands' counts and drawn variables, added up (bar heights are on
    // the log scale, so they can't be read back as counts)
    const totals = (id: string): [number, number] =>
      data.links
        .filter((l) => l.source === id || l.target === id)
        .reduce<[number, number]>(([c, v], l) => [c + l.count, v + l.variables.length], [0, 0])
    const path = sankeyLinkHorizontal()
    const g = (cls: string) => {
      const el = svg.appendChild(document.createElementNS(SVG, 'g'))
      el.setAttribute('class', cls)
      return el
    }
    const bands = g('kg-flow-links')
    for (const l of links as SLink[]) {
      const [s, t] = [l.source as SNode, l.target as SNode]
      const el = bands.appendChild(document.createElementNS(SVG, 'path'))
      el.setAttribute('d', path(l) ?? '')
      Object.assign(el.dataset, { concept: s.id, study: t.id })
      Object.assign(el.style, { fill: 'none', stroke: KG_CSS.band, strokeOpacity: String(AMOUNTS.flowBand), strokeWidth: String(Math.max(1, l.width ?? 1)), cursor: 'pointer' })
      title(el, `${s.node.label} → ${t.node.label}: ${variablesShown(l.count, l.variables.length)}`)
    }
    // not about the concept: a thin dashed line along the band's centre, a slash at its middle
    // (as node-link's not-about link), faded with its band; clicks go to the band
    const marks = g('kg-flow-not-about')
    for (const l of (links as SLink[]).filter((l) => l.notAbout)) {
      const [s, t] = [l.source as SNode, l.target as SNode]
      const [x0, x1, y0, y1] = [s.x1 ?? 0, t.x0 ?? 0, l.y0 ?? 0, l.y1 ?? 0]
      const line = marks.appendChild(document.createElementNS(SVG, 'path'))
      line.setAttribute('d', path(l) ?? '')
      Object.assign(line.dataset, { concept: s.id, study: t.id })
      Object.assign(line.style, { fill: 'none', stroke: KG_CSS.label, strokeWidth: '1.2', strokeDasharray: '4 3', pointerEvents: 'none' })
      // the curve's slope at its middle: the slash crosses it there on the slant
      const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2]
      const angle = (Math.atan2(1.5 * (y1 - y0), 0.75 * (x1 - x0)) * 180) / Math.PI
      const slash = marks.appendChild(document.createElementNS(SVG, 'text'))
      Object.assign(slash.dataset, { concept: s.id, study: t.id })
      for (const [k, v] of Object.entries({ x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', transform: `rotate(${angle} ${x} ${y})` }))
        slash.setAttribute(k, String(v))
      Object.assign(slash.style, { fill: KG_CSS.selected, fontSize: '16px', fontWeight: '700', pointerEvents: 'none' })
      slash.textContent = '/'
    }
    const boxes = g('kg-flow-nodes')
    const halo = haloOf(container)
    const shared = bridges(drawn)
    for (const n of nodes as SNode[]) {
      const [x0, y0, x1, y1] = [n.x0 ?? 0, n.y0 ?? 0, n.x1 ?? 0, n.y1 ?? 0]
      const [w, h] = [x1 - x0, Math.max(1, y1 - y0)]
      const isConcept = n.node.type === 'concept'
      const item = boxes.appendChild(document.createElementNS(SVG, 'g'))
      item.setAttribute('data-id', n.id)
      item.style.cursor = 'pointer'
      // what a call asked about (any type): a wide halo; connects two or more seeds: a narrow one
      const pad = n.node.seed ? HALO_PAD.flow.seed : shared.has(n.id) ? HALO_PAD.flow.shared : 0
      if (pad) {
        rect(item, { x: x0 - pad, y: y0 - pad, width: w + 2 * pad, height: h + 2 * pad, rx: pad }, {
          fill: halo.color,
          fillOpacity: String(halo.opacity),
        })
      }
      rect(item, { x: x0, y: y0, width: w, height: h, rx: 2 }, { fill: isConcept ? KG_CSS.concept : KG_CSS.study })
      // the focus's ring, shown by highlight(); clicks go to the bar
      const ring = rect(item, { x: x0 - RING, y: y0 - RING, width: w + 2 * RING, height: h + 2 * RING, rx: 4 }, {
        fill: 'none',
        stroke: KG_CSS.selected,
        strokeWidth: '2',
        pointerEvents: 'none',
        display: 'none',
      })
      ring.dataset.ring = ''
      const gap = 6 + pad
      // the words that found a concept, when they aren't its name: a second line, under it
      const asked = n.node.asked && askedText(n.node.asked)
      const y = (y0 + y1) / 2 - (asked ? 6 : 0)
      const text = item.appendChild(document.createElementNS(SVG, 'text'))
      text.setAttribute('x', String(isConcept ? x0 - gap : x1 + gap))
      text.setAttribute('y', String(y))
      text.setAttribute('dominant-baseline', 'middle')
      text.setAttribute('text-anchor', isConcept ? 'end' : 'start')
      Object.assign(text.style, { fill: KG_CSS.label, fontSize: isConcept ? '12px' : '10px', fontWeight: isConcept ? '600' : '400' })
      const chars = ((isConcept ? left : right) - gap - 4) / (isConcept ? 6.5 : 5.5)
      text.textContent = clip(n.node.label, chars)
      // a seed's label is highlighted in the halo colour, as in mountGraph
      if (n.node.seed) {
        text.style.fill = halo.text
        const box = textBox(text, chars * (isConcept ? 6.5 : 5.5))
        const marker = rect(item, { x: box.x - 2, y: box.y - 1, width: box.width + 4, height: box.height + 2, rx: 3 }, {
          fill: halo.color,
          fillOpacity: String(halo.opacity),
        })
        item.insertBefore(marker, text)
      }
      if (asked) {
        const words = item.appendChild(document.createElementNS(SVG, 'text'))
        for (const a of ['x', 'dominant-baseline', 'text-anchor']) words.setAttribute(a, text.getAttribute(a) ?? '')
        words.setAttribute('y', String(y + 14))
        Object.assign(words.style, { fill: KG_CSS.label, fontSize: '11px' })
        words.textContent = clip(asked, ((isConcept ? left : right) - gap - 4) / 6)
      }
      title(item, `${n.node.label}${asked ? ` ${asked}` : ''}: ${variablesShown(...totals(n.id))}`)
    }
    highlight()
  }

  // like mountGraph: what the focus connects stays, the rest fades. A band stays when
  // both its ends do, which for a pair is just its own band.
  function highlight() {
    const linked = focused ? focusConnections(drawn, focused).nodes : null
    const outlined = focused && !isPair(focused) ? focused.node : null
    svg.querySelectorAll<SVGElement>('.kg-flow-nodes [data-id]').forEach((el) => {
      el.style.opacity = linked && !linked.has(el.dataset.id ?? '') ? KG_CSS.faded : ''
      const ring = el.querySelector<SVGElement>('[data-ring]')
      if (ring) ring.style.display = el.dataset.id === outlined ? '' : 'none'
    })
    svg.querySelectorAll<SVGElement>('[data-concept]').forEach((el) => {
      const { concept = '', study = '' } = el.dataset
      el.style.opacity = linked && !(linked.has(concept) && linked.has(study)) ? KG_CSS.faded : ''
    })
  }

  function focus(f: KgFocus | null) {
    focused = f
    highlight()
  }

  prepare()
  render()

  return {
    update(g, o) {
      if (o) opts = { ...opts, ...o }
      current = g
      focused = null // another graph: the focused node may be gone or renamed
      opts.onFocus?.(null)
      prepare()
      render()
    },
    setOptions(o) {
      const redraw = DRAW_OPTIONS.some((k) => o[k] !== undefined && o[k] !== opts[k])
      opts = { ...opts, ...o }
      if (!redraw) return
      const before = focused
      prepare()
      render()
      if (!sameFocus(before, focused)) opts.onFocus?.(focused)
    },
    focus,
    resize: render, // laid out for the container's size: text stays sharp
    // colours are CSS variables, so they follow on their own; but a seed label's text
    // (black or white) is worked out from the background
    refreshStyle: render,
    image({ background = '#ffffff' } = {}) {
      const url = URL.createObjectURL(new Blob([standalone(svg)], { type: 'image/svg+xml' }))
      const size = { width: Number(svg.getAttribute('width')), height: Number(svg.getAttribute('height')) }
      return rasterize(url, background, size).finally(() => URL.revokeObjectURL(url))
    },
    destroy() {
      svg.remove()
    },
  }
}

// what an SVG drawn on its own (as an image) needs from the page: the marks are styled with
// var() and color-mix(), and the text takes the page's font
const PAINT = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'opacity', 'font-family',
  'font-size', 'font-weight', 'paint-order', 'stroke-linejoin', 'display', 'visibility']

/** `svg` as standalone SVG markup: a copy with every element's computed paint written into
 * its style, without tooltips. */
function standalone(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const from = [svg, ...svg.querySelectorAll('*')]
  const to = [copy, ...copy.querySelectorAll('*')]
  from.forEach((el, i) => {
    const css = getComputedStyle(el)
    to[i].setAttribute('style', PAINT.map((p) => `${p}:${css.getPropertyValue(p)}`).join(';'))
  })
  copy.querySelectorAll('title').forEach((t) => t.remove())
  copy.setAttribute('xmlns', SVG)
  return new XMLSerializer().serializeToString(copy)
}

function rect(parent: Element, attrs: Record<string, number>, style: Partial<CSSStyleDeclaration>): SVGRectElement {
  const el = parent.appendChild(document.createElementNS(SVG, 'rect'))
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  Object.assign(el.style, style)
  return el
}

/** A text's box; estimated (from `width`, its room) while it can't be measured, e.g. hidden. */
function textBox(text: SVGTextElement, width: number): { x: number; y: number; width: number; height: number } {
  try {
    const box = text.getBBox()
    if (box.width) return box
  } catch {
    // Firefox throws for an element that isn't rendered
  }
  const [x, y] = [Number(text.getAttribute('x')), Number(text.getAttribute('y'))]
  const size = Number.parseFloat(text.style.fontSize) || 10
  const w = Math.min(width, (text.textContent?.length ?? 0) * size * 0.55)
  return { x: text.getAttribute('text-anchor') === 'end' ? x - w : x, y: y - size * 0.6, width: w, height: size * 1.2 }
}

function title(el: Element, text: string) {
  el.appendChild(document.createElementNS(SVG, 'title')).textContent = text
}

/** Cut a label to about `chars` characters, with "…" (SVG text doesn't do it itself). */
function clip(label: string, chars: number): string {
  const n = Math.max(4, Math.floor(chars))
  return label.length > n ? `${label.slice(0, n - 1)}…` : label
}
