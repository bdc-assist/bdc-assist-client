import { describe, expect, it } from 'vitest'

import { sharedOnly } from './bridges'
import { baseId, collapseVersions } from './collapse'
import { drawnGraph } from './drawn'
import { groupSynonyms } from './group'
import { bmiKg, MIXED, ROMICAT, unseeded } from '../test-fixtures'
import { fromKgList } from './wire'

// BMI variables with nobody asking about their 3 concepts: synonyms, so they merge
const BMI = fromKgList(unseeded(bmiKg))!

describe('drawnGraph', () => {
  it('merges releases, then synonyms, by default (real BMI variables)', () => {
    expect(drawnGraph(BMI)).toEqual(groupSynonyms(collapseVersions(BMI)))
    expect(drawnGraph(BMI).nodes.length).toBe(BMI.nodes.length - 2) // 3 concepts, 1 node
  })

  it('leaves the graph as it is with everything off', () => {
    expect(drawnGraph(BMI, { collapseVersions: false, groupSynonyms: false })).toBe(BMI)
  })

  it('reduces to what the seeds share, after merging (real asthma studies + asthma/COPD cohort)', () => {
    const drawn = drawnGraph(MIXED, { sharedOnly: true })
    expect(drawn).toEqual(sharedOnly(groupSynonyms(collapseVersions(MIXED))))
    expect(drawn.nodes.some((n) => n.id === baseId(ROMICAT))).toBe(true) // merged and shared
  })
})
