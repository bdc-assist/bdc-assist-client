import type { CSSProperties } from 'react'

import { drawnNode, focusConnections, focusedNode, KG_CSS, nodeLinks, wordsId, type KgFocus, type KgGraph, type KgTextMatch } from '@/kg'

import { NodeLabel } from './marks'

// Variables Dug found by the words of a term in their text, not by a concept: listed here and in
// concept details, drawn in the graph off the term's concept with Text matches on (on by default
// for a closest-match term), or off a node for their words when the search found no concept for them
// (on by default). Never in bundles, Flow's bands or counts

/** The text matches as list rows, by the words they were found by: a drawn variable picks like a variable row,
 * one not drawn links to its page; the words of those linked to no concept pick their words node. */
export function TextMatchList({ graph, focus, onPick }: { graph: KgGraph; focus: KgFocus | null; onPick: (f: KgFocus) => void }) {
  const texts = graph.textMatches ?? []
  if (!texts.length) return null
  const linked = focus ? focusConnections(graph, focus).nodes : null
  // by words (those linked to no concept apart: they have a node of their own), each variable once per words
  const groups = new Map<string, { words?: string; node?: string; rows: Map<string, KgTextMatch> }>()
  for (const t of texts) {
    const node = t.concept === undefined ? wordsId(t.words) : undefined
    const key = node ?? `linked:${t.words ?? ''}`
    const group = groups.get(key) ?? { words: t.words, node, rows: new Map() }
    if (!group.rows.has(t.variable.id)) group.rows.set(t.variable.id, t)
    groups.set(key, group)
  }
  const faded = (id: string) => (linked && !linked.has(id) ? { opacity: KG_CSS.listFaded } : undefined)
  return (
    <section aria-label="Variables found by their text, not a concept" className="border-t px-1.5 py-1">
      <p className="text-muted-foreground px-1.5 py-1">Found by their text, not linked to a concept</p>
      {[...groups.values()].map(({ words, node, rows }) => (
        <div key={node ?? `linked:${words ?? ''}`}>
          <WordsHeading
            graph={graph}
            words={words}
            node={node}
            count={rows.size}
            focus={focus}
            onPick={onPick}
            style={node ? faded(node) : undefined}
          />
          <TextRows graph={graph} rows={[...rows.values()]} focus={focus} onPick={onPick} faded={faded} />
        </div>
      ))}
    </section>
  )
}

// the words a group was found by; those linked to no concept: their words node's mark, picking it when drawn
function WordsHeading(props: {
  graph: KgGraph
  words?: string
  node?: string
  count: number
  focus: KgFocus | null
  onPick: (f: KgFocus) => void
  style?: CSSProperties
}) {
  const { graph, words, node, count, focus, onPick, style } = props
  const text = (
    <>
      <span className="font-medium">{words ? `“${words}”` : 'The words'}</span>
      <span className="text-muted-foreground">
        {count} {count === 1 ? 'variable' : 'variables'}
        {node && ' · the search found no concept for these words'}
      </span>
    </>
  )
  const mark = node && (
    <span className="size-2.5 shrink-0 self-center rounded-full border border-dashed" style={{ borderColor: KG_CSS.concept }} />
  )
  if (node && graph.nodes.some((n) => n.id === node)) {
    const selected = focusedNode(focus) === node
    return (
      <button
        type="button"
        onClick={() => onPick({ node })}
        aria-current={selected || undefined}
        className={`flex w-full min-w-0 items-baseline gap-2 rounded-md px-1.5 py-1 text-start ${selected ? 'bg-foreground/10' : 'hover:bg-foreground/5'}`}
        style={style}
      >
        {mark}
        {text}
      </button>
    )
  }
  return (
    <p className="flex items-baseline gap-2 px-1.5 py-1">
      {mark}
      {text}
    </p>
  )
}

function TextRows(props: {
  graph: KgGraph
  rows: KgTextMatch[]
  focus: KgFocus | null
  onPick: (f: KgFocus) => void
  faded: (id: string) => CSSProperties | undefined
}) {
  const { graph, rows, focus, onPick, faded } = props
  return (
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
          const selected = focusedNode(focus) === drawn.id
          return (
            <li key={variable.id} className="flex">
              <button
                type="button"
                onClick={() => onPick({ node: drawn.id })}
                aria-current={selected || undefined}
                className={`flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-1.5 py-1 text-start ${selected ? 'bg-foreground/10' : 'hover:bg-foreground/5'}`}
                style={faded(drawn.id)}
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
  )
}
