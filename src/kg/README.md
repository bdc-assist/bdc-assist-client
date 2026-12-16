# `src/kg`: knowledge graph views

Draws the knowledge graph BDC Assist returns with its answers: the Dug concepts an
answer is about, the study variables linked to them, and the studies those variables
belong to. Two views (a node-link graph and a Sankey "flow") plus plain helpers for
building your own UI (lists, tables, links).

It is self-contained so it can be lifted into another system:

- no framework: plain TypeScript and the DOM; React, Vue, Angular or plain HTML all
  call it the same way
- no imports from the rest of this app
- dependencies: [`cytoscape`](https://js.cytoscape.org) and
  [`d3-force`](https://github.com/d3/d3-force) (graph view), and
  [`d3-sankey`](https://github.com/d3/d3-sankey) (flow view)
- styling through CSS custom properties, so the host restyles it from its own CSS

Import from the folder (`index.ts`), never from its files: that's the public API, and
lint (`no-restricted-imports` in `.oxlintrc.json`) holds the app to it. Two exceptions
reach in: `scripts/fixtures.ts` (Node runs it, and needs `.ts` file extensions, which
`index.ts`'s imports don't have) and the `design/` pages (they try out internals).
Inside, `model/` is the graph as data (plain TypeScript, no DOM: merging, grouping,
what's shared, what a focus lights up, lists, links) and `views/` draws it (Cytoscape,
SVG). `test-fixtures.ts` and `fixtures/` are for the tests.

The demo client's wrapper, [`components/bdc/knowledge-graph/`](../components/bdc/knowledge-graph/index.tsx),
is a working example of everything below (React, but only as glue).

## The data

The API sends the agent's knowledge graphs as `kg`: in the `sources` event of
`POST /chat/stream` (as soon as the agent is done), in its `done` event, and in
`POST /chat`. It's a list, one graph per tool call, attached by the Dug interceptor
(`examples/bdc/interceptors.py` in [bdc-assist](https://github.com/bdc-assist/bdc-assist)):

```ts
type KgWireEntry = {
  tool: string; args?: object; label?: string
  seeds?: string[]       // ids of the nodes the call asked about (none for searches)
  attributes?: object    // the graph's own: Dug's total, terms, warnings, …
  nodes: { id: string; name?: string; type?: string; category?: string; description?: string; attributes?: object }[]
  edges: { subject: string; object: string; predicate?: string; attributes?: object }[]
}
```

`attributes` are Dug's own fields under Dug's names (the kg contract in bdc-assist's README):
a study's `n_variables`, `about_concept`, `link`; a variable's `relevance_score`; an edge's
`via` (how Dug found it: `study_mentions`, `title_match`, `text_match`), evidence (tier, score),
`negated`, and an inter-concept statement's source, level and publications. See
[DESIGN.md](DESIGN.md) §1 for what each kind of edge means.

`fromKgList(kg)` (`model/wire.ts`) merges them into the one graph the views draw, or `null`
when there are no nodes. A node's role is its `type` (anything but
`variable` or `study` is a concept), and a concept's `category` is kept as its `concept_type`. One
edge per pair keeps everything each call said about it as `statements`, also through
`collapseVersions`:

```ts
type KgGraph = {
  nodes: KgNode[]; edges: KgEdge[]
  calls?: KgCall[]               // the calls: { tool, label, args, attributes } (Dug's totals, terms, warnings)
  titleOnly?: KgTitleMatch[]     // after drawnGraph: studies found by their title only, drawn or not
  textMatches?: KgTextMatch[]    // after drawnGraph: variables found by their text, drawn or not
}

type KgNode = {
  id: string                       // concept CURIE, dbGaP variable or study accession (with version)
  label: string
  type: 'concept' | 'variable' | 'study' | 'words'  // words: made by drawnGraph (below), never sent
  concept_type?: string            // concepts: Dug's biolink category, verbatim
  seed?: true                      // a call asked about it (any call's `seeds`): what the user asked about
  description?: string             // Dug's, verbatim
  grouped?: KgNode[]               // after groupSynonyms or termNodes: the concepts merged into this node
  versions?: string[]              // after collapseVersions: the versioned ids merged into this node
  asked?: { words: string; closest?: true }  // after drawnGraph: the words that found a concept, when not its name
  about?: KgAbout[]                // after drawnGraph: the concepts a study's description mentions
  attributes?: Record<string, unknown>  // Dug's other fields
}

type KgEdge = {
  source: string; target: string
  predicates?: string[]           // concept → concept: the predicates that hold (not negated)
  statements?: { predicate?: string; attributes?: Record<string, unknown> }[]  // everything said, with `via`, `negated`, evidence
}
// variable → concept (a mention, or a text match), variable → study, study → concept (its
// description or title), concept → concept with Dug's predicates (a pair can be related more than
// one way, e.g. "ameliorates condition" and "applied to treat")
```

## Quick start

```ts
import { fromKgList, mountGraph } from './kg'

const graph = fromKgList(doneEvent.kg)
if (graph) {
  const view = mountGraph(document.querySelector('#kg')!, graph, {
    onFocus: (focus) => showDetails(focus),  // your UI
  })
  // later: view.update(otherGraph), view.destroy()
}
```

The container needs a size (e.g. `height: 18rem`). Swap `mountGraph` for `mountFlow`
to get the Sankey view; both have the same interface.

## Views

Both views take the same options and return the same interface (`views/view.ts`), so a host
can switch between them without caring which one is showing.

```ts
type KgViewOptions = {
  // how it's drawn (DrawOptions, model/drawn.ts; drawnGraph applies the same)
  collapseVersions?: boolean  // merge a study's or variable's dbGaP releases into one node (default true)
  groupSynonyms?: boolean     // merge concepts with exactly the same neighbours, e.g. synonyms (default true)
  sharedOnly?: boolean        // only studies with variables on two or more seeds (default false)
  titleMatches?: boolean      // draw the studies found by their title only (default true; always listed)
  textMatches?: boolean | 'closest'  // draw the variables found by their text (default 'closest': for a term Dug closest-matched, and those linked to no concept, off a words node)
  onFocus?: (focus: KgFocus | null) => void  // the user picked something; null: clicked the background
}

type KgView = {
  update(graph, options?)  // draw another graph, or the same with other options
  setOptions(options)      // change options for the current graph
  focus(focus | null)      // show a focus picked elsewhere (another view, your list); doesn't call onFocus
  resize()                 // after the container changed size, e.g. was hidden and shown
  refreshStyle()           // re-read the --kg-* colours, e.g. after a theme change
  image({ background? })   // Promise<KgImage>: the whole drawing as a PNG (default on white)
  destroy()
}

type KgImage = { src: string; width: number; height: number } // a data: URL; size in CSS pixels, drawn at 2x
```

**Images.** `image()` draws the whole graph, not just what's zoomed into view, with a
margin. For a graph that isn't on screen, or in other colours than the page's (e.g. light
for an email while the page is dark), `renderImage(graph, view, options)` (`views/image.ts`)
draws it as `'force'`, `'radial'` or `'flow'` into a container of its own off screen, takes
the image, and removes it. It takes the views' options plus `width` and `height` (the box
it lays out in, default 800 × 500) and `background`. Its colours are the `--kg-*`
properties set on `document.body` or above, else the defaults (light). Force lays out as it
would on screen; pass a copy of the on-screen view's `forcePositions` to keep its layout.

**Focus.** What the user picked, the same in every view:

```ts
type KgFocus = { node: string } | { concept: string; study: string } | { link: [string, string] }
```

A node (concept, study or variable), a concept × study pair: "what does this study
have on this concept?" (a band in the flow view), or the relationship link between two concepts
(`focusedNode(focus)` gives a node focus's id, `isPair` and `isLink` tell the others apart). The view highlights what it connects
(see `focusConnections`) and fades the rest. To keep several views and your own UI in
step, keep one focus in the host: on any view's `onFocus`, store it and call `focus()`
on the others. A redraw (`setOptions` with other grouping or `sharedOnly`) keeps the
focus where it can: on what it was merged into, or split into (`carryFocus`). When that
moves or drops it, the view calls `onFocus`. `update()` with another graph clears it.

### `mountGraph(container, graph, options)` (`views/graph.ts`)

A node-link graph (Cytoscape). Concepts, variables and studies are drawn as distinct
shapes and colours; concept → concept
links are a light tint of the concept colour, with arrowheads at each statement's object (one link
per pair for what holds, a dashed one with a slash for what Dug says doesn't; the focus's links
show their predicates; clicking one focuses it); the focused node gets an outline ring. Thin dashed
links mark a study not about a concept it has variables on (grey, with a slash), a title match
(study colour) and a text match (concept colour); text matches linked to no concept hang off a
**words node** for the words they were found by (a hollow circle with a dashed concept-colour outline,
“inhaler” / 3 variables; `wordsNodes`); with variables, weaker evidence is dashed
(tier 2) or dotted (tier 3). [DESIGN.md](DESIGN.md) §4 has the whole grammar.
Seeds (what was asked about), of any type, get a wide `--kg-halo` halo and a label
highlighted in the same colour; studies (or variables) connecting two or more seeds
(shared) get a narrow one.

Extra options:

| Option | |
|---|---|
| `layout` | `'force'` (default: force-directed, turned wide; separate pieces packed side by side), `'radial'` (the seeds in the middle, or the concepts when there are none; variables around, studies outside; separate pieces side by side, each round its own centre: Force's start, no longer offered as a view by `viewChoices`). Both are a `KgLayout` |
| `variables` | `false` (default): one link per concept and study, mid-blue, as wide as its variables on one fixed log scale for every graph (`bandWidth`: 1.5px for 1, 12px for 1000 and more; Dug's count where it gives one, not just those drawn). Clicking a link focuses its concept × study pair. `true`: each variable |
| `zoomGestures` | `false` (default: the wheel scrolls the page), `'modifier'` (Ctrl/⌘ + wheel zooms; trackpad pinch counts), `true` (the wheel always zooms). Use `'modifier'` where a page scrolls around the graph |
| `onZoomHint` | `'modifier'` mode: called when the wheel turns over the graph without Ctrl/⌘, so you can say how to zoom |
| `forcePositions` | a `Map` where Force keeps its node positions. Give two views of the same graph (inline and maximized) the same empty `Map`, and the second shows the first's layout, drags included. It's for one graph: give `update()` a new `Map` with a new graph |

Extra methods: `zoomBy(factor)` and `fit()`, for your own zoom buttons, and
`restorePositions()`, to show what another view sharing `forcePositions` moved. Hovering a
node shows its full label as the browser's tooltip.

### `mountFlow(container, graph, options)` (`views/flow.ts`)

A Sankey diagram (d3-sankey layout, plain SVG): concepts on the left, studies on the
right, each concept → study band as wide as the study's variables on that concept (the same
scale as the graph's links). A study not about the concept gets a dashed line with a slash
along its band; title and text matches aren't drawn.
As in the graph view, seeds get a wide halo round their bar and a highlighted label,
shared studies a narrow halo, and the focus a ring. Clicking a band focuses its concept × study pair. Variables aren't drawn, but a
variable focus highlights its band. It lays out for the container's size, so call
`resize()` (or use a `ResizeObserver`) when that changes.

## Colours

Set these on the container or any ancestor; any CSS colour works (including
`oklch()` and `var()`). Unset ones use the defaults. The defaults, and the amounts the
marks mix and fade by, are all in `views/marks.ts`.

| Property | Default | Used for |
|---|---|---|
| `--kg-concept` | `#d97706` | concepts and text-match links; mixed into the background for concept → concept links |
| `--kg-variable` | `#1e40af` | variables; use a lighter blue on dark backgrounds (the app uses `#93c5fd`) |
| `--kg-band` | `#5983d6` | bundles of variables: node-link's concept–study links, Flow's bands (translucent) |
| `--kg-study` | `#059669` | studies and title-match links |
| `--kg-edge` | `#cbd5e1` | graph edges |
| `--kg-label` | `#475569` | labels and not-about links |
| `--kg-selected` | `#0f172a` | the outline ring around the focused node |
| `--kg-halo` | `#fde047` | the halo of seeds (wide) and shared nodes (narrow), and seeds' highlighted labels (graph view) |
| `--kg-halo-opacity` | `0.45` | a number, not a colour: the opacity of the halos and the seeds' label highlight, whose text turns black or white to read on it. Lower it on dark backgrounds |

For your own legend or list, `KG_CSS` gives the views' marks as CSS values that follow
these properties: `concept`, `study`, `label`,
`selected`, `variable`, `edge`, `relation` (concept → concept links), `band` and `flowBand` (bundles in
node-link and Flow), `halo` (at its opacity: seeds' highlighted labels, shared swatches' rings), and the
opacities `faded` and `listFaded`. `drawnLines(graph, bundled)` says which kinds of line (`KG_LINES`:
relation, negated, not-about, title-match, text-match, tier2, tier3) the graph view draws, so a legend
lists only those.

## Helpers for your own UI

Everything else `index.ts` exports: plain functions and constants. Give the ones that take
a graph `drawnGraph(graph, options)`, with the options the views get, so ids match what
the views draw.

| Function | File | |
|---|---|---|
| `fromKgList(kg)`, `kgParts(kg)` | `model/wire.ts` | the API's per-call graphs merged into one; each call's graph on its own, labelled in the user's terms |
| `drawnGraph(graph, options)` | `model/drawn.ts` | the graph as the views draw it with these `DrawOptions`, same defaults: what isn't drawn left out (`withoutExtras`: study-mention edges, negated ones but between concepts; title and text matches unless `titleMatches` / `textMatches`, listed as `titleOnly` / `textMatches`; text matches linked to no concept drawn off a words node), then `collapseVersions` merges a study's or variable's dbGaP releases (`phs000007.v34.p15` + `.v31.p12` → `phs000007`, with `versions`), then `groupSynonyms` merges concepts with exactly the same neighbours (some variables), e.g. a search's synonyms, into "first + N more" (with `grouped`; never seeds), then `sharedOnly` keeps what two or more seeds share |
| `studyList(graph)`, `conceptList(graph)` | `model/list.ts` | studies → concepts → variables, shared studies first: for a list or table view, or a text alternative to the graph; for a graph without variables, where that's empty, its concepts, the ones asked about first |
| `nodeLinks(node, graph)` | `model/links.ts` | pages for a node: dbGaP study (the server's `link`, else built) and variable pages (one per release; a variable without an accession gets its study, with a `note`); concepts by CURIE prefix (MONDO, EFO, UMLS, GTOPDB, otherwise bioregistry.io), marked "(login)" where an account is needed |
| `focusConnections(graph, focus)`, `pairVariables(graph, concept, study)` | `model/focus.ts` | what a focus lights up; a pair's variables |
| `edgeId(source, target)` | `model/types.ts` | an edge's id as the views and `focusConnections` give it (`"source->target"`) |
| `bridges(graph)` | `model/bridges.ts` | the nodes connecting two or more seeds (other concepts, e.g. synonyms, don't count): "shared" |
| `bundles(graph)` | `model/bundle.ts` | one `{ concept, study, variables }` per concept and study (a variable without a study is in none): what Flow's bands and node-link's links draw, for your own chart |
| `viewChoices(graph)` | `views/view.ts` | which views suit the graph (`views`: `true` or why not, for each of `KG_VIEWS`) and the `default` (Force so far); work it out before `sharedOnly` |
| `isLayout(view)` | `views/view.ts` | whether a view (`KgViewName`) is one of `mountGraph`'s layouts, rather than Flow or a list |
| `dugTotal`, `dugCounts`, `pairCount`, `variablesShown` | `model/counts.ts` | Dug's counts where it gives them: "5 of 99 studies", a pair's "124 variables (3 shown)" |
| `isSample` | `model/counts.ts` | whether the graph shows only some of what Dug found (a call's total is more than the graph has of its type): a "4+ studies" |
| `graphTerms`, `termsOf`, `termConcept`, `askedText`, `matchText`, `isClosest` | `model/terms.ts` | what was asked about as Dug resolved it: each term's concepts and how they matched |
| `studyAbout`, `isAbout`, `notAbout`, `aboutText` | `model/about.ts` | what a study's description mentions; the bundles whose study isn't about their concept |
| `evidenceOf`, `tierOf`, `isWeak`, `evidenceText`, `variableEvidence` | `model/evidence.ts` | why Dug links a variable to a concept |
| `titleOnly`, `titleWords`, `titleMatchesOf`, `onlyTitles`, `drawnNode` | `model/titles.ts` | studies found by their title only; the drawn node for an id (merged releases too) |
| `textMatchList`, `textMatchesOf`, `textWords`, `textMatchText`, `textLinks`, `textsOnByDefault` | `model/texts.ts` | variables found by their text, not by a concept; `textsOnByDefault`: what the Text matches toggle starts as (some on a closest-match term, or linked to no concept) |
| `wordsNodes`, `wordsId`, `wordsVariables`, `onlyTexts` | `model/texts.ts` | text matches linked to no concept: one node per words matched (`withoutExtras` adds them), its id, its variables; nothing drawn but text matches |
| `relationLinks`, `relationLink`, `relationGroups`, `sentence`, `statementSource`, `predicateWords` | `model/relations.ts` | relationships between concepts per pair, as sentences with their sources; grouped by predicate and direction for a list |
| `KG_CSS`, `drawnLines` | `views/marks.ts`, `views/elements.ts` | the views' colours as CSS, and the kinds of line drawn (see Colours) |

## Things to know

- **Give the container a size, and don't position it with `position: absolute`.**
  Cytoscape adds `position: relative` to its container from an unlayered style sheet,
  which wins over layered CSS such as Tailwind's utilities. Size it with a height
  inside a positioned wrapper instead.
- **Hidden containers:** a view mounted in a hidden container lays out for a fallback
  size; call `resize()` once it's shown.
- **Variable IDs that aren't `phv` accessions** (e.g. `phs003708_MHASTH.v1.p1`, study +
  variable name): dbGaP lists only a few variables for some studies, so Dug takes their
  data dictionary from PIC-SURE, and there's no dbGaP variable page. `nodeLinks` gives
  their study's page instead, with `note: NO_VARIABLE_ACCESSION` ("No dbGaP variable
  accession available") so you can say why.
- **The force layout is stable:** the same graph always gets the same layout (it
  starts from the radial one, d3-force is deterministic, and it's turned wide; separate
  pieces are packed side by side). Where every node
  already has a place, nothing moves: dragged nodes stay, and `sharedOnly` turned on
  only hides some. A redraw that brings in new nodes lays out afresh. Give a second
  view (e.g. maximized) the same `forcePositions` to show the first one's drags too.
