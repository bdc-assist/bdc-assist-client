import { describe, expect, it } from 'vitest'

import { dugCounts, dugTotal, variablesShown } from './counts'
import { bundles } from './bundle'
import { ASTHMA, BMI, CAMP, COHORT, COPD, COPD_EARLY, current, ICARE, MIXED, STUDIES } from '../test-fixtures'
import type { KgGraph } from './types'

describe('dugCounts', () => {
  it("is a study's n_variables when the search was for the concept alone (real asthma studies)", () => {
    expect(dugCounts(STUDIES)(ASTHMA, CAMP)).toBe(124)
  })

  it('is nothing when the search had other concepts too: Dug counts them together (real asthma + COPD)', () => {
    const multi = current.find_studies_multi
    const study = multi.nodes.find((n) => n.type === 'study')!.id
    expect(dugCounts(multi)(ASTHMA, study)).toBeUndefined()
  })

  it("is a cohort group's count when the group is the concept alone (real asthma + COPD cohort)", () => {
    const count = dugCounts(COHORT)
    expect(count(ASTHMA, ICARE)).toBe(3) // group 0: asthma
    // group 1 is both COPD concepts: neither alone
    expect(count(COPD_EARLY, ICARE)).toBeUndefined()
    // grouped into one node, the two are group 1
    const copd = COHORT.nodes.find((n) => n.id === COPD)!
    const early = COHORT.nodes.find((n) => n.id === COPD_EARLY)!
    const grouped: KgGraph = { ...COHORT, nodes: COHORT.nodes.map((n) => (n.id === COPD ? { ...copd, grouped: [copd, early] } : n)) }
    expect(dugCounts(grouped)(COPD, ICARE)).toBe(3)
  })

  it('is nothing for several calls (merged attributes), a merged study, or a call without study counts', () => {
    expect(dugCounts(MIXED)(ASTHMA, CAMP)).toBeUndefined()
    const versions: KgGraph = { ...STUDIES, nodes: STUDIES.nodes.map((n) => (n.id === CAMP ? { ...n, versions: [CAMP, 'phs004733.v2.p1'] } : n)) }
    expect(dugCounts(versions)(ASTHMA, CAMP)).toBeUndefined()
    const study = BMI.nodes.find((n) => n.type === 'study')!.id
    expect(dugCounts(BMI)(BMI.nodes.find((n) => n.type === 'concept')!.id, study)).toBeUndefined()
  })

  it('never counts fewer than are drawn', () => {
    const fewer: KgGraph = {
      ...STUDIES,
      nodes: STUDIES.nodes.map((n) => (n.id === CAMP ? { ...n, attributes: { ...n.attributes, n_variables: 1 } } : n)),
    }
    expect(bundles(fewer).find((b) => b.study === CAMP)?.count).toBe(3)
  })
})

describe('dugTotal', () => {
  it("is one call's total, of studies or variables", () => {
    expect(dugTotal(STUDIES)).toEqual({ type: 'study', total: 99 })
    expect(dugTotal(BMI)).toEqual({ type: 'variable', total: 195 })
    expect(dugTotal(MIXED)).toBeUndefined()
  })
})

describe('variablesShown', () => {
  it('says how many are shown only when not all are', () => {
    expect(variablesShown(124, 3)).toBe('124 variables (3 shown)')
    expect(variablesShown(3, 3)).toBe('3 variables')
    expect(variablesShown(1, 1)).toBe('1 variable')
  })
})
