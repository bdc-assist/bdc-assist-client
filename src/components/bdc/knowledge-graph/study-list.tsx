import { ChevronRightIcon } from 'lucide-react'
import { type ReactNode, useMemo, useState } from 'react'

import {
  bridges,
  conceptList,
  focusConnections,
  KG_CSS,
  focusedNode,
  isPair,
  predicateWords,
  relationGroups,
  studyList,
  type KgFocus,
  type KgGraph,
  type KgNode,
  type ListVariable,
  type RelationGroup,
} from '@/kg'

import { ConceptMark, NodeLabel } from './marks'
import { sharedHalo } from './shared'

// The list marks the focus its own way (DESIGN.md §4): the focused row is shaded,
// clearly more than a hovered one; rows outside the focus's connections dim less than
// in the views (KG_CSS.listFaded), since they're text to read
const row = (selected: boolean, dimmed: boolean) => ({
  className: `flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-1.5 py-1 text-start transition-opacity ${selected ? 'bg-foreground/10' : 'hover:bg-foreground/5'}`,
  style: dimmed ? { opacity: KG_CSS.listFaded } : undefined,
})

/** The graph as text: studies (foldable), each with a row per concept (that
 * concept × study pair) and the variables under it (studyList). Without any variables:
 * explain_concept's relationships by kind (relationGroups), else the concepts. Study, concept
 * and variable rows focus like nodes in the graph, pair rows focus their pair; picking
 * the focused row again clears it. Rows dim like the graph when not connected to the focus. */
export function StudyList({ graph, focus, onPick }: { graph: KgGraph; focus: KgFocus | null; onPick: (f: KgFocus) => void }) {
  const groups = useMemo(() => studyList(graph), [graph])
  const relations = useMemo(() => relationGroups(graph), [graph])
  const linked = useMemo(() => (focus ? focusConnections(graph, focus).nodes : null), [graph, focus])
  const shared = useMemo(() => bridges(graph), [graph])
  const dimmed = (id: string) => linked !== null && !linked.has(id)
  const isNode = (id: string) => focusedNode(focus) === id
  const isPairOf = (concept: string, study: string) =>
    !!focus && isPair(focus) && focus.concept === concept && focus.study === study
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) =>
    setFolded((f) => {
      const next = new Set(f)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const foldButton = (key: string, label: string) => {
    const open = !folded.has(key)
    return (
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? 'Fold' : 'Unfold'} ${label}`}
        onClick={() => toggle(key)}
        className="text-muted-foreground hover:text-foreground rounded p-1"
      >
        <ChevronRightIcon className={`size-3.5 transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
    )
  }
  const variableRows = (vs: ListVariable[]) => (
    <ul className="pl-6">
      {vs.map(({ variable }) => (
        <li key={variable.id} className="flex">
          <button
            type="button"
            onClick={() => onPick({ node: variable.id })}
            aria-current={isNode(variable.id) || undefined}
            {...row(isNode(variable.id), dimmed(variable.id))}
          >
            <span
              className="size-2 shrink-0 self-center rounded-full"
              style={{
                background: KG_CSS.variable,
                ...sharedHalo(shared.has(variable.id)),
              }}
            />
            <NodeLabel node={variable} className="font-mono" />
            {variable.description && variable.description !== variable.label && (
              <span className="truncate">{variable.description}</span>
            )}
            <span className="text-muted-foreground truncate font-mono">{variable.id}</span>
          </button>
        </li>
      ))}
    </ul>
  )
  // a concept's row: picks `pick` (the concept, or its pair with a study); its mark, its
  // name, then `after`
  const conceptButton = (
    concept: KgNode,
    pick: KgFocus,
    selected: boolean,
    dim: boolean,
    after: ReactNode,
    { title, heading = false }: { title?: string; heading?: boolean } = {},
  ) => (
    <button type="button" title={title} onClick={() => onPick(pick)} aria-current={selected || undefined} {...row(selected, dim)}>
      <ConceptMark shared={shared.has(concept.id)} />
      <NodeLabel node={concept} className={heading ? 'truncate font-medium' : ''} />
      {after}
    </button>
  )

  if (!groups.length && relations.length) {
    // explain_concept: Dug's kinds of relationship (predicate + which way), each with the neighbours
    // drawn for it, "3 of 67"; then what Dug says doesn't hold; then any other concepts
    const label = (id: string) => graph.nodes.find((n) => n.id === id)
    const listed = new Set(relations.flatMap((g) => [g.concept, ...g.neighbours]))
    const others = conceptList(graph).filter((c) => !listed.has(c.id))
    const groupItem = (g: RelationGroup) => {
      const asked = label(g.concept)?.label ?? g.concept
      const kind = <em>{predicateWords(g.predicate)}</em>
      const n = g.statements.length
      return (
        <li key={`${g.concept} ${g.negated} ${g.direction} ${g.predicate}`} className="px-1.5 py-1">
          <p className="px-1.5">
            {g.negated && <span className="font-semibold">not </span>}
            {g.direction === 'incoming' ? (
              <>
                {kind} {asked}
              </>
            ) : (
              <>
                {asked} {kind}
              </>
            )}
            <span className="text-muted-foreground"> · {g.total !== undefined && g.total > n ? `${n} of ${g.total}` : n}</span>
          </p>
          <ul className="pl-4">
            {g.neighbours.flatMap((id) => {
              const c = label(id)
              return c
                ? [
                    <li key={id} className="flex">
                      {conceptButton(c, { node: id }, isNode(id), dimmed(id), null)}
                    </li>,
                  ]
                : []
            })}
          </ul>
        </li>
      )
    }
    const asked = [...new Set(relations.map((g) => g.concept))].flatMap((id) => label(id) ?? [])
    const negated = relations.filter((g) => g.negated)
    return (
      <ul aria-label="Relationships, by kind" className="divide-y">
        {asked.map((c) => (
          <li key={c.id} className="flex px-1.5 py-1">
            {conceptButton(
              c,
              { node: c.id },
              isNode(c.id),
              dimmed(c.id),
              c.concept_type && <span className="text-muted-foreground truncate">{c.concept_type}</span>,
              { heading: true },
            )}
          </li>
        ))}
        {relations.filter((g) => !g.negated).map(groupItem)}
        {negated.length > 0 && (
          <li className="text-muted-foreground px-3 py-1 font-medium">Dug says these don't hold</li>
        )}
        {negated.map(groupItem)}
        {others.length > 0 && (
          <li className="px-1.5 py-1">
            <p className="text-muted-foreground px-1.5">Other concepts</p>
            <ul className="pl-4">
              {others.map((c) => (
                <li key={c.id} className="flex">
                  {conceptButton(c, { node: c.id }, isNode(c.id), dimmed(c.id), null)}
                </li>
              ))}
            </ul>
          </li>
        )}
      </ul>
    )
  }

  if (!groups.length) {
    // no variables and no relationships Dug grouped: just the concepts, the ones asked about first
    return (
      <ul aria-label="Concepts" className="divide-y">
        {conceptList(graph).map((concept) => (
          <li key={concept.id} className="flex px-1.5 py-1">
            {conceptButton(
              concept,
              { node: concept.id },
              isNode(concept.id),
              dimmed(concept.id),
              concept.concept_type && <span className="text-muted-foreground truncate">{concept.concept_type}</span>,
              { heading: true },
            )}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <ul aria-label="Studies, their concepts and variables" className="divide-y">
      {groups.map(({ study, variables, byConcept }) => (
        <li key={study.id} className="px-1.5 py-1">
          <div className="flex items-center gap-0.5">
            {foldButton(study.id, study.label)}
            <button
              type="button"
              onClick={() => onPick({ node: study.id })}
              aria-current={isNode(study.id) || undefined}
              {...row(isNode(study.id), dimmed(study.id))}
            >
              <span
                className="size-2 shrink-0 self-center rounded-[2px]"
                style={{ background: KG_CSS.study, ...sharedHalo(shared.has(study.id)) }}
              />
              <NodeLabel node={study} className="truncate font-medium" />
              <span className="text-muted-foreground shrink-0 font-mono">{study.id}</span>
              <span className="text-muted-foreground shrink-0">· {variables.length}</span>
            </button>
          </div>
          {!folded.has(study.id) && (
            <ul className="pl-6">
              {byConcept.map(({ concept, variables: vs, count, about }) => (
                <li key={concept?.id ?? '(no concept)'}>
                  <div className="flex">
                    {concept ? (
                      conceptButton(
                        concept,
                        { concept: concept.id, study: study.id },
                        isPairOf(concept.id, study.id),
                        // a pair row: lit only when both its concept and its study are
                        dimmed(concept.id) || dimmed(study.id),
                        <>
                          <span className="text-muted-foreground shrink-0">
                            · {vs.length < count ? `${vs.length} of ${count}` : vs.length}
                          </span>
                          {/* the exception: variables on it, but the study's description doesn't mention it */}
                          {about === false && (
                            <span className="text-muted-foreground shrink-0 rounded-sm border border-dashed px-1">
                              not in its description
                            </span>
                          )}
                        </>,
                        { title: `What this study has on ${concept.label}` },
                      )
                    ) : (
                      <span className="text-muted-foreground px-1.5 py-1">No concept</span>
                    )}
                  </div>
                  {variableRows(vs)}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}
