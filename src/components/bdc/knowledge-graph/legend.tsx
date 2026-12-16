import type { ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { KG_CSS, type KgLine, type KgNode } from '@/kg'

import { TYPE_LABELS, type ViewMode } from './shared'

// Swatches drawn like the nodes: same colours (KG_CSS), same shapes; the
// tooltip says what each is
const LEGEND: { type: KgNode['type']; shape: string; background: string; border?: string; tip: string }[] = [
  {
    type: 'concept',
    shape: 'size-3 rounded-full',
    background: KG_CSS.concept,
    tip: 'A Dug concept from an ontology',
  },
  {
    type: 'variable',
    shape: 'size-2 rounded-full',
    background: KG_CSS.variable,
    tip: 'One study variable',
  },
  {
    type: 'study',
    shape: 'size-2.5 rounded-[2px]',
    background: KG_CSS.study,
    tip: 'A dbGaP study; its variables link it to concepts',
  },
  {
    type: 'words',
    shape: 'size-3 rounded-full border border-dashed',
    background: 'transparent',
    border: KG_CSS.concept,
    tip: 'Words the search found no concept for; dashed lines lead to the variables that have them in their text',
  },
]

// Flow and node-link bundles draw variables as bands, not nodes: mid-blue, solid
// as node-link draws them; Flow's are translucent (FLOW_BAND)
const BAND: { shape: string; background: string; border?: string; tip: string } = {
  shape: 'h-1.5 w-5 rounded-sm',
  background: KG_CSS.band,
  tip: 'The variables linking a concept and a study; its width shows how many',
}
const FLOW_BAND = { ...BAND, background: KG_CSS.flowBand }

// the lines that aren't plain links or bundles, drawn as the views draw them (style.ts): colour,
// dashes, a slash, an arrowhead. In the order the legend lists them.
type LineMark = { stroke: string; dash?: string; width?: number; slash?: boolean; arrow?: boolean }
const LINES: { line: KgLine; label: string; mark: LineMark; tip: string }[] = [
  {
    line: 'relation',
    label: 'Relationship',
    mark: { stroke: KG_CSS.relation, width: 1.5, arrow: true },
    tip: 'What Dug says links two concepts; the arrow points from subject to object. Click one for its statements',
  },
  {
    line: 'negated',
    label: "Doesn't hold",
    mark: { stroke: KG_CSS.relation, width: 1.5, dash: '3 2', slash: true },
    tip: "A relationship between two concepts that Dug says doesn't hold",
  },
  {
    line: 'not-about',
    label: 'Not in description',
    mark: { stroke: KG_CSS.label, width: 1.2, dash: '3 2', slash: true },
    tip: "The study has variables on the concept, but its description doesn't mention it",
  },
  {
    line: 'title-match',
    label: 'Title match',
    mark: { stroke: KG_CSS.study, width: 1.2, dash: '3 2' },
    tip: 'A study found by the words in its title, not by its variables',
  },
  {
    line: 'text-match',
    label: 'Text match',
    mark: { stroke: KG_CSS.concept, width: 1.2, dash: '3 2' },
    tip: "Variables that have the searched words in their text; Dug didn't link them to a concept",
  },
  {
    line: 'tier2',
    label: 'Weaker match',
    mark: { stroke: KG_CSS.label, dash: '3 2' },
    tip: "Dug matched the variable to the concept less surely than tier 1 (its evidence's tier 2)",
  },
  {
    line: 'tier3',
    label: 'Weakest match',
    mark: { stroke: KG_CSS.label, width: 1.5, dash: '0.5 2.5' },
    tip: "Dug matched the variable to the concept least surely (its evidence's tier 3 or weaker)",
  },
]

// a line's swatch: a short line as the view draws it
function LineSwatch({ stroke, dash, width = 1, slash, arrow }: LineMark) {
  return (
    <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden className="shrink-0">
      <line
        x1="1"
        y1="5"
        x2={arrow ? 16 : 21}
        y2="5"
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap="round"
      />
      {arrow && <path d="M15 2 L21 5 L15 8 Z" fill={KG_CSS.concept} />}
      {slash && <line x1="9" y1="9" x2="13" y2="1" stroke={KG_CSS.selected} strokeWidth="1.6" />}
    </svg>
  )
}

// only what the graph has (its node types, seeds, shared nodes, kinds of line), drawn as the view
// draws it. Plain links and bundles aren't listed: Variables' band covers bundles.
type LegendProps = {
  types: ReadonlySet<KgNode['type']>
  lines: ReadonlySet<KgLine> // drawnLines: what this view draws
  seeds: boolean
  shared: boolean
  mode: ViewMode
  bundled: boolean // the graph draws bundles, not variables
}

// a legend entry: what it looks like and its name; the tooltip explains it
function LegendItem({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <li className="flex cursor-default items-center gap-1.5">{children}</li>
      </TooltipTrigger>
      <TooltipContent side="bottom">{tip}</TooltipContent>
    </Tooltip>
  )
}

export function Legend({ types, lines, seeds, shared, mode, bundled }: LegendProps) {
  return (
    <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {/* words nodes are drawn only in the node-link graph */}
      {LEGEND.filter((l) => types.has(l.type) && (l.type !== 'words' || mode === 'graph')).map((l) => {
        const bands = l.type === 'variable' && (mode === 'flow' || bundled)
        const { shape, background, border, tip } = bands ? (mode === 'flow' ? FLOW_BAND : BAND) : l
        return (
          <LegendItem key={l.type} tip={tip}>
            <span className={shape} style={{ background, borderColor: border }} />
            {bands ? 'Variables' : TYPE_LABELS[l.type]}
          </LegendItem>
        )
      })}
      {LINES.filter((l) => lines.has(l.line)).map((l) => (
        <LegendItem key={l.line} tip={l.tip}>
          <LineSwatch {...l.mark} />
          {l.label}
        </LegendItem>
      ))}
      {seeds && (
        // highlighted, like a seed's label in the graph; the shared halo is the same colour
        <LegendItem
          tip={
            shared
              ? 'What the question asked about; a smaller halo indicates a shared concept that links two or more of them'
              : 'What the question asked about'
          }
        >
          <span className="text-foreground rounded-sm px-1 font-bold" style={{ background: KG_CSS.halo }}>
            Queried
          </span>
        </LegendItem>
      )}
    </ul>
  )
}
