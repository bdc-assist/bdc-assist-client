import type { CSSProperties, ElementType, HTMLAttributes } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

import {
  conceptList,
  drawnGraph,
  dugTotal,
  onlyTexts,
  onlyTitles,
  relationGroups,
  studyList,
  type DrawOptions,
  type KgGraph,
  type ListConceptGroup,
  type RelationGroup,
} from '@/kg'
import { BLOCKED_PART, GRAPH_PART, UNAVAILABLE_PART, type GraphPartData } from '@/lib/bdc-adapter'
import { onlyTextsLine, onlyTitlesLine, relationCount, relationHeading, textNote, titleNote } from '@/lib/kg-notes'

// "Copy for email" (design/email-export.html): a conversation, or one question and answer, as
// an email to paste: HTML for the mail client, plain text for those that only take text.
// Inline styles only (mail clients drop stylesheets), and no text, background or link colours:
// dark-mode clients darken the background but keep a colour that's set, so the client picks
// them. Greys are a mid grey that reads on white and on dark. Sources, status lines and
// follow-ups are left out.

/** A message part, as stored on the message (text, or one of bdc-adapter's data parts). */
export type AnswerPart = { readonly type: string; readonly text?: string; readonly name?: string; readonly data?: unknown }

/** One question and its answer. `ended`: the answer was stopped, or failed, part way. */
export type EmailTurn = { question: string; answer: readonly AnswerPart[]; ended?: 'stopped' | 'failed' }

/** How a graph goes into the email: a picture of the view it shows (Force, Flow),
 * or for List a table of its studies. `options`: its panel's (what's merged, filtered, drawn), so
 * the counts and the table match it; none: drawnGraph's defaults. */
export type EmailGraph = (
  | { image: { src: string; width: number; height: number }; view: string }
  | { table: true }
) & { options?: DrawOptions }

export type EmailOptions = {
  title: string // the conversation's
  date: Date
  /** Include the graphs; false: a line saying one was there. */
  graphs: boolean
  /** Each graph, in order through the turns; null or missing: a line saying one was there. */
  graph?: (data: GraphPartData, index: number) => EmailGraph | null | undefined
}

export type Email = { subject: string; html: string; text: string }

/** A thread message, as much of it as an email needs. */
export type EmailMessage = {
  readonly id: string
  readonly role: string
  readonly content: readonly AnswerPart[]
  readonly status?: { readonly type: string; readonly reason?: string }
}

/** The turns to send: every answer with the question before it ('full'), or only the
 * answer `answerId` ('single'). */
export function turnsOf(messages: readonly EmailMessage[], scope: 'single' | 'full', answerId: string): EmailTurn[] {
  const turns: EmailTurn[] = []
  let question = ''
  for (const m of messages) {
    if (m.role === 'user') question = textOf(m.content)
    if (m.role !== 'assistant' || (scope === 'single' && m.id !== answerId)) continue
    const reason = m.status?.type === 'incomplete' ? m.status.reason : undefined
    const ended = reason === 'cancelled' ? 'stopped' : reason === 'error' ? 'failed' : undefined
    turns.push({ question, answer: m.content, ...(ended && { ended }) })
  }
  return turns
}

/** The graphs `turns` hold (each graph part's merged graph), in order. */
export const graphsOf = (turns: readonly EmailTurn[]): KgGraph[] =>
  turns.flatMap((t) => dataOf(t.answer, GRAPH_PART).map((p) => graphData(p.data).graph))

/** How many graphs `turns` hold. */
export const graphCount = (turns: readonly EmailTurn[]) => graphsOf(turns).length

const GREY = '#8a8a8a'
const IMAGE_WIDTH = 640 // at most: the image itself is drawn at 2x for sharpness

const S = {
  wrap: { fontFamily: 'Arial, Helvetica, sans-serif', fontSize: 14, lineHeight: 1.5, maxWidth: 680 },
  title: { fontSize: 16, fontWeight: 'bold', margin: '0 0 12px' },
  question: { margin: '16px 0 8px', padding: '2px 0 2px 12px', borderLeft: `3px solid ${GREY}`, whiteSpace: 'pre-wrap' },
  questionLabel: { display: 'block', fontSize: 12, color: GREY },
  p: { margin: '0 0 10px' },
  list: { margin: '0 0 10px', paddingLeft: 22 },
  heading: { fontSize: 15, fontWeight: 'bold', margin: '14px 0 6px' },
  quote: { margin: '0 0 10px', padding: '0 0 0 12px', borderLeft: `3px solid ${GREY}` },
  code: { fontFamily: 'Consolas, Menlo, monospace', fontSize: 13 },
  pre: { margin: '0 0 10px', padding: '8px 10px', border: `1px solid ${GREY}`, borderRadius: 4, whiteSpace: 'pre-wrap' },
  table: { borderCollapse: 'collapse', margin: '4px 0 12px', fontSize: 13 },
  cell: { border: `1px solid ${GREY}`, padding: '4px 8px', textAlign: 'left', verticalAlign: 'top' },
  image: { display: 'block', maxWidth: '100%', height: 'auto', border: `1px solid ${GREY}`, borderRadius: 6, margin: '4px 0 6px' },
  note: { fontSize: 12, color: GREY, margin: '0 0 12px' },
  footer: { marginTop: 20, paddingTop: 10, borderTop: `1px solid ${GREY}`, fontSize: 12, color: GREY },
} satisfies Record<string, CSSProperties>

// the answer's markdown, each element with its inline style (`node`: react-markdown's syntax
// tree node, not for the DOM)
const styled = (Tag: ElementType, style: CSSProperties) =>
  function Styled({ node, ...props }: HTMLAttributes<HTMLElement> & { node?: unknown }) {
    return <Tag {...props} style={style} />
  }
const MARKDOWN: Components = {
  p: styled('p', S.p),
  ul: styled('ul', S.list),
  ol: styled('ol', S.list),
  h1: styled('p', S.heading),
  h2: styled('p', S.heading),
  h3: styled('p', S.heading),
  h4: styled('p', S.heading),
  blockquote: styled('blockquote', S.quote),
  code: styled('code', S.code),
  pre: styled('pre', S.pre),
  table: styled('table', S.table),
  th: styled('th', S.cell),
  td: styled('td', S.cell),
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** What a graph shows, in a few words: "5 of 99 studies, 48 variables (asthma, COPD)", "29 concepts
 * (asthma)" without studies or variables; what was found instead when the words matched no concept
 * (onlyTitlesLine, onlyTextsLine). Counted as drawn with `options` (its panel's), as the
 * app counts, Dug's total where the graph is one call that gives it; title and text matches
 * aren't counted (graphNotes says them). */
export function graphSummary(graph: KgGraph, options: DrawOptions = {}): string {
  const drawn = drawnGraph(graph, { ...options, titleMatches: false, textMatches: false })
  if (onlyTitles(drawn)) return onlyTitlesLine(drawn)
  if (onlyTexts(drawn)) return onlyTextsLine(drawn)
  const total = dugTotal(drawn)
  const count = (type: 'concept' | 'variable' | 'study', one: string, many: string) => {
    const n = drawn.nodes.filter((x) => x.type === type).length
    return total?.type === type && total.total > n ? `${n} of ${plural(total.total, one, many)}` : plural(n, one, many)
  }
  const found = drawn.nodes.some((n) => n.type !== 'concept')
  const counts = found
    ? [count('study', 'study', 'studies'), count('variable', 'variable', 'variables')]
    : [count('concept', 'concept', 'concepts')]
  const asked = drawn.nodes.filter((n) => n.seed).map((n) => n.label)
  return counts.join(', ') + (asked.length ? ` (${asked.join(', ')})` : '')
}

/** What else Dug found that the summary doesn't count: studies by their title only, variables by
 * their text ("6 more studies with “asthma” in their title"). */
export function graphNotes(graph: KgGraph, options: DrawOptions = {}): string[] {
  const drawn = drawnGraph(graph, { ...options, titleMatches: false, textMatches: false })
  if (onlyTitles(drawn) || onlyTexts(drawn)) return []
  return [drawn.titleOnly?.length && titleNote(drawn), drawn.textMatches?.length && textNote(drawn)].filter(
    (n): n is string => !!n,
  )
}

const viewName = (view: string) => view.charAt(0).toUpperCase() + view.slice(1)

// a List view's graph as a table, as the List shows it: its studies, or else explain_concept's
// relationships by kind, or else its concepts
function GraphTable({ graph, options }: { graph: KgGraph; options?: DrawOptions }) {
  const drawn = drawnGraph(graph, options)
  const studies = studyList(drawn)
  const relations = relationGroups(drawn)
  const label = (id: string) => drawn.nodes.find((n) => n.id === id)?.label ?? id
  const head = (...cells: string[]) => (
    <thead>
      <tr>
        {cells.map((c) => (
          <th key={c} style={S.cell}>
            {c}
          </th>
        ))}
      </tr>
    </thead>
  )
  if (!studies.length && relations.length) {
    const row = (g: RelationGroup) => (
      <tr key={`${g.concept} ${g.negated} ${g.direction} ${g.predicate}`}>
        <td style={S.cell}>
          {relationHeading(g, label(g.concept))}
          <span style={{ color: GREY }}> · {relationCount(g)}</span>
        </td>
        <td style={S.cell}>{g.neighbours.map(label).join(', ')}</td>
      </tr>
    )
    return (
      <table style={{ ...S.table, margin: '4px 0 6px' }}>
        {head('Relationship', 'Concepts')}
        <tbody>{relations.map(row)}</tbody>
      </table>
    )
  }
  if (!studies.length) {
    return (
      <table style={{ ...S.table, margin: '4px 0 6px' }}>
        {head('Concept')}
        <tbody>
          {conceptList(drawn).map((c) => (
            <tr key={c.id}>
              <td style={S.cell}>{c.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
  // a concept with more variables in the study than shown says so, and one its description
  // doesn't mention says that
  const concept = (g: ListConceptGroup) => {
    if (!g.concept) return []
    const more = g.count > g.variables.length ? `${g.variables.length} of ${g.count}` : ''
    const notes = [more, g.about === false && 'not in its description'].filter(Boolean).join('; ')
    return [notes ? `${g.concept.label} (${notes})` : g.concept.label]
  }
  return (
    <table style={{ ...S.table, margin: '4px 0 6px' }}>
      {head('Study', 'Concepts', 'Variables')}
      <tbody>
        {studies.map((s) => (
          <tr key={s.study.id}>
            <td style={S.cell}>
              {s.study.label}
              <span style={{ display: 'block', color: GREY }}>{s.study.id}</span>
            </td>
            <td style={S.cell}>{s.byConcept.flatMap(concept).join(', ')}</td>
            <td style={{ ...S.cell, textAlign: 'right' }}>{s.variables.length}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// the caption's end: what else was found ("; also 6 more studies with … in their title")
const also = (notes: string[]) => (notes.length ? `; also ${notes.join('; ')}` : '')

function Graph({ data, embed }: { data: GraphPartData; embed: EmailGraph | null | undefined }) {
  const summary = graphSummary(data.graph, embed?.options)
  const notes = also(graphNotes(data.graph, embed?.options))
  if (!embed) return <p style={S.note}>A knowledge graph of {summary} was shown here in BDC Assist{notes}.</p>
  if ('table' in embed) {
    // the caption under it, as under an image
    return (
      <>
        <GraphTable graph={data.graph} options={embed.options} />
        <p style={S.note}>
          Knowledge graph (List view): {summary}
          {notes}
        </p>
      </>
    )
  }
  const { src, width, height } = embed.image
  const shown = Math.min(IMAGE_WIDTH, width)
  return (
    <>
      <img
        src={src}
        width={shown}
        height={Math.round((height * shown) / width)}
        alt={`Knowledge graph: ${summary}`}
        style={S.image}
      />
      <p style={S.note}>
        Knowledge graph ({viewName(embed.view)} view): {summary}
        {notes}
      </p>
    </>
  )
}

// short notes, as the app shows them under an answer
const ENDED = { stopped: 'Answer stopped', failed: 'Answer failed' }
const BLOCKED = 'Outside what BDC Assist can help with'
const UNAVAILABLE = 'Some data services were unavailable, so this answer may be incomplete'

const textOf = (parts: readonly AnswerPart[]) =>
  parts
    .filter((p) => p.type === 'text')
    .map((p) => p.text ?? '')
    .join('')
const dataOf = (parts: readonly AnswerPart[], name: string) =>
  parts.filter((p) => p.type === 'data' && p.name === name)

const graphData = (data: unknown) => data as GraphPartData

/** `turns` as an email (see the top of this file). */
export function toEmail(turns: readonly EmailTurn[], options: EmailOptions): Email {
  const subject = options.title ? `BDC Assist: ${options.title}` : 'BDC Assist'
  const date = options.date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
  const footer = `Generated by BDC Assist on ${date}.`

  let graphIndex = 0
  // each graph's embed, asked for once, in order through the turns (the HTML and the text both use it)
  const embeds = turns.map((turn) =>
    dataOf(turn.answer, GRAPH_PART).map((part) => {
      const data = graphData(part.data)
      return { data, embed: options.graphs ? options.graph?.(data, graphIndex++) : null }
    }),
  )
  const html = renderToStaticMarkup(
    <div style={S.wrap}>
      <p style={S.title}>{subject.replace(/^BDC Assist: /, 'BDC Assist · ')}</p>
      {turns.map((turn, i) => {
        const answer = textOf(turn.answer)
        const notes = [
          ...(turn.ended ? [ENDED[turn.ended]] : []),
          ...(dataOf(turn.answer, BLOCKED_PART).length ? [BLOCKED] : []),
          ...(dataOf(turn.answer, UNAVAILABLE_PART).length ? [UNAVAILABLE] : []),
        ]
        return (
          <div key={i}>
            <div style={S.question}>
              <span style={S.questionLabel}>Question</span>
              {turn.question}
            </div>
            {answer && (
              <Markdown remarkPlugins={[remarkGfm]} components={MARKDOWN}>
                {answer}
              </Markdown>
            )}
            {embeds[i].map(({ data, embed }, j) => (
              <Graph key={j} data={data} embed={embed} />
            ))}
            {notes.map((note) => (
              <p key={note} style={S.note}>
                ({note})
              </p>
            ))}
          </div>
        )
      })}
      <p style={S.footer}>{footer}</p>
    </div>,
  )

  // plain text: the answer's markdown reads fine as it is
  const lines = [subject.replace(/^BDC Assist: /, 'BDC Assist · '), '']
  for (const [i, turn] of turns.entries()) {
    lines.push(`Question: ${turn.question}`, '')
    const answer = textOf(turn.answer).trim()
    if (answer) lines.push(answer, '')
    for (const { data, embed } of embeds[i]) {
      lines.push(`[Knowledge graph: ${graphSummary(data.graph, embed?.options)}${also(graphNotes(data.graph, embed?.options))}]`, '')
    }
    if (turn.ended) lines.push(`(${ENDED[turn.ended]})`, '')
    if (dataOf(turn.answer, BLOCKED_PART).length) lines.push(`(${BLOCKED})`, '')
    if (dataOf(turn.answer, UNAVAILABLE_PART).length) lines.push(`(${UNAVAILABLE})`, '')
  }
  lines.push(footer)

  return { subject, html, text: lines.join('\n') }
}
