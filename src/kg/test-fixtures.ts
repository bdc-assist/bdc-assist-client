// What the tests share: real Dug results through bdc-assist's interceptor, one per bdc-assist
// stub keyword (its tool). fixtures/kg/ is what the API sends (one entry per tool call);
// fixtures/graph/ is fromKgList of each, made by npm run fixtures. Only tests import this.
import cytoscape from 'cytoscape'

import { toElements } from './views/elements'
import type { KgGraph } from './model/types'
import { fromKgList, type KgWireEntry } from './model/wire'

// by tool: what the API sends, and merged
const byTool = (files: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(files).map(([path, json]) => [path.replace(/^.*\/|\.json$/g, ''), json]))
export const currentKg = byTool(import.meta.glob('./fixtures/kg/*.json', { eager: true, import: 'kg' })) as Record<
  string,
  KgWireEntry[]
>
export const current = byTool(import.meta.glob('./fixtures/graph/*.json', { eager: true, import: 'default' })) as Record<
  string,
  KgGraph
>

// what the API sends, per tool
export const studiesKg = currentKg.find_studies // asthma: 5 studies through their top variables
export const cohortKg = currentKg.find_cohort // asthma + COPD: 3 studies covering both
export const bmiKg = currentKg.find_variables // body mass index: every variable on the same 3 concepts
export const relatedKg = currentKg.explain_concept // asthma's related concepts: a star, no variables
export const mf4Kg = currentKg.get_variable // one Framingham variable, its study and 2 concepts

// the same, merged (fromKgList), as stored in fixtures/graph/
export const STUDIES = current.find_studies
export const COHORT = current.find_cohort // three seeds: asthma and two COPD concepts
export const BMI = current.find_variables
export const RELATED = current.explain_concept
export const MF4 = current.get_variable
// asthma's studies and the asthma + COPD cohort, as one answer's two calls: 3 seeds, the cohort's
// 3 studies shared (each has variables on two seeds), the 5 asthma studies not
export const MIXED = fromKgList([...studiesKg, ...cohortKg])!

export const ASTHMA = 'MONDO:0004979'
export const COPD = 'MONDO:0005002'
export const COPD_EARLY = 'MONDO:0011751' // COPD, severe early onset
export const CAMP = 'phs004733.v1.p1' // Childhood Asthma Management Program: 3 asthma variables, asthma only
export const ROMICAT = 'phs004665.v1.p1' // in the cohort: an asthma and a COPD variable (none on both)
export const ICARE = 'phs004679.v1.p1' // in the cohort: 3 asthma and 3 early-onset COPD variables

/** A call's entries with their seeds taken away: a graph nobody asked about. */
export const unseeded = (kg: KgWireEntry[]): KgWireEntry[] => kg.map(({ seeds: _, ...entry }) => entry)

export const count = (g: KgGraph, type: string) => g.nodes.filter((n) => n.type === type).length

/** The calls' graphs merged and drawn bundled (as Radial and Force draw them by
 * default), in a headless Cytoscape, not laid out yet. */
export function bundledCy(...calls: KgWireEntry[][]): cytoscape.Core {
  return cytoscape({ headless: true, elements: toElements(fromKgList(calls.flat())!, true) })
}

/** The left and right edges of the nodes' positions. */
export function span(nodes: cytoscape.NodeCollection): [number, number] {
  const xs = nodes.map((n) => n.position('x'))
  return [Math.min(...xs), Math.max(...xs)]
}
