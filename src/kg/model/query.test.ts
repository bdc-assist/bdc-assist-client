import { describe, expect, it } from 'vitest'

import { bridges } from './bridges'
import { connections } from './focus'
import { toElements } from '../views/elements'
import { lookup, relations } from './query'
import { flowData } from '../views/flow'
import { studyList } from './list'
import { ASTHMA, MIXED, relatedKg, ROMICAT, studiesKg } from '../test-fixtures'
import { fromKgList, kgParts } from './wire'

// asthma's studies, then its related concepts (explain_concept: concept → concept edges
// with predicates, in Dug's direction)
const KG = [...studiesKg, ...relatedKg]
const G = fromKgList(KG)!
const ALBUTEROL = 'CHEBI:2549'
const COUGH = 'HP:0012735'

describe('concept–concept edges (real asthma data)', () => {
  it('are kept, with their predicates and direction, and counted as relations', () => {
    expect(relations(G)).toHaveLength(30)
    expect(relations(G).every((e) => (e.source === ASTHMA || e.target === ASTHMA) && e.predicates?.length)).toBe(true)
    // albuterol → asthma: three of Dug's relationships on one pair, merged into one edge
    expect(relations(G).find((e) => e.source === ALBUTEROL)).toMatchObject({
      source: ALBUTEROL,
      target: ASTHMA,
      predicates: ['has_adverse_event', 'treats_or_applied_or_studied_to_treat', 'treats'],
    })
  })

  it('are drawn as relations, one link per pair (Cough → asthma and back: one), other edges not', () => {
    const edges = toElements(G).filter((e) => e.group === 'edges')
    const marked = edges.filter((e) => String(e.classes ?? '').split(' ').includes('relation'))
    expect(marked).toHaveLength(29)
    const albuterol = marked.find((e) => e.data.source === ALBUTEROL)!
    expect(albuterol.classes).toBe('relation fwd') // an arrowhead at asthma, the object
    expect(albuterol.data.label).toBe('has adverse event\ntreats or applied or studied to treat\ntreats')
    expect(albuterol.data.title).toBe(
      'Albuterol has adverse event asthma · Albuterol treats or applied or studied to treat asthma · Albuterol treats asthma',
    )
    expect(marked.find((e) => e.data.source === COUGH || e.data.target === COUGH)?.classes).toBe('relation fwd back')
    expect(edges.length - marked.length).toBe(G.edges.length - 30)
  })

  it('highlighting asthma lights its related concepts; one of them lights only asthma', () => {
    expect(connections(G, ASTHMA).nodes.has(ALBUTEROL)).toBe(true)
    // no further through asthma: its variables and studies stay unlit
    expect([...connections(G, ALBUTEROL).nodes].sort()).toEqual([ASTHMA, ALBUTEROL].sort())
  })

  it("don't make bridges, flow bands or list rows", () => {
    expect(bridges(G).size).toBe(0)
    const flow = flowData(G)
    expect(flow.links.every((l) => !relations(G).some((r) => r.source === l.source && r.target === l.target))).toBe(true)
    const listed = new Set(studyList(G).flatMap((s) => s.concepts.map((c) => c.id)))
    expect(listed).toEqual(new Set([ASTHMA]))
  })

  it("label each call in the user's words", () => {
    expect(kgParts(KG).map((p) => p.label)).toEqual(['asthma studies', 'asthma related concepts'])
  })
})

describe('lookup', () => {
  it('is worked out once per graph', () => {
    expect(lookup(MIXED)).toBe(lookup(MIXED))
    expect(lookup({ ...MIXED })).not.toBe(lookup(MIXED))
  })

  it("has each variable's study and concepts (real asthma + COPD)", () => {
    const { studyOf, conceptsOf, around } = lookup(MIXED)
    const v = MIXED.edges.find((e) => e.target === ROMICAT)!.source // a variable of a shared study
    expect(studyOf.get(v)).toBe(ROMICAT)
    expect(conceptsOf.get(v)).toEqual(MIXED.edges.filter((e) => e.source === v && e.target !== ROMICAT).map((e) => e.target))
    expect(around.get(ROMICAT)?.map((a) => a.other)).toContain(v)
  })
})
