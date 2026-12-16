import { describe, expect, it } from 'vitest'

import { isSample, type KgGraph } from '@/kg'
import { BMI, COHORT, current, MF4, MIXED, RELATED, STUDIES } from '@/kg/test-fixtures'
import { headerLine, searched } from './kg-notes'

const TEXT = current.find_variables_text // "asthma inhaler": closest Epinephrine, 3 text matches
// concepts=["epinephrine"], query="inhaler" (made up from TEXT, as Steven saw live): Epinephrine resolved exactly,
// the text matches by "inhaler", which resolved to none (no text_match link)
const WORDS = current.find_variables_words
// query="inhaler" alone: nothing but the text matches, in no study
const textsAlone: KgGraph = {
  nodes: WORDS.nodes.filter((n) => n.attributes?.text_match),
  edges: [],
  calls: WORDS.calls!.map((c) => ({
    ...c,
    args: { query: 'inhaler', limit: 3 },
    attributes: { total: 0, terms: [] },
  })),
}

describe('headerLine', () => {
  it('says what was searched, then Dug\'s total of studies, then the title matches', () => {
    expect(headerLine(STUDIES)).toBe('asthma: 99 studies · also 6 by title')
  })

  it('names every term asked, even one with nothing drawn, by the words asked', () => {
    // COPD: only study_mentions marks, so not drawn; named "COPD", not by its concepts
    expect(searched(current.find_studies_multi)).toEqual(['asthma', 'COPD'])
    expect(headerLine(current.find_studies_multi)).toBe('asthma, COPD: 128 studies')
    expect(headerLine(COHORT)).toBe('asthma, COPD: 3 studies')
  })

  it('counts studies drawn as a sample with "+", and variables when Dug gives their total', () => {
    expect(headerLine(BMI)).toBe('body mass index: 4+ studies, 195 variables')
    const ungrouped = { collapseVersions: false, groupSynonyms: false }
    expect(headerLine(BMI, ungrouped)).toBe('body mass index: 4+ studies, 195 variables')
  })

  it('marks a closest match, and never counts text matches in', () => {
    expect(headerLine(TEXT)).toBe('Epinephrine (≈ “asthma inhaler”): 2+ studies, 64 variables · also 3 by text')
  })

  it('names words that resolved to no concept', () => {
    expect(searched(WORDS)).toEqual(['epinephrine', '“inhaler”'])
    expect(headerLine(WORDS)).toBe('epinephrine, “inhaler”: 2+ studies, 64 variables · also 3 by text')
  })

  it('gives the matches as the result when there\'s nothing else', () => {
    expect(headerLine(current.find_studies_title)).toBe('“asthma COPD”: 1 study by title')
    expect(headerLine(textsAlone)).toBe('“inhaler”: 3 variables by text')
  })

  it('works the same for tools that aren\'t searches', () => {
    expect(headerLine(RELATED)).toBe('asthma: 29+ concepts') // its related concepts, of 215 relationships
    expect(headerLine(MF4)).toBe('MF4: 1 concept, 1 study') // the variable's concepts (synonyms grouped) and study
    expect(headerLine(MF4, { groupSynonyms: false })).toBe('MF4: 2 concepts, 1 study')
  })

  it('merges several calls, with no single total', () => {
    expect(headerLine(MIXED)).toMatch(/^asthma, COPD: \d+\+ studies · also 6 by title$/)
  })
})

describe('isSample', () => {
  it('is whether a call found more than the graph has', () => {
    expect(isSample(STUDIES)).toBe(true) // 99 studies
    expect(isSample(COHORT)).toBe(false) // all 3
    expect(isSample(RELATED)).toBe(true) // 215 relationships
    expect(isSample(MF4)).toBe(false) // no total
    expect(isSample(textsAlone)).toBe(false) // total 0
  })
})
