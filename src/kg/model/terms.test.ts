import { describe, expect, it } from 'vitest'

import { dugCounts } from './counts'
import { drawnGraph } from './drawn'
import { askedText, graphTerms, matchText, termNodes, termsOf } from './terms'
import { ASTHMA, BMI, COHORT, COPD, COPD_EARLY, current, ICARE, STUDIES } from '../test-fixtures'
import type { KgGraph } from './types'

const INHALER = current.find_variables_text // "asthma inhaler": no exact concept, closest Epinephrine
const EPINEPHRINE = 'CHEBI:28918'
const node = (g: KgGraph, id: string) => g.nodes.find((n) => n.id === id)

describe('termNodes', () => {
  it("labels a closest match with the user's words (real asthma inhaler → Epinephrine)", () => {
    const g = termNodes(INHALER)
    expect(node(g, EPINEPHRINE)).toMatchObject({ label: 'Epinephrine', asked: { words: 'asthma inhaler', closest: true } })
    expect(askedText(node(g, EPINEPHRINE)!.asked!)).toBe('(≈ asthma inhaler)')
  })

  it('leaves a concept found by its own name as it is (real asthma studies)', () => {
    expect(node(termNodes(STUDIES), ASTHMA)?.asked).toBeUndefined()
  })

  it("merges a term's concepts into Dug's first, grouped (real asthma + COPD cohort)", () => {
    const g = termNodes(COHORT)
    const copd = node(g, COPD)!
    expect(copd).toMatchObject({ label: 'chronic obstructive pulmonary disease + 1 more', seed: true, asked: { words: 'COPD' } })
    expect(copd.grouped?.map((n) => n.id)).toEqual([COPD, COPD_EARLY])
    expect(node(g, COPD_EARLY)).toBeUndefined()
    expect(g.edges.some((e) => e.source === COPD_EARLY || e.target === COPD_EARLY)).toBe(false)
    // its count is then the cohort group's, Dug's
    expect(dugCounts(g)(COPD, ICARE)).toBe(3)
  })

  it('labels each of them instead, ungrouped', () => {
    const g = termNodes(COHORT, false)
    expect(g.nodes).toHaveLength(COHORT.nodes.length)
    expect(node(g, COPD)).toMatchObject({ label: 'chronic obstructive pulmonary disease', asked: { words: 'COPD' } })
    expect(node(g, COPD_EARLY)).toMatchObject({ label: 'COPD, severe early onset', asked: { words: 'COPD' } })
  })

  it("leaves the words off a group whose first concept's name they are (real BMI)", () => {
    const g = drawnGraph(BMI)
    const bmi = g.nodes.filter((n) => n.type === 'concept')
    expect(bmi).toHaveLength(1)
    expect(bmi[0]).toMatchObject({ label: 'body mass index + 2 more' })
    expect(bmi[0].asked).toBeUndefined()
  })

  it('makes terms that share a concept one node, with both words', () => {
    const c = (id: string) => ({ id, label: id, type: 'concept' as const, seed: true as const })
    const g: KgGraph = {
      nodes: [c('A'), c('B'), { id: 'v', label: 'v', type: 'variable' }],
      edges: [
        { source: 'v', target: 'A' },
        { source: 'v', target: 'B' },
        { source: 'A', target: 'B', predicates: ['related_to'] },
      ],
      calls: [
        { tool: 'find_variables', label: 'x', attributes: { terms: [{ term: 'COPD', concepts: [{ id: 'A' }, { id: 'B' }] }] } },
        { tool: 'find_variables', label: 'y', attributes: { terms: [{ term: 'emphysema', concepts: [{ id: 'B' }] }] } },
      ],
    }
    const merged = termNodes(g)
    expect(merged.nodes.map((n) => [n.id, n.asked?.words])).toEqual([
      ['A', 'COPD, emphysema'],
      ['v', undefined],
    ])
    expect(merged.edges).toEqual([{ source: 'v', target: 'A' }]) // no A → A loop
  })

  it('is the graph itself without terms', () => {
    const plain = { ...STUDIES, calls: undefined }
    expect(termNodes(plain)).toBe(plain)
  })
})

describe('terms', () => {
  it("lists each call's terms with its warnings", () => {
    expect(graphTerms(INHALER)).toEqual([
      {
        term: 'asthma inhaler',
        concepts: [expect.objectContaining({ id: EPINEPHRINE, name: 'Epinephrine', n_variables: 64 })],
        warnings: ["no exact concept for 'asthma inhaler'; using closest match CHEBI:28918 (Epinephrine)"],
      },
    ])
    expect(graphTerms(COHORT).map((t) => [t.term, t.group])).toEqual([
      ['asthma', 0],
      ['COPD', 1],
    ])
  })

  it('finds the terms of a node and of the concepts merged into it', () => {
    const g = termNodes(COHORT)
    expect(termsOf(g, node(g, COPD)!).map((t) => t.term)).toEqual(['COPD'])
    expect(termsOf(g, node(g, ASTHMA)!).map((t) => t.term)).toEqual(['asthma'])
  })

  it('says how a concept was matched', () => {
    expect(matchText({ method: 'local_exact', field: 'synonym' })).toBe('exact, by synonym')
    expect(matchText({ method: 'local_fts', field: null })).toBe('closest match (text search)')
    expect(matchText({ method: 'name_resolution' })).toBe('closest match (name resolution)')
    expect(matchText(undefined)).toBeUndefined()
  })
})
