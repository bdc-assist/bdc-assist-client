import { describe, expect, it } from 'vitest'

import { drawnGraph, withoutExtras } from './drawn'
import { drawnStudy, onlyTitles, titleMatchesOf, titleOnly, titleWords } from './titles'
import { toElements } from '../views/elements'
import { viewChoices } from '../views/view'
import { ASTHMA, current, STUDIES } from '../test-fixtures'

// find_studies query "asthma": 8 title matches, 6 of them by their title only (no variables);
// TRIM and SNP Health have asthma variables too
const TITLE_ONLY = ['phs000422.v1.p1', 'phs000920.v6.p1', 'phs000921.v5.p1', 'phs000988.v6.p1', 'phs004660.v1.p1', 'phs004585.v1.p1']
// find_studies query "asthma COPD": no concept, TRIM by its title
const NO_CONCEPT = current.find_studies_title

describe('title matches', () => {
  it('are the studies with title_match and no variables, with the concepts their words resolved to', () => {
    expect(titleOnly(STUDIES).map((t) => t.study.id)).toEqual(TITLE_ONLY)
    expect(titleOnly(STUDIES)[0].concepts).toEqual([ASTHMA])
    expect(titleWords(STUDIES)).toEqual(['asthma'])
  })

  it('are listed, not drawn, without titleMatches', () => {
    const g = drawnGraph(STUDIES, { titleMatches: false })
    expect(g.titleOnly?.map((t) => t.study.id)).toEqual(TITLE_ONLY)
    expect(g.nodes.some((n) => TITLE_ONLY.includes(n.id))).toBe(false)
    expect(titleMatchesOf(g, g.nodes.find((n) => n.id === ASTHMA)!)).toHaveLength(6)
    expect(drawnStudy(g, TITLE_ONLY[0])).toBeUndefined()
  })

  it('are drawn by default, linked by their title (class title-match)', () => {
    const g = drawnGraph(STUDIES)
    for (const id of TITLE_ONLY) expect(drawnStudy(g, id)).toBeDefined()
    const titled = toElements(g, true).filter((e) => e.classes === 'title-match')
    expect(titled).toHaveLength(6)
    expect(titled.every((e) => e.data.target === ASTHMA)).toBe(true)
    // TRIM's title link stays a line in its details: it has variables
    expect(toElements(g).filter((e) => e.classes === 'title-match')).toHaveLength(6)
  })

  it('are drawn when there is nothing else (real "asthma COPD": no concept)', () => {
    const g = drawnGraph(NO_CONCEPT)
    expect(g.nodes.map((n) => n.label)).toEqual(['Trial of Roflumilast in Asthma Management (TRIM-BioLINCC)'])
    expect(onlyTitles(g)).toBe(true)
    expect(onlyTitles(drawnGraph(STUDIES))).toBe(false)
    expect(titleWords(g)).toEqual(['asthma COPD'])
    expect(viewChoices(g).views.force).toBe(true)
  })

  it('leave a graph without them as it is', () => {
    const g = current.find_variables
    expect(withoutExtras(g)).toBe(g)
  })
})
