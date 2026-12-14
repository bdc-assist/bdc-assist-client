import { drawnStudy, focusConnections, isPair, KG_CSS, nodeLinks, titleWords, type KgFocus, type KgGraph } from '@/kg'

import { NodeLabel } from './marks'

// Studies Dug found by the words in their title only (no variables on what was asked): listed
// here and in concept details, drawn in the graph only with Title matches on (DESIGN.md §3)

const quoted = (words: string[]) => words.map((w) => `“${w}”`).join(', ')
const studies = (n: number) => (n === 1 ? '1 study' : `${n} studies`)
const their = (n: number) => (n === 1 ? 'its' : 'their')

/** "No concept matched “asthma COPD”; 1 study has the words in its title". */
export function onlyTitlesLine(graph: KgGraph): string {
  const n = graph.titleOnly?.length ?? 0
  const words = quoted(titleWords(graph)) || 'the words'
  return `No concept matched ${words}; ${studies(n)} ${n === 1 ? 'has' : 'have'} the words in ${their(n)} title`
}

/** "6 more studies with “asthma” in their title". */
export function titleNote(graph: KgGraph): string {
  const n = graph.titleOnly?.length ?? 0
  const words = quoted(titleWords(graph))
  return `${n} more ${n === 1 ? 'study' : 'studies'}${words ? ` with ${words}` : ''} in ${their(n)} title`
}

/** The title-only studies as list rows: one drawn (Title matches on) picks like a study row,
 * one not drawn links to its page. */
export function TitleMatchList({ graph, focus, onPick }: { graph: KgGraph; focus: KgFocus | null; onPick: (f: KgFocus) => void }) {
  const titles = graph.titleOnly ?? []
  if (!titles.length) return null
  const linked = focus ? focusConnections(graph, focus).nodes : null
  const words = quoted(titleWords(graph))
  return (
    <section aria-label="Studies found by their title only" className="border-t px-1.5 py-1">
      <p className="text-muted-foreground px-1.5 py-1">
        Found by their title only{words && <> ({words})</>}: no variables on it in these results
      </p>
      <ul>
        {titles.map(({ study }) => {
          const drawn = drawnStudy(graph, study.id)
          const mark = <span className="size-2 shrink-0 self-center rounded-[2px]" style={{ background: KG_CSS.study }} />
          if (drawn) {
            const selected = !!focus && !isPair(focus) && focus.node === drawn.id
            return (
              <li key={study.id} className="flex">
                <button
                  type="button"
                  onClick={() => onPick({ node: drawn.id })}
                  aria-current={selected || undefined}
                  className={`flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-1.5 py-1 text-start ${selected ? 'bg-foreground/10' : 'hover:bg-foreground/5'}`}
                  style={linked && !linked.has(drawn.id) ? { opacity: KG_CSS.listFaded } : undefined}
                >
                  {mark}
                  <NodeLabel node={drawn} className="truncate" />
                  <span className="text-muted-foreground shrink-0 font-mono">{drawn.id}</span>
                </button>
              </li>
            )
          }
          const link = nodeLinks(study, graph).find((l) => !l.note)
          return (
            <li key={study.id} className="flex items-baseline gap-2 px-1.5 py-1">
              {mark}
              <span className="truncate">{study.label}</span>
              {link ? (
                <a href={link.url} target="_blank" rel="noreferrer" className="text-muted-foreground shrink-0 font-mono underline-offset-2 hover:underline">
                  {study.id}
                </a>
              ) : (
                <span className="text-muted-foreground shrink-0 font-mono">{study.id}</span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
