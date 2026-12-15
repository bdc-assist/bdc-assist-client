import { describe, expect, it } from 'vitest'

// every CURIE prefix Dug can return, per biolink category (from the Dug team)
import dugPrefixes from '../fixtures/dug_curie_prefixes.json'
import { conceptLink, nodeLinks } from './links'
import { collapseVersions } from './collapse'
import { ASTHMA, CAMP, MF4, STUDIES } from '../test-fixtures'
import type { KgGraph } from './types'
const DBGAP = 'https://www.ncbi.nlm.nih.gov/projects/gap/cgi-bin'
const node = (g: KgGraph, id: string) => g.nodes.find((n) => n.id === id)!

// a variable and its study in two releases (participant sets p15 and p12), merged
const COLLAPSED = collapseVersions({
  nodes: [
    { id: 'phv00001546.v1.p15', label: 'FC219', type: 'variable' },
    { id: 'phv00001546.v1.p12', label: 'FC219', type: 'variable' },
    { id: 'phs000007.v34.p15', label: 'Framingham Cohort', type: 'study' },
    { id: 'phs000007.v31.p12', label: 'Framingham Cohort', type: 'study' },
  ],
  edges: [
    { source: 'phv00001546.v1.p15', target: 'phs000007.v34.p15' },
    { source: 'phv00001546.v1.p12', target: 'phs000007.v31.p12' },
  ],
})

describe('nodeLinks', () => {
  it('links a study release to its study page (real asthma studies)', () => {
    expect(nodeLinks(node(STUDIES, CAMP), STUDIES)).toEqual([
      { label: CAMP, url: `${DBGAP}/study.cgi?study_id=${CAMP}` },
    ])
  })

  it('links every release of a collapsed study', () => {
    expect(nodeLinks(node(COLLAPSED, 'phs000007'), COLLAPSED).map((l) => l.label)).toEqual([
      'phs000007.v34.p15',
      'phs000007.v31.p12',
    ])
  })

  it("uses the server's study link, for each release of a merged study", () => {
    const NEW = 'https://dbgap.ncbi.nlm.nih.gov/study'
    const g = collapseVersions({
      nodes: [
        { id: 'phs000007.v34.p15', label: 'Framingham Cohort', type: 'study', attributes: { link: `${NEW}/phs000007.v34.p15/` } },
        { id: 'phs000007.v31.p12', label: 'Framingham Cohort', type: 'study' },
      ],
      edges: [],
    })
    expect(nodeLinks(node(g, 'phs000007'), g).map((l) => l.url)).toEqual([
      `${NEW}/phs000007.v34.p15/`,
      `${NEW}/phs000007.v31.p12/`,
    ])
    // not a page for the study: dbGaP's own
    const odd: KgGraph = { nodes: [{ id: CAMP, label: 'CAMP', type: 'study', attributes: { link: 'see dbGaP' } }], edges: [] }
    expect(nodeLinks(odd.nodes[0], odd)[0].url).toBe(`${DBGAP}/study.cgi?study_id=${CAMP}`)
  })

  it('links a variable to its page in its study release (real MF4)', () => {
    expect(nodeLinks(node(MF4, 'phv00000479.v1.p1'), MF4)).toEqual([
      { label: 'phv00000479.v1.p1', url: `${DBGAP}/variable.cgi?study_id=phs000007.v35.p1&phv=479` },
    ])
  })

  it('pairs collapsed variable and study releases by participant set', () => {
    expect(nodeLinks(node(COLLAPSED, 'phv00001546'), COLLAPSED)).toEqual([
      { label: 'phv00001546.v1.p15', url: `${DBGAP}/variable.cgi?study_id=phs000007.v34.p15&phv=1546` },
      { label: 'phv00001546.v1.p12', url: `${DBGAP}/variable.cgi?study_id=phs000007.v31.p12&phv=1546` },
    ])
  })

  it('links a variable without a phv accession to its study, with a note', () => {
    const g: KgGraph = {
      nodes: [
        { id: 'phs003708_MHASTH.v1.p1', label: 'Asthma', type: 'variable' },
        { id: 'phs003708.v1.p1', label: 'ACTIV-4 Host Tissue', type: 'study' },
      ],
      edges: [{ source: 'phs003708_MHASTH.v1.p1', target: 'phs003708.v1.p1' }],
    }
    expect(nodeLinks(g.nodes[0], g)).toEqual([
      {
        label: 'phs003708.v1.p1',
        url: `${DBGAP}/study.cgi?study_id=phs003708.v1.p1`,
        note: 'No dbGaP variable accession available',
      },
    ])
  })

  it('links a concept to its ontology page (real asthma studies)', () => {
    expect(nodeLinks(node(STUDIES, ASTHMA), STUDIES)).toEqual([
      { label: ASTHMA, url: 'https://purl.obolibrary.org/obo/MONDO_0004979' },
    ])
  })
})

describe('conceptLink', () => {
  it('uses the right provider per prefix', () => {
    expect(conceptLink('EFO:1002011')?.url).toBe('https://www.ebi.ac.uk/ols4/ontologies/efo/classes?obo_id=EFO%3A1002011')
    expect(conceptLink('UMLS:C0155886')).toEqual({
      label: 'UMLS:C0155886 (login)',
      url: 'https://uts.nlm.nih.gov/uts/umls/concept/C0155886',
    })
    expect(conceptLink('GTOPDB:1755')?.url).toBe(
      'https://www.guidetopharmacology.org/GRAC/LigandDisplayForward?ligandId=1755',
    )
    // any prefix Dug hasn't returned yet
    expect(conceptLink('HP:0001903')?.url).toBe('https://bioregistry.io/HP%3A0001903')
    expect(conceptLink('NCBIGene:3043')?.url).toBe('https://bioregistry.io/NCBIGene%3A3043')
  })

  it('marks sources that need an account', () => {
    for (const id of ['UMLS:C1', 'SNOMEDCT:1', 'MEDDRA:1', 'GTOPDB:1']) expect(conceptLink(id)?.label).toBe(`${id} (login)`)
    expect(conceptLink('MONDO:1')?.label).toBe('MONDO:1')
  })

  it('links every prefix Dug can return', () => {
    const prefixes = new Set(Object.values(dugPrefixes).flatMap((c) => Object.keys(c.curie_prefix)))
    expect(prefixes.size).toBe(67)
    for (const p of prefixes) expect(conceptLink(`${p}:123`)?.url, p).toMatch(/^https:\/\//)
  })

  it('needs a prefix', () => {
    expect(conceptLink('asthma')).toBeNull()
    expect(conceptLink(':123')).toBeNull()
  })
})
