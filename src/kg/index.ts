// The public API: what a host imports (from this folder, never its files). model/ is the
// graph as data (plain TypeScript, no DOM); views/ draws it. See README.md. Everything
// else is internal: exported from its own file for the views and tests, not for hosts.

// the data: the API's `kg`, and the graph it's made into
export {
  fromKgList,
  kgParts,
  type KgPart,
  type KgWireEdge,
  type KgWireEntry,
  type KgWireNode,
} from './model/wire'
export {
  type KgEdge,
  type KgGraph,
  type KgAbout,
  type KgTextMatch,
  type KgTitleMatch,
  type KgAsked,
  type KgNode,
  type KgNodeType,
} from './model/types'

// the views
export type { KgImage, KgView, KgViewOptions } from './views/view'
export { renderImage, type RenderImageOptions } from './views/image' // a graph as a PNG, drawn off screen
export { mountGraph, type GraphOptions, type GraphView } from './views/graph'
export { mountFlow, type FlowOptions, type FlowView } from './views/flow'
export { KG_CSS } from './views/marks' // their colours as CSS, for your legend or list
export { drawnLines, KG_LINES, type KgLine } from './views/elements' // the kinds of line drawn, for your legend

// which views suit a graph
export { isLayout, KG_VIEWS, viewChoices, type KgLayout, type KgViewChoices, type KgViewName } from './views/view'

// what's picked, the same in every view
export {
  focusConnections,
  focusedNode,
  isLink,
  isPair,
  pairVariables,
  sameFocus,
  type Connections,
  type KgFocus,
} from './model/focus'
export { edgeId } from './model/types' // the ids of focusConnections' edges

// for your own UI: give these drawnGraph's graph, so ids match what the views draw
export { drawnGraph, withoutExtras, type DrawOptions } from './model/drawn'
export { conceptList, studyList, type ListConceptGroup, type ListStudy, type ListVariable } from './model/list'
export { nodeLinks, NO_VARIABLE_ACCESSION, type KgLink } from './model/links'
export { bridges } from './model/bridges'
export { bundles, type Bundle } from './model/bundle'
export { drawnNode, onlyTitles, titleMatchesOf, titleOnly, titleWords } from './model/titles' // studies found by their title
export {
  closestConcept,
  onlyTexts,
  textsOnByDefault,
  wordsId,
  wordsNodes,
  wordsVariables,
  textLinks,
  textMatchesOf,
  textMatchList,
  textMatchText,
  textWords,
  type TextLink,
} from './model/texts' // variables found by their text, not a concept
export { aboutText, isAbout, notAbout, studyAbout } from './model/about' // what a study's description mentions
export {
  evidenceOf,
  evidenceText,
  isWeak,
  tierOf,
  variableEvidence,
  type KgEvidence,
} from './model/evidence' // why Dug links a variable to a concept
export {
  askedText,
  graphTerms,
  isClosest,
  matchText,
  termConcept,
  termNodes,
  termsOf,
  type KgMatch,
  type KgTerm,
  type KgTermConcept,
} from './model/terms' // what was asked about, as Dug resolved it
export { dugCounts, dugTotal, isSample, pairCount, variablesShown } from './model/counts' // Dug's counts, where it gives them
export {
  predicateWords,
  relationGroups,
  relationLink,
  relationLinks,
  sentence,
  statementSource,
  type KgRelationStatement,
  type RelationGroup,
  type RelationLink,
} from './model/relations' // relationships between concepts (explain_concept)
