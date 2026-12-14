import { describe, expect, it } from 'vitest'

import { sharedOnly } from './bridges'
import { baseId, collapseVersions } from './collapse'
import { studyAbout } from './about'
import { drawnGraph, withoutExtras } from './drawn'
import { groupSynonyms } from './group'
import { termNodes } from './terms'
import { bmiKg, MIXED, ROMICAT, unseeded } from '../test-fixtures'
import { fromKgList } from './wire'

// BMI variables with nobody asking about their 3 concepts: synonyms, so they merge
const BMI = fromKgList(unseeded(bmiKg))!

describe('drawnGraph', () => {
  it('merges releases, then terms, then synonyms, by default (real BMI variables)', () => {
    expect(drawnGraph(BMI)).toEqual(groupSynonyms(termNodes(collapseVersions(BMI))))
    expect(drawnGraph(BMI).nodes.length).toBe(BMI.nodes.length - 2) // 3 concepts, 1 node
  })

  it('merges nothing with everything off, only labels concepts with the words that found them', () => {
    expect(drawnGraph(BMI, { collapseVersions: false, groupSynonyms: false })).toEqual(termNodes(BMI, false))
    expect(drawnGraph(BMI, { collapseVersions: false, groupSynonyms: false }).nodes).toHaveLength(BMI.nodes.length)
    const plain = { ...BMI, calls: undefined } // no terms: nothing to label
    expect(drawnGraph(plain, { collapseVersions: false, groupSynonyms: false })).toBe(plain)
  })

  it('reduces to what the seeds share, after merging (real asthma studies + asthma/COPD cohort)', () => {
    const drawn = drawnGraph(MIXED, { sharedOnly: true })
    expect(drawn).toEqual(sharedOnly(groupSynonyms(termNodes(collapseVersions(withoutExtras(studyAbout(MIXED)))))))
    expect(drawn.nodes.some((n) => n.id === baseId(ROMICAT))).toBe(true) // merged and shared
  })
})
