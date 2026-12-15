import { ExternalLinkIcon } from 'lucide-react'
import { Fragment } from 'react'

import {
  aboutText,
  dugCounts,
  evidenceOf,
  evidenceText,
  isAbout,
  focusedNode,
  isLink,
  isPair,
  isWeak,
  matchText,
  nodeLinks,
  notAbout,
  pairCount,
  pairVariables,
  predicateWords,
  relationGroups,
  relationLink,
  relationLinks,
  statementSource,
  termConcept,
  termsOf,
  textMatchesOf,
  textMatchText,
  textWords,
  titleMatchesOf,
  titleWords,
  tierOf,
  wordsId,
  variableEvidence,
  type KgFocus,
  type KgGraph,
  type KgLink,
  type KgNode,
  type KgRelationStatement,
} from '@/kg'

import { TYPE_LABELS } from './shared'

function ExternalLink({ link }: { link: KgLink }) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-mono underline-offset-2 hover:underline"
    >
      {link.label}
      <ExternalLinkIcon className="size-3" />
    </a>
  )
}

// what Dug sent about a concept found by a term: how it matched, its variables in BDC
function conceptFacts(graph: KgGraph, id: string) {
  const c = termConcept(graph, id)
  if (!c) return []
  const n = c.n_variables
  return [matchText(c.match), n !== undefined && `${n} ${n === 1 ? 'variable' : 'variables'} in BDC`].filter(
    (f): f is string => Boolean(f),
  )
}

// a concept the user asked about: their words (Dug's terms) and Dug's warnings about them
function TermRows({ node, graph }: { node: KgNode; graph: KgGraph }) {
  const terms = termsOf(graph, node)
  if (!terms.length) return null
  const words = [...new Set(terms.map((t) => t.term))]
  const warnings = [...new Set(terms.flatMap((t) => t.warnings))]
  return (
    <>
      <dt className="text-muted-foreground">Asked</dt>
      <dd>{words.map((w) => `“${w}”`).join(', ')}</dd>
      {!node.grouped && conceptFacts(graph, node.id).length > 0 && (
        <>
          <dt className="text-muted-foreground">Match</dt>
          <dd>{conceptFacts(graph, node.id).join(' · ')}</dd>
        </>
      )}
      {warnings.length > 0 && (
        <>
          <dt className="text-muted-foreground">Note</dt>
          <dd>
            {warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </dd>
        </>
      )}
    </>
  )
}

// a variable's id in Dug (its dug_id), when it isn't one of the ids shown
function dugId(node: KgNode): string | undefined {
  const id = node.attributes?.dug_id
  return typeof id === 'string' && id !== node.id && !node.versions?.includes(id) ? id : undefined
}

// The ID is shown as its link(s): a concept's ontology page, or one dbGaP page per
// release of a study or variable (merged releases list each versioned ID).
function NodeDetails({ node, graph }: { node: KgNode; graph: KgGraph }) {
  if (node.type === 'words') return <WordsDetails node={node} graph={graph} />
  const all = nodeLinks(node, graph)
  const links = all.filter((l) => !l.note) // the node's own pages
  const standIns = all.filter((l) => l.note) // e.g. a variable without a dbGaP accession: its study
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
      <dt className="text-muted-foreground">{TYPE_LABELS[node.type]}</dt>
      <dd className="font-medium">{node.label}</dd>
      <TermRows node={node} graph={graph} />
      {node.description && node.description !== node.label && (
        <>
          <dt className="text-muted-foreground">Description</dt>
          <dd>{node.description}</dd>
        </>
      )}
      {node.grouped ? (
        // concepts merged by termNodes (a term's) or groupSynonyms (e.g. a search's synonyms):
        // each with its page, and how Dug matched it
        <>
          <dt className="text-muted-foreground">Concepts</dt>
          <dd>
            <ul className="max-h-32 overflow-y-auto">
              {node.grouped.map((c) => {
                const link = nodeLinks(c, graph)[0]
                return (
                  <li key={c.id} className="flex flex-wrap items-baseline gap-x-2">
                    <span>{c.label}</span>
                    <span className="font-mono">{link ? <ExternalLink link={link} /> : c.id}</span>
                    {c.concept_type && <span className="text-muted-foreground">{c.concept_type}</span>}
                    {conceptFacts(graph, c.id).length > 0 && (
                      <span className="text-muted-foreground">{conceptFacts(graph, c.id).join(' · ')}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </dd>
        </>
      ) : (
        <>
          <dt className="text-muted-foreground">{links.length > 1 ? 'IDs' : 'ID'}</dt>
          <dd className="flex flex-wrap gap-x-3 font-mono">
            {links.length ? links.map((l) => <ExternalLink key={l.url} link={l} />) : node.id}
          </dd>
          {dugId(node) && (
            <>
              {/* Dug's own id, where it isn't the one shown (e.g. a release merged into another) */}
              <dt className="text-muted-foreground">Dug ID</dt>
              <dd className="font-mono">{dugId(node)}</dd>
            </>
          )}
          {node.concept_type && (
            <>
              {/* Dug's category, as sent (e.g. NamedThing, biolink:Activity) */}
              <dt className="text-muted-foreground">Category</dt>
              <dd>{node.concept_type}</dd>
            </>
          )}
        </>
      )}
      {node.type === 'variable' && <EvidenceRows node={node} graph={graph} />}
      {node.type !== 'concept' && <TextRows node={node} graph={graph} />}
      {node.type === 'study' && <AboutRows study={node} graph={graph} />}
      {node.type === 'study' && node.attributes?.title_match === true && (
        <>
          <dt className="text-muted-foreground">Title</dt>
          <dd>Has {titleWords(graph).map((w) => `“${w}”`).join(', ') || 'the words searched for'} in it</dd>
        </>
      )}
      {node.type === 'concept' && <TitleRows concept={node} graph={graph} />}
      {node.type === 'concept' && <ConceptTextRows concept={node} graph={graph} />}
      {node.type === 'concept' && <VariableCountRow concept={node} graph={graph} />}
      {node.type === 'concept' && <RelationRows concept={node} graph={graph} />}
      {standIns.length > 0 && (
        <>
          <dt className="text-muted-foreground">dbGaP</dt>
          <dd className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-muted-foreground">{standIns[0].note} ·</span>
            {standIns.map((l) => (
              <ExternalLink key={l.url} link={{ ...l, label: `study ${l.label}` }} />
            ))}
          </dd>
        </>
      )}
    </dl>
  )
}

// the words of a search that resolved to no concept (wordsNodes): what Dug found by them, and where
function WordsDetails({ node, graph }: { node: KgNode; graph: KgGraph }) {
  const texts = (graph.textMatches ?? []).filter((t) => t.concept === undefined && wordsId(t.words) === node.id)
  const variables = [...new Map(texts.map((t) => [t.variable.id, t])).values()]
  const studies = new Set(variables.flatMap((t) => (t.study ? [t.study.id] : [])))
  const n = variables.length
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
      <dt className="text-muted-foreground">Words</dt>
      <dd className="font-medium">“{node.label}”</dd>
      <dt className="text-muted-foreground">Found</dt>
      <dd>
        <p>
          {n} {n === 1 ? 'variable has' : 'variables have'} these words in {n === 1 ? 'its' : 'their'} text
          {studies.size ? `, in ${studies.size} ${studies.size === 1 ? 'study' : 'studies'}` : ', in no study'}.
          The search found no concept for them, so they&apos;re linked to none.
        </p>
        <ul className="max-h-24 overflow-y-auto">
          {variables.map((t) => (
            <li key={t.variable.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono">{t.variable.label}</span>
              {t.study && <span className="text-muted-foreground">{t.study.label}</span>}
              {t.score !== undefined && <span className="text-muted-foreground">score {t.score}</span>}
            </li>
          ))}
        </ul>
      </dd>
    </dl>
  )
}

/** A concept × study pair: both, and the study's variables on the concept, each
 * linking to its dbGaP page. */
// a variable's links to concepts: why Dug made each (the words matched, where, how surely)
function EvidenceRows({ node, graph }: { node: KgNode; graph: KgGraph }) {
  const label = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id
  return variableEvidence(graph, node.id).map(({ concept, evidence }) => (
    <Fragment key={concept}>
      <dt className="text-muted-foreground">{label(concept)}</dt>
      <dd>
        {[...new Map(evidence.map((e) => [evidenceText(e), isWeak(e.confidence_tier)])).entries()].map(([text, weak]) => (
          // a weaker match than tier 1: muted
          <p key={text} className={weak ? 'text-muted-foreground' : ''}>
            {text}
          </p>
        ))}
      </dd>
    </Fragment>
  ))
}

// a node's own id or one merged into it (its releases)
const isOrMerged = (node: KgNode, id: string) => node.id === id || !!node.versions?.includes(id)

// the concept (as drawn: maybe merged) a text match's term found, by name
function conceptLabel(graph: KgGraph, id: string) {
  const drawn = graph.nodes.find((n) => n.id === id || n.grouped?.some((m) => m.id === id))
  return drawn?.label ?? termConcept(graph, id)?.name ?? id
}

// a variable found by its text (one row per concept whose term found it), or a study's variables that were
function TextRows({ node, graph }: { node: KgNode; graph: KgGraph }) {
  if (node.type === 'variable') {
    const texts = (graph.textMatches ?? []).filter((t) => isOrMerged(node, t.variable.id))
    return [...new Map(texts.map((t) => [t.concept, t])).values()].map((t) => (
      <Fragment key={t.concept ?? ''}>
        <dt className="text-muted-foreground">{t.concept ? conceptLabel(graph, t.concept) : 'By text'}</dt>
        <dd>{textMatchText(t)}</dd>
      </Fragment>
    ))
  }
  const texts = (graph.textMatches ?? []).filter((t) => t.study && isOrMerged(node, t.study.id))
  const labels = [...new Set(texts.map((t) => t.variable.label))]
  if (!labels.length) return null
  const words = textWords(graph).map((w) => `“${w}”`).join(', ') || 'the words'
  return (
    <>
      <dt className="text-muted-foreground">By text</dt>
      <dd>
        {labels.length === 1 ? '1 variable has' : `${labels.length} variables have`} {words} in{' '}
        {labels.length === 1 ? 'its' : 'their'} text, not linked to a concept:{' '}
        <span className="font-mono">{labels.join(', ')}</span>
      </dd>
    </>
  )
}

// the variables found by their text that a concept's term found (drawn or not)
function ConceptTextRows({ concept, graph }: { concept: KgNode; graph: KgGraph }) {
  const texts = textMatchesOf(graph, concept)
  const variables = [...new Map(texts.map((t) => [t.variable.id, t])).values()]
  if (!variables.length) return null
  const words = [...new Set(texts.flatMap((t) => (t.words ? [`“${t.words}”`] : [])))].join(', ') || 'the words'
  return (
    <>
      <dt className="text-muted-foreground">By text</dt>
      <dd>
        <p>
          {variables.length} {variables.length === 1 ? 'variable has' : 'variables have'} {words} in{' '}
          {variables.length === 1 ? 'its' : 'their'} text, not linked to {concept.label}:
        </p>
        <ul className="max-h-24 overflow-y-auto">
          {variables.map((t) => (
            <li key={t.variable.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono">{t.variable.label}</span>
              {t.study && <span className="text-muted-foreground">{t.study.label}</span>}
            </li>
          ))}
        </ul>
      </dd>
    </>
  )
}

// the studies found by their title only that a concept's words matched (drawn or not)
function TitleRows({ concept, graph }: { concept: KgNode; graph: KgGraph }) {
  const studies = titleMatchesOf(graph, concept)
  if (!studies.length) return null
  const words = titleWords(graph).map((w) => `“${w}”`).join(', ')
  return (
    <>
      <dt className="text-muted-foreground">By title</dt>
      <dd>
        <p>
          {studies.length} {studies.length === 1 ? 'study has' : 'studies have'} {words || 'the words'} in{' '}
          {studies.length === 1 ? 'its' : 'their'} title, no variables on it here:
        </p>
        <ul className="max-h-24 overflow-y-auto">
          {studies.map((s) => {
            const link = nodeLinks(s, graph).find((l) => !l.note)
            return (
              <li key={s.id} className="flex flex-wrap items-baseline gap-x-2">
                <span>{s.label}</span>
                {link ? <ExternalLink link={link} /> : <span className="font-mono">{s.id}</span>}
              </li>
            )
          })}
        </ul>
      </dd>
    </>
  )
}

// what a study's description mentions (Dug's study evidence), and the concepts it has variables
// on that it doesn't (notAbout); nothing where Dug doesn't say (e.g. find_cohort's studies)
function AboutRows({ study, graph }: { study: KgNode; graph: KgGraph }) {
  if (!study.about) return null
  const label = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id
  const not = notAbout(graph).filter((b) => b.study === study.id)
  return (
    <>
      {study.about.map((a) => (
        <Fragment key={a.concept}>
          <dt className="text-muted-foreground">{a.label}</dt>
          <dd>{aboutText(a)}</dd>
        </Fragment>
      ))}
      {not.length > 0 && (
        <>
          <dt className="text-muted-foreground">Not in its description</dt>
          <dd>{not.map((b) => label(b.concept)).join(', ')}: only its variables mention it</dd>
        </>
      )}
    </>
  )
}

function PairDetails({ concept, study, graph }: { concept: KgNode; study: KgNode; graph: KgGraph }) {
  const variables = pairVariables(graph, concept.id, study.id)
  const count = pairCount(dugCounts(graph)(concept.id, study.id), variables.length)
  // how many are tier 1, where Dug says (find_studies); which drawn ones are weaker
  const tier1 = dugCounts(graph, 'n_tier1')(concept.id, study.id)
  const edgeTo = (v: KgNode) => graph.edges.find((e) => e.source === v.id && e.target === concept.id)
  const weak = (v: KgNode) => {
    const e = edgeTo(v)
    return e && isWeak(tierOf(e)) ? e : undefined
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
      <dt className="text-muted-foreground">{TYPE_LABELS[concept.type]}</dt>
      <dd className="font-medium">{concept.label}</dd>
      <dt className="text-muted-foreground">Study</dt>
      <dd className="font-medium">{study.label}</dd>
      {isAbout(study, concept) !== undefined && (
        <>
          <dt className="text-muted-foreground">About</dt>
          <dd>
            {isAbout(study, concept)
              ? study.about
                  ?.filter((a) => a.concept === concept.id || concept.grouped?.some((c) => c.id === a.concept))
                  .map((a) => <p key={a.concept}>{aboutText(a)}</p>)
              : `Its description doesn't mention ${concept.label}: only its variables do`}
          </dd>
        </>
      )}
      <dt className="text-muted-foreground">Variables</dt>
      <dd>
        {count} on {concept.label}
        {tier1 !== undefined && tier1 <= count && (
          <span className="text-muted-foreground">
            , {tier1 === count ? 'all tier 1' : `${count - tier1} weaker than tier 1`}
          </span>
        )}
        {count > variables.length && <span className="text-muted-foreground"> · {variables.length} shown</span>}
      </dd>
      <dt />
      <dd className="flex max-h-24 flex-wrap gap-x-3 overflow-y-auto font-mono">
        {variables.map((v) => {
          // only a variable's own page; one without a dbGaP accession stays plain text
          const link = nodeLinks(v, graph).find((l) => !l.note)
          const name = link ? <ExternalLink link={{ ...link, label: v.label }} /> : <span>{v.label}</span>
          // a weaker match than tier 1: marked, its evidence on hover
          const w = weak(v)
          return (
            <span key={v.id} title={w && evidenceOf(w).map(evidenceText).join('\n')}>
              {name}
              {w && <span className="text-muted-foreground font-sans"> · weak</span>}
            </span>
          )
        })}
      </dd>
    </dl>
  )
}

// ---- relationships between concepts (explain_concept)

const PUBMED = 'https://pubmed.ncbi.nlm.nih.gov/'
const pubmed = (id: string) => (id.startsWith('PMID:') ? `${PUBMED}${id.slice(5)}/` : undefined)

// a statement: the sentence ("Albuterol treats asthma", "not" marked), and where it's from
function StatementItem({ s, graph }: { s: KgRelationStatement; graph: KgGraph }) {
  const name = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id
  const { source, level, publications, count } = statementSource(s)
  const more = count - publications.length
  return (
    <li>
      <span className="font-medium">{name(s.subject)}</span>{' '}
      {s.negated && <span className="font-semibold">not </span>}
      <em>{predicateWords(s.predicate)}</em> <span className="font-medium">{name(s.object)}</span>
      {(source || level || count > 0) && (
        <span className="text-muted-foreground flex flex-wrap gap-x-2">
          {[source, level].filter(Boolean).join(' · ')}
          {publications.map((p) => {
            const url = pubmed(p)
            return url ? (
              <a key={p} href={url} target="_blank" rel="noreferrer" className="font-mono underline-offset-2 hover:underline">
                {p}
              </a>
            ) : (
              <span key={p} className="font-mono">
                {p}
              </span>
            )
          })}
          {more > 0 && <span>+{more} more</span>}
        </span>
      )}
    </li>
  )
}

// what holds first, then what Dug says doesn't
const positiveFirst = (list: KgRelationStatement[]) => [...list.filter((s) => !s.negated), ...list.filter((s) => s.negated)]

/** The link between two concepts: every statement Dug made about them, either way. */
function LinkDetails({ a, b, graph }: { a: string; b: string; graph: KgGraph }) {
  const link = relationLink(graph, a, b)
  if (!link) return null
  return (
    <ul className="max-h-40 space-y-1 overflow-y-auto">
      {positiveFirst(link.statements).map((s, i) => (
        <StatementItem key={i} s={s} graph={graph} />
      ))}
    </ul>
  )
}

// a concept's relationships: for the one asked about, how many kinds and statements (Dug's totals); for
// a neighbour, its statements
function RelationRows({ concept, graph }: { concept: KgNode; graph: KgGraph }) {
  const groups = relationGroups(graph).filter((g) => g.concept === concept.id && !g.negated)
  if (groups.length) {
    const shown = groups.reduce((n, g) => n + g.statements.length, 0)
    const total = groups.reduce((n, g) => n + (g.total ?? g.statements.length), 0)
    return (
      <>
        <dt className="text-muted-foreground">Relationships</dt>
        <dd>
          {groups.length} kinds · {shown < total ? `${shown} of ${total}` : shown} statements shown
        </dd>
      </>
    )
  }
  const mine = relationLinks(graph).filter((l) => l.source === concept.id || l.target === concept.id)
  if (!mine.length) return null
  return (
    <>
      <dt className="text-muted-foreground">Relationships</dt>
      <dd>
        <ul className="max-h-32 space-y-1 overflow-y-auto">
          {positiveFirst(mine.flatMap((l) => l.statements)).map((s, i) => (
            <StatementItem key={i} s={s} graph={graph} />
          ))}
        </ul>
      </dd>
    </>
  )
}

// a concept's variables in BDC (Dug's n_variables), where no term already said it (TermRows' Match)
function VariableCountRow({ concept, graph }: { concept: KgNode; graph: KgGraph }) {
  const n = concept.attributes?.n_variables
  if (typeof n !== 'number' || concept.grouped || conceptFacts(graph, concept.id).length) return null
  return (
    <>
      <dt className="text-muted-foreground">Variables</dt>
      <dd className={n ? '' : 'text-muted-foreground'}>{n ? `${n} in BDC` : 'none in BDC'}</dd>
    </>
  )
}

export function FocusDetails({ focus, graph }: { focus: KgFocus | null; graph: KgGraph }) {
  const byId = (id: string) => graph.nodes.find((n) => n.id === id)
  if (focus && isPair(focus)) {
    const [concept, study] = [byId(focus.concept), byId(focus.study)]
    if (concept && study) return <PairDetails concept={concept} study={study} graph={graph} />
  }
  if (focus && isLink(focus)) return <LinkDetails a={focus.link[0]} b={focus.link[1]} graph={graph} />
  const id = focusedNode(focus)
  const node = id ? byId(id) : undefined
  if (node) return <NodeDetails node={node} graph={graph} />
  return <p className="text-muted-foreground">Click a node for details.</p>
}
