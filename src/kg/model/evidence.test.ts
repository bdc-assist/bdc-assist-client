import { describe, expect, it } from 'vitest'

import { dugCounts } from './counts'
import { evidenceOf, evidenceText, isWeak, tierOf, variableEvidence } from './evidence'
import { ASTHMA, CAMP, MF4, STUDIES } from '../test-fixtures'

// MF4 "relative weight, exam 1": exactly Exam (tier 1), Examination with no exact wording (tier 2)
const EXAM = 'UMLS:C4284036'
const EXAMINATION = 'UMLS:C4321457'
const MF4_ID = MF4.nodes.find((n) => n.type === 'variable')!.id
const edge = (target: string) => MF4.edges.find((e) => e.source === MF4_ID && e.target === target)!

describe('evidence', () => {
  it("is a link's mentions statements, and its tier the strongest (real MF4)", () => {
    expect(evidenceOf(edge(EXAMINATION))).toEqual([
      expect.objectContaining({ matched_spans: ['exam'], lexical_support: 'none', confidence_tier: 2, score: 0.398 }),
    ])
    expect([tierOf(edge(EXAM)), tierOf(edge(EXAMINATION))]).toEqual([1, 2])
    expect([isWeak(1), isWeak(2), isWeak(undefined)]).toEqual([false, true, false])
  })

  it('says it in words', () => {
    expect(evidenceText(evidenceOf(edge(EXAMINATION))[0])).toBe(
      'Weak match: “exam” in its description (no exact wording) · tier 2 · score 0.398',
    )
    expect(
      evidenceText({ matched_spans: ['epinephrine', 'epinephrine '], span_fields: ['description', 'name'], lexical_support: 'exact', confidence_tier: 1 }),
    ).toBe('Matched “epinephrine” in its description and name (exact) · tier 1')
    expect(evidenceText({})).toBe('Matched')
  })

  it("lists a variable's concept links with their evidence (real MF4)", () => {
    expect(variableEvidence(MF4, MF4_ID).map((x) => [x.concept, x.evidence.length])).toEqual(
      expect.arrayContaining([
        [EXAM, 1],
        [EXAMINATION, 1],
      ]),
    )
  })

  it("counts a study's tier-1 variables where Dug says (real asthma studies)", () => {
    expect(dugCounts(STUDIES, 'n_tier1')(ASTHMA, CAMP)).toBe(124)
  })
})
