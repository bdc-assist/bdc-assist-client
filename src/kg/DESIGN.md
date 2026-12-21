# `src/kg` design: shapes, views, visual grammar

How the knowledge graph views should behave, as agreed so far. [README.md](README.md)
documents the API as it is; this file is the target it moves towards. Items marked
**(planned)** don't exist yet; **(open)** still needs a decision.

## 1. What the data guarantees

Three node types, as sent; the views add a fourth, the **words** node (below and §3), for words a search
resolved to no concept. An edge carries what Dug states about it, its **statements** (`KgEdge.statements`): each
with `via`, how Dug found it, and Dug's own fields as `attributes` (evidence, score, source…),
passed through verbatim by the server.

| Edge | `via` | Means | Stated by |
|---|---|---|---|
| variable → concept | (none: a mention) | Dug links the variable to the concept, with evidence (tier, score) | find_studies, find_cohort, find_variables, get_variable |
| variable → concept | `text_match` | the term's words are in the variable's text; **not** a concept link. The server links it to the concept the query itself resolved to; when the query resolved to none (with `concepts=` too, or split into several terms) it sends the variable with `attributes.text_match` and no such edge | find_variables (with a query) |
| variable → study | | the variable's study | all but explain_concept |
| study → concept | `study_mentions` | the study's description mentions the concept (`study_evidence`) | find_studies |
| study → concept | `title_match` | the term's words are in the study's title; it may have no variables | find_studies (with a query) |
| concept → concept | | an **inter-concept link**: statements with subject, object, predicate, `negated`, source, level, publications | explain_concept |

**Counting.** A concept's variables, bundles, "shared" and the List count **variable mentions
only**: never text matches, study links or relations. So a bundle still stands for variables
Dug linked to both ends.

**Samples.** Each call gives a sample (find_studies: 5 of `total` studies, each with a few of
its `n_variables`). Counts and widths use Dug's numbers where it gives them, else the drawn
variables, and say "shown of total" ("124 on asthma · 3 shown", "5 of 99 studies"):
model/counts.ts.

**Terms.** Dug resolves each term the user asked about to one or more concepts (`calls[].attributes`);
a term's concepts are drawn as one node, labelled with the concept and, when they differ, the
user's words (model/terms.ts). Group splits it back.

**Collapsing paths.** Any path through variables can be drawn as one link between its
ends (concept–study, concept–concept): it summarises edges Dug stated, so it isn't
inference. The rules:

- it's a count, "N variables", and never carries a predicate
- it's drawn in the bundle style (§4), never like an inter-concept link
- it opens up to the variables it stands for (the focus shows them)
- counts are taken on the graph as drawn: after version merging, one per variable even
  when several calls returned it

Whether a view shows a particular collapse is a design choice, not a correctness one.

## 2. Shape model

A graph's shape is **what it contains**, not which tool made it:

```ts
type KgShape = {
  seeds: number               // nodes a call asked about
  variables: boolean
  studies: boolean
  interConceptLinks: boolean  // concept → concept edges, with Dug's predicates
}
```

Computed on the graph being shown (the source picked, grouped or not), **before**
"Shared only", so the filter never changes which views are offered.

| Typical shape | From | seeds | variables | studies | inter-concept links |
|---|---|---|---|---|---|
| Concept → variable → study | find_studies, find_variables, find_cohort (concepts as seeds) | 1+ concepts | ✓ | ✓ | |
| Variable → its study and concepts | get_variable | 1 variable | ✓ | ✓ | |
| Concept star | explain_concept | 1 | | | ✓ |
| Mixed | several calls in "All results" | any | any | any | any |

`viewChoices(graph) → { views: Record<View, true | reason>, default: View }`
(views/view.ts, from `shapeOf` in model/shape.ts) turns a shape into the views on offer.
`default` stays in the result, though it's Force for every shape so far: a new shape
may want another.

## 3. Views

| View | Needs | Shows | Leaves out |
|---|---|---|---|
| Force | — | everything: concepts and studies joined by bundles, or individual variables with Variables on | — |
| Flow | studies, with variables on concepts | concept → study bands, width = variable count; not-about marks | inter-concept links, title and text matches (a note says how many) |
| List | — | studies → concepts → variables, then title matches and text matches; no studies (a star): relationships by Dug's predicate and direction ("treats asthma · 3 of 11"), negated last | — |

**Radial** was retired as a view (2026-12-12): with Force the default for every shape it added
little. `arrangeRadial` stays as Force's start, and as a `mountGraph` layout; a saved Radial pick
falls back to Force.

Matrix (studies × concepts) was built and then parked: with the data we have it added
little over Flow and List (see Parked below).

Columns (concepts | variables | studies) has been dropped (step 6). Force can show
individual variables.

**Variables without a study:** Dug gives every variable its study, so a variable without
one (which shouldn't happen) is left out of List, Flow and bundles; with Variables on,
node-link still draws it. Nothing is inferred.

Unavailable views stay in the picker, greyed out, with the reason as their native
tooltip (`title`; some browsers don't show it on an `<option>`): "Needs a concept that
was asked about", "Needs studies", "Needs variables on concepts".

**Default view:** Force, for every shape. It's always available, and it's the only
node-link view that shows everything in a mixed graph. The user's pick carries over
when switching "Show", as long as it's available there.

**Force must be stable** before it becomes the default. The same graph should always
look the same: inline, in the maximized dialog, and after a reload. How (`arrangeForce`
in views/graph.ts):

- it starts from the radial arrangement (seeds in the middle) in a fixed box, not the container's, and
  runs d3-force from there (views/force.ts). d3-force is deterministic (its own fixed random
  generator), so the same start gives the same result, and seeds tend to stay central
- each piece is settled on its own and turned wide (not to the container's shape, so
  it doesn't matter which view lays it out), then the pieces are packed side by side,
  in the radial arrangement's order, a fixed gap apart. Settled together they'd drift apart: nothing
  links them
- if every node already has a place, nothing moves: Shared only turned on (it only
  hides nodes), drags, and maximizing (inline and maximized share their positions,
  `forcePositions`, and the focus). Anything that brings in new nodes (Group or Shared only turned
  off) lays out afresh, so the picture can jump and drags are lost. Kept simple on
  purpose; if the jumps bother, start from the current positions instead, with new
  nodes placed around their known neighbours
- d3-force replaced fcose (2026-10-15), compared side by side with Cola and ELK stress
  on the fixtures in `design/force-layouts.html` (dev server). ELK stress looked best
  but took over 2 s on the largest graph, against about 100 ms; d3-force came next. Its
  settings are the page's defaults
- d3-force isn't a Cytoscape layout: `settle` takes positions and links and returns
  positions, which are set on the nodes

**Mixed graphs:** every view that's available shows the part it can, without a note
on what it leaves out (the notes were dropped 2026-10-15). Only Force shows inter-concept
links.

### Collapsed links in node-link

Force draws bundles by default: one link per concept and study, instead of
the variables between them.

- **Toggle:** a "Variables" checkbox, off by default, next to Group. Turning it on draws
  individual variables as now. The setting is shared between the inline panel and the
  tool view.
- **Clicking a bundle** focuses the concept × study pair, the same as a Flow band, and the details list its variables. A bundle doesn't expand in place:
  that would add nodes and move the layout. The toggle is how you see all variables.
- **Not drawn by default:** halos on shared *variables*. Shared studies keep their halo. The legend follows the toggle, and the
  view: it lists only what the view draws, as the view draws it: variables are a band
  swatch in Flow and with bundles. Each entry is a swatch and a name, with what it
  means in a tooltip. "Queried" (a highlighted label) stands for the seeds, and its
  tooltip covers the shared halo too. The kinds of line besides plain links and bundles
  (relationship, doesn't hold, not in description, title match, text match, weaker and
  weakest match) are listed when the view draws them (`drawnLines`); a words node gets a "Words"
  entry in the node-link graph.
- **Highlighting** is computed on the full graph and mapped to bundles: a concept
  lights up its bundles and their studies, and a study lights up its bundles and their
  concepts. It matches the other views.
- **Stability:** switching adds or removes nodes, so Force lays out afresh (§2's simple
  rule); concepts and studies don't keep their places.
- **Code:** `bundles` (model/bundle.ts), shared with Flow, turns variable paths into bundle
  edges listing their variables (`toElements(graph, true)`; `variables` option). A bundle edge is drawn in the bundle style (mid-blue,
  width = count, §4), so it's never confused with an edge from Dug.

### What Dug found besides variables

Decided in the 2026-12 design revisit, for the server's new attributes:

- **About / not about** (model/about.ts): a study whose description (`study_evidence`) doesn't
  mention a concept it has variables on gets its own **not-about** link beside the bundle (§4),
  in both node-link modes; Flow draws it along the band's centre. "About" itself is unmarked;
  details say "Its description mentions “asthma” (exact)", the List tags the exception "not in
  its description". Cohort studies carry no evidence: unknown, unmarked.
- **Title matches** (model/titles.ts): studies found only by the words in their title. Drawn by
  default with thin dashed study-colour links, behind a "Title matches" toggle; always in the List
  and the concept's details. Flow notes them ("6 more studies with “asthma” in their title"). A
  query that matched no concept draws them alone, with a line saying so.
- **Text matches** (model/texts.ts): variables with the term's words in their text, not linked to
  a concept. Drawn off the term's concept with thin dashed concept-colour links (bundled: one per
  study), behind a "Text matches" toggle, on by default only for a term Dug closest-matched; always
  in the List. Never in bundles, counts or Flow.
- **Text matches linked to no concept** (decided 2026-12-15): the query resolved to no concept, so
  there's nothing to draw them off. They're drawn off one **words node** per words matched
  (`wordsNodes`: Dug's `fts_terms`, e.g. “inhaler”), on by default: bundled, a dashed text-match link
  from it to each study; with Variables, from each variable to it (and a plain one to its study);
  with no study, the node on its own. It stands for the words, not a concept: Dug says each variable
  was found by them, so nothing is inferred. It's a term that resolved to nothing, as a concept node
  labelled "≈ words" is one that resolved to a concept (B). Not used for text matches that do have a
  concept: those stay off it (a separate term node was rejected 2026-12-13), nor a grouped variable
  node per study (rejected: it doesn't say why they're there). The List groups text matches by words;
  with nothing else, a line says "No concept matched “inhaler”; 3 variables have the words in their
  text" (onlyTexts). design/text-matches.html shows each case.
- **Evidence** (model/evidence.ts): every variable–concept link's evidence in the details; with
  Variables on, a link weaker than tier 1 is dashed (tier 2) or dotted (tier 3 or weaker). Bundles
  aren't marked.
- **Relationships** (model/relations.ts, explain_concept): per pair one link for the statements
  that hold and one for those Dug says don't; arrowheads at each statement's object; the focused
  node's links show their predicates. Clicking a link focuses it (§5) and the details give its
  statements as sentences with source, level and publications.

### The graph's line (decided 2026-12-16)

The line under the graph card's name in the thread, also the tool view's header (the host's
`headerLine`, src/lib/kg-notes.ts; design/header-lines.html compares it with the other options for
every case). It says **what was searched and how well it went**, measured in concepts and studies, by
one rule for every tool: *searched*: *X type, Y type*.

- **Searched:** each term Dug resolved, in the user's words ("COPD", not its concepts' names; a closest
  match "Epinephrine (≈ “asthma inhaler”)"); then the seeds no term covers (explain_concept's concept,
  get_variable's variable); then words that matched only titles or text, quoted (“inhaler”). Taken
  from the graph as sent, not as drawn: a concept asked about is named even when nothing of it is drawn.
- **Found:** the nodes that weren't searched, by type: concepts and studies whenever there are any;
  variables only when there's neither, or when Dug gives their total.
- **Numbers:** Dug's total for that type where it gives one (dugTotal), else what's drawn, with "+"
  when the graph is a sample (isSample): "body mass index: 4+ studies, 195 variables".
- **Matches** are never counted in, only noted after ("asthma: 99 studies · also 6 by title"); with
  nothing else they're the result ("“inhaler”: 3 variables by text").
- It follows Grouped only, not the panel's other toggles (it's also on the closed card). Shared
  studies are left out: they're counted from the sample, not by Dug.

Replaced the count of everything drawn ("Epinephrine · 1 concept · 6 of 64 variables · 4 studies"),
which counted title and text matches, so its "of N" could put them over a total that leaves them out.

Open (revisit):
- find_studies with two terms ("asthma, COPD: 128 studies": either) and find_cohort ("asthma, COPD:
  3 studies": both) read alike. The graph doesn't say either or both; the server's label does (a
  separator from the call, or the label in a tooltip).
- Totals aren't uniform: one type for one call (dugTotal); explain_concept has only totals per kind of
  relationship (used only for the "+"); several calls have no single total. The clean fix: each call
  sends a total per node type it can count (server).
- find_variables gives no study count, so its studies are always a "+" sample (§7).
- A concept searched with nothing drawn (COPD in a two-term find_studies, whose only links are study
  mentions) is named in the line but not in the graph: should a seed always be drawn, alone?
- The searched names need Dug's terms (optional): without them, concept names and no "≈".
- Shared studies could come back as "· N with both" if Dug counts them.
- The email's caption still counts as before ("2 studies, 3 of 64 variables (Epinephrine); also …").
- How each term of a multi-term find_studies did needs Dug's study count per term (§7).

### Parked (revisit later)

- **Seed-combination chart (UpSet-style), for 2+ seeds:** one bar per combination of
  seeds, giving how many studies cover exactly that combination ("asthma and COPD: 5").
  This is what "shared" approximates.
- **Clickable relationship types:** a List heading ("treats asthma") highlighting all its
  concepts; needs a focus that is a set of nodes.
- **Predicate sectors:** a radial layout for a concept star, with neighbours grouped around the
  seed by predicate. It's the node-link version of the List grouped by predicate.
- **Matrix** (built, then parked 2026-10-15: little benefit over Flow and List with the
  data we have; worth another look with many studies per answer). The design:
  - Rows are studies; columns are concepts, seeds first.
  - Seed columns get the seed marks (§4).
  - Each cell is a circle whose **area** shows the variable count, with the largest
    filling the cell. It's solid mid-blue (the bundle colour). The count appears only
    in the native tooltip: "asthma × phs000001: 7 variables".
  - Rows are sorted by how many seeds they cover, then by total variables, so shared
    studies come first. Shared rows get the halo on their header.
  - Clicking a cell focuses that concept × study pair; clicking a header focuses that
    study or concept.
  - Concepts with no variables (e.g. from explain_concept) aren't drawn and get a
    "not shown" note.

## 4. Visual grammar

Mock-ups of everything here, drawn with the app's Cytoscape:
`design/seed-shared-marks.html` (run the dev server and open `/design/seed-shared-marks.html`).

Encodings come in four layers, and each channel belongs to exactly one layer, so the
marks on one node never compete:

| Layer | Facts | Channels |
|---|---|---|
| Intrinsic: category | type; real or summary | hue, shape, fill (solid, tinted), line colour |
| Intrinsic: amount | variable count | size or width |
| Context: query | seed, shared | halo (wide or narrow), highlighted label |
| Context: interaction | focus, faded | outline ring, opacity |

Each meaning gets one encoding, and each encoding means one thing in every view.

| Layer | Encoding | Means | Where |
|---|---|---|---|
| Category | Amber `--kg-concept`, circle | concept | all |
| Category | Green `--kg-study`, rounded square | study | all |
| Category | Blue `--kg-variable`, small circle | variable | node-link with Variables on, List |
| Category | Mid-blue `--kg-band` | a bundle: a summary of variables | Flow bands, node-link bundles |
| Category | Solid grey line | a stated variable edge | node-link |
| Category | Solid light-amber line (amber mixed towards the background), amber arrowhead at each statement's object | an inter-concept link: concept → concept, with Dug's predicates (labelled on the focus's links) | node-link |
| Category | The same, dashed, with a dark slash; curved apart when the pair has both | a relationship Dug says doesn't hold (`negated`) | node-link |
| Category | Thin dashed grey curve with a dark slash, beside the bundle | not about: the study's description doesn't mention the concept | node-link (both modes); Flow: dashed along the band's centre |
| Category | Thin dashed green line | a title match: the study found by the words in its title | node-link |
| Category | Thin dashed amber line (curved off a bundle on the same pair, the other side from not-about) | a text match: variables with the words in their text, no concept link | node-link |
| Category | Hollow circle, dashed amber outline; “words” and a count on two lines | a words node: words the search resolved to no concept; the text matches found by them hang off it | node-link |
| Category | Dashed / dotted variable link | evidence weaker than tier 1: tier 2 / tier 3 or weaker | node-link with Variables on |
| Category | Second label line "(words)", "(≈ words)" | the user's words for a concept, when not its name; ≈: Dug's closest match | node-link, Flow |
| Amount | Size / width | variable count (bundles only): Dug's count where given, else drawn | Flow band width, node-link bundle width, on one fixed log scale for every graph: 1.5px for 1, 12px for 1000 and more (`bandWidth`, decided 2026-12-11) |
| Query | Wide halo `--kg-halo` | seed: what a call asked about, of any type | all |
| Query | Highlighted label: `--kg-halo` behind the label text | seed | node-link, Flow, List |
| Query | Narrow halo `--kg-halo` | shared: connects two or more seeds | node-link, Flow, List (on the swatch) |
| Interaction | `--kg-selected` outline ring, outside the border | the focus itself | node-link, Flow. List: a shaded row |
| Interaction | Opacity 0.15 | faded: not connected to the focus | all but List, which fades to 0.35 |

**Values** (in code: `views/marks.ts`, which both views and `KG_CSS` take them from)

- **Halo:** highlighter yellow, `#fde047` at 0.45 on light and `#facc15` at 0.25 on dark.
  Not a type hue, so it says nothing about type. Easy to change: `--kg-halo` and
  `--kg-halo-opacity`.
  Node-link padding is 14 for a seed and 5 for shared; a seed that's also shared gets the
  wide one. Flow's bars are thin, so its halos are 6 and 3.
- **Highlighted label:** the halo colour at the halo's opacity behind the text, with black
  or white text, whichever reads on it over the background. Bold in the legend.
- **Selection ring:** 2px, 3px outside the shape, so the border stays free for the
  category layer: Cytoscape's `outline-*` in node-link, a separate rect in Flow.
- **Inter-concept link:** 55% amber, 45% background, 1.5px; arrowheads in full amber. A pair
  with both kinds curves them 12px apart, positive below.
- **Thin dashed links** (not-about, title match, text match): 1.2px, beside a bundle 22px off it.
- **Words node:** 22px, no fill, a 1.5px dashed `--kg-concept` outline; its label 11px.
- **Variables:** dark blue `#1e40af`; light blue `#93c5fd` on dark backgrounds, for
  contrast. Bands are `#5983d6`, halfway between the two, in both themes. (A light-to-dark
  ramp by Dug's `related_concepts_count` went with the previous server, which sent it.)

**Rules**

- **One layer per channel.** Hue, shape and fill say what something is; size and width
  say how much; halo and the highlighted label relate it to the query; the ring
  and opacity respond to the user. So size never marks a seed, and hue never marks context.
- **Opacity only ever means faded.** The exception is Flow's band translucency, which
  keeps overlapping bands readable.
- **List is a different kind of view** and marks the interaction layer its own way: the
  focus is a shaded row (not a ring, which in HTML reads as keyboard focus), and rows
  fade to 0.35, since they're text to read rather than context. Its swatches still
  follow the category and query layers, with one adaptation: a seed gets only its
  highlighted (bold) name, and a halo on a swatch means shared. Wide and narrow halos
  can't be told apart on an 8px swatch, and full-size names don't need the halo's help.
- **Seeds:** the wide halo and the highlighted label, whatever their type. Seeds keep their
  type's shape and size.
- **Labels:** every node's label is shown, truncated; the full label is in the native
  `title` inside a canvas. Shadcn tooltips only label controls; popovers hold links and
  lists.
- **Dashed means less than a stated variable link:** weaker evidence, words only (title, text),
  or not so (with a slash). Hue says which: grey not-about, green title, amber text. A slash
  always means "not".
- **Words:** use only Dug's vocabulary. Say "type", not "kind". Show predicates and
  categories verbatim.

## 5. Selection model

There is one focus, kept by the host and shared by every view.

```ts
type KgFocus = { node: string } | { concept: string; study: string } | { link: [string, string] }
```

- **What lights up** comes from one place, `focusConnections` (model/focus.ts), and every
  view uses it, List included. Nodes and edges in the set keep their normal style;
  everything else fades. The focus itself gets the selected outline. Connected edges
  aren't restyled, and full labels aren't shown on highlight.
- **Clicking:** clicking a node, band, cell or row focuses it. Clicking it again (in the
  List) or clicking the background clears it. Highlighting is on click only, never on
  hover.
- **Switching views:** the focus carries over. A view shows its closest equivalent: a
  variable in Flow lights up its band, and a pair in node-link lights up the concept,
  study and variables between them. If a view has no equivalent, the focus stays but
  nothing in that view is highlighted.
- **Redraws:** changing Group, "Shared only" or Variables redraws the graph and keeps
  the focus where it can (`carryFocus`): a node still drawn stays focused, one merged
  moves to its group or merged release, and a group split apart moves to its first
  member or release. It clears when the node is gone (hidden by "Shared only") or a
  pair has no variables left. Switching the source is another graph, so it clears.
- **Links:** a relationship link (either direction, held or not) focuses as `{ link }`: its two
  concepts and the edges it stands for light up, and its predicates are labelled.
- **Pairs as bundles:** a pair is exactly a concept–study bundle, so Flow bands and
  node-link bundles all focus as pairs. **(open)** For concept–concept bundles,
  generalise the pair to `{ a, b }`, meaning two nodes and the variables on both.
- **(parked)** A seed-combination chart would need a third kind of focus: a set of
  studies.

## 6. Several calls in one graph

- `fromKgList` merges the calls' graphs by node id, and the seeds are the union of all
  calls' seeds. "Show" picks one call's graph or the merged "All results".
- **Shape:** worked out from the graph shown (§2). Views are never chosen per tool.
- **Disconnected parts:** separate calls can give separate pieces (e.g. find_variables
  with explain_concept: body mass index and asthma share no node). The radial arrangement gives each piece its own centre, its seeds (or,
  without seeds, its concepts), and puts the pieces side by side: seeded pieces first,
  then the bigger, each as wide as √(its nodes) (`arrangeRadial`, views/radial.ts). Force
  starts from that and packs its pieces side by side the same way.
- **Uneven coverage:** Dug returns a sample per call, with totals (§1). Counts say "shown of
  total" for a single call; merged calls show what's drawn (the graph's line: "9+ studies", §3).
- **Provenance:** which call a node came from. This is parked; "Show" could become a
  filter that combines calls instead of a single switch.

## 7. Questions for Dug

Sent 2026-12-14. Some are answered by dug-mcp's review response (bdc-assist/dug-mcp#10, merged
2026-12; its `docs/decisions/0002-v2-server.md` and tool descriptions). It needs a graph rebuilt
by dug-kg-builder#4: our captures are from the older build.

- Requests: `top_variables` per concept (with two concepts all 15 were asthma's);
  `n_variables` and `n_tier1` per concept, not per study; a distinct variable count per term.
  **Not answered.** find_variables pages now take each study's best variable in turn (more
  studies per page), but nothing is per concept or per term. `n_variables` is the concept's
  variables linked at tier 1–2; `hub` counts only Dug's annotator links.
- Is `study_evidence` complete (not-about assumes it is)? **Not answered.**
- The full list of `match.method` values; does the order of `resolved_concepts` mean anything?
  **Answered:** `local_exact` (exact name or synonym), `local_closest` (no exact match: the name
  with all the words and the fewest extra ones), `local_subphrase` (exact match on part of the
  term; the warning names the words left as text), `curie`, `name_resolution`, `sapbert`.
  `local_fts` now comes only from search_concepts. Order: exact matches first, then most variables.
  Our `isClosest` knows only `local_fts` and `name_resolution`, so the new closest kinds show as
  exact (no "≈", text matches off by default) until it's updated.
- Title and text matches come only with a `query`: which term are they for, with several?
  **Partly.** Text matches still don't name a term. They now also come **without** a query, when
  concept links cover a term poorly ("thin coverage": a warning, `text_matches` and `text_total`).
  Their `fts_terms` is then a full-text query over the term and the concept names
  (`"copd" | "chronic obstructive pulmonary disease"`), so the words node's label needs the phrases
  read out of it. Title matches are studies whose **name or description** has the words (our "in
  its title" is too narrow), plus, new, a program's 5 largest studies when the query's words are
  all in the program's description, marked no differently.
- "asthma COPD" is resolved as one phrase: intended? **Yes**, terms aren't split. find_studies
  with `query=` stays exact-only, so it finds no concept; the other tools fall back to one part of
  the term (the longest, rightmost sub-phrase) and warn. Our "asthma inhaler" capture (Epinephrine,
  closest) is the case they fixed: it needs a new capture.
- Example calls with `negated` relationships and with `about_concept` false. **Not answered.**
- Real concept categories. **Partly:** `biolink:Publication` on a concept is usually an index,
  score or form (e.g. the BODE index), not a paper.

Also in the response: explain_concept lists `has_adverse_event` (FAERS reporting associations)
last, with a warning.

Not sent yet (2026-12-16, from the graph's line, §3):

- A distinct study count for find_variables, and per term for a multi-term find_studies.
- A total per node type for every call (explain_concept: related concepts, not only per relationship
  kind). find_variables' new `text_total` is one, for text matches only.
- ~~A concept's `n_variables` differs by tool~~ **Answered** (dug-mcp#10): chronic obstructive
  pulmonary disease's 9 (find_cohort) was the older graph, whose annotator missed "COPD"; the
  rebuild links 450.
- New: a field saying how each title match was found (name, description or program), and which term
  (or concept) each text match is for.

## 8. Build order

1. This spec.
2. ~~Grammar fixes~~ (done): the §4 marks in node-link, Flow and List. Flow is greyed
   out without studies (step 5). (A "No study provided" placeholder went with the
   previous server, whose search_concepts gave variables without a study.)
3. ~~Stable Force~~ (done): start from the Radial positions, a fixed seed, turned
   wide; positions kept when every node has one (maximize, drags, Shared only on).
4. ~~Collapsed links in node-link~~ (done): the default, with the Variables toggle.
5. ~~`graphShape`, now `viewChoices`~~ (done): availability, the Force default, greyed-out views, the
   pick carried over. List without variables (a star): the concepts, seeds first.
6. ~~Removing the Columns layout~~ (done). The star's list became a plain list of its
   concepts in step 5; grouping it by predicate is parked.
7. ~~Matrix~~: built, then parked (§3).
8. Parked views from §3 (seed-combination chart, predicate sectors, Matrix), if they're picked up again.
9. ~~New Dug data~~ (done 2026-12, client K1–K11): statements and attributes, Dug's counts and
   fixed-log widths, terms, Radial retired, evidence and tiers, about / not-about, title and text
   matches, relationships, server study links, legend and email.
10. ~~Text matches linked to no concept~~ (done 2026-12-15): the words node (§3).
11. ~~The graph's line~~ (done 2026-12-16): what was searched and what it found, one rule (§3).
