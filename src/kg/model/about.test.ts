import { describe, expect, it } from 'vitest'

import { aboutText, isAbout, notAbout, studyAbout } from './about'
import { baseId } from './collapse'
import { drawnGraph } from './drawn'
import { studyList } from './list'
import { ASTHMA, CAMP, COHORT, COPD, current, ICARE } from '../test-fixtures'
import type { KgGraph } from './types'

// find_studies [asthma, COPD]: every top variable is on asthma, but Framingham's, LHS's and
// COPDGene's descriptions mention COPD, not asthma
const MULTI = current.find_studies_multi
const FRAMINGHAM = 'phs000007.v35.p1'
const LHS = 'phs004013.v1.p1'
const COPDGENE = 'phs000179.v7.p1'
const node = (g: KgGraph, id: string) => g.nodes.find((n) => n.id === id)!

describe('studyAbout', () => {
  it("gives each study the concepts its description mentions (real asthma + COPD)", () => {
    const g = studyAbout(MULTI)
    expect(node(g, FRAMINGHAM).about?.map((a) => [a.concept, a.label])).toEqual([[COPD, 'chronic obstructive pulmonary disease']])
    expect(node(g, CAMP).about?.map((a) => a.concept)).toEqual([ASTHMA])
  })

  it("gives nothing where Dug doesn't say (real cohort)", () => {
    expect(studyAbout(COHORT)).toBe(COHORT)
    expect(isAbout(node(COHORT, ICARE), node(COHORT, ASTHMA))).toBeUndefined()
  })

  it('says it in words', () => {
    const g = studyAbout(MULTI)
    expect(aboutText(node(g, FRAMINGHAM).about![0])).toBe(
      'Its description mentions “chronic obstructive lung diseases” (token) · tier 2 · score 0.498',
    )
    expect(aboutText(node(g, CAMP).about![0])).toBe('Its description mentions “Asthma” (exact) · tier 1 · score 0.898')
  })
})

describe('notAbout', () => {
  const drawn = drawnGraph(MULTI)

  it('is the studies with variables on a concept their description does not mention', () => {
    expect(notAbout(drawn).map((b) => [b.concept, b.study])).toEqual(
      expect.arrayContaining([FRAMINGHAM, LHS, COPDGENE].map((s) => [ASTHMA, baseId(s)])),
    )
    expect(notAbout(drawn)).toHaveLength(3)
  })

  it('counts a concept merged into a node as that node', () => {
    const g = studyAbout(MULTI)
    const asthma = node(g, ASTHMA)
    const grouped = { ...asthma, id: 'X', grouped: [{ ...asthma, id: 'Y' }, node(g, COPD)] }
    expect(isAbout(node(g, FRAMINGHAM), grouped)).toBe(true)
    expect(isAbout(node(g, FRAMINGHAM), asthma)).toBe(false)
  })

  it('tags the list', () => {
    const framingham = studyList(drawn).find((s) => s.study.id === baseId(FRAMINGHAM))!
    expect(framingham.byConcept.map((c) => [c.concept?.id, c.about])).toEqual([[ASTHMA, false]])
    const camp = studyList(drawn).find((s) => s.study.id === baseId(CAMP))!
    expect(camp.byConcept[0].about).toBe(true)
  })
})
