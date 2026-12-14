import { drawnNode, focusConnections, isPair, KG_CSS, nodeLinks, textWords, type KgFocus, type KgGraph } from '@/kg'

import { NodeLabel } from './marks'

// Variables Dug found by the words of a term in their text, not by a concept: listed here and in
// concept details, drawn in the graph off the term's concept with Text matches on (on by default
// for a closest-match term). Never in bundles, Flow's bands or counts

const quoted = (words: string[]) => words.map((w) => `“${w}”`).join(', ')
const variables = (n: number) => (n === 1 ? '1 variable' : `${n} variables`)

/** "3 variables with “asthma inhaler” in their text". */
export function textNote(graph: KgGraph): string {
  const n = new Set((graph.textMatches ?? []).map((t) => t.variable.id)).size
  const words = quoted(textWords(graph))
  return `${variables(n)}${words ? ` with ${words}` : ''} in ${n === 1 ? 'its' : 'their'} text`
}

/** The text matches as list rows, by study: a drawn variable picks like a variable row, one not drawn
 * links to its page. */
export function TextMatchList({ graph, focus, onPick }: { graph: KgGraph; focus: KgFocus | null; onPick: (f: KgFocus) => void }) {
  const texts = graph.textMatches ?? []
  if (!texts.length) return null
  const linked = focus ? focusConnections(graph, focus).nodes : null
  const words = quoted(textWords(graph))
  // each variable once (it may be a text match on two concepts)
  const rows = [...new Map(texts.map((t) => [t.variable.id, t])).values()]
  return (
    <section aria-label="Variables found by their text, not a concept" className="border-t px-1.5 py-1">
      <p className="text-muted-foreground px-1.5 py-1">
        Found by their text{words && <> ({words})</>}, not linked to a concept
      </p>
      <ul>
        {rows.map(({ variable, study, score }) => {
          const drawn = drawnNode(graph, variable.id)
          const mark = <span className="size-2 shrink-0 self-center rounded-full" style={{ background: KG_CSS.variable }} />
          const where = (
            <span className="text-muted-foreground min-w-0 truncate">
              {study?.label}
              {score !== undefined && ` · score ${score}`}
            </span>
          )
          if (drawn) {
            const selected = !!focus && !isPair(focus) && focus.node === drawn.id
            return (
              <li key={variable.id} className="flex">
                <button
                  type="button"
                  onClick={() => onPick({ node: drawn.id })}
                  aria-current={selected || undefined}
                  className={`flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-1.5 py-1 text-start ${selected ? 'bg-foreground/10' : 'hover:bg-foreground/5'}`}
                  style={linked && !linked.has(drawn.id) ? { opacity: KG_CSS.listFaded } : undefined}
                >
                  {mark}
                  <NodeLabel node={drawn} className="shrink-0 font-mono" />
                  {where}
                </button>
              </li>
            )
          }
          const link = nodeLinks(variable, graph).find((l) => !l.note)
          return (
            <li key={variable.id} className="flex items-baseline gap-2 px-1.5 py-1">
              {mark}
              {link ? (
                <a href={link.url} target="_blank" rel="noreferrer" className="shrink-0 font-mono underline-offset-2 hover:underline">
                  {variable.label}
                </a>
              ) : (
                <span className="shrink-0 font-mono">{variable.label}</span>
              )}
              {where}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
