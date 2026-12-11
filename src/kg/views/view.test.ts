import { describe, expect, it } from 'vitest'

import { viewChoices } from './view'
import { chd, related as connections, current, search } from '../test-fixtures'
import type { KgGraph } from '../model/types'

describe('viewChoices', () => {
  it('offers every view for concept → variable → study, Force first', () => {
    const { views, default: first } = viewChoices(chd as KgGraph)
    expect(Object.values(views).every((a) => a === true)).toBe(true)
    expect(first).toBe('force')
  })

  it('says why a view is missing: no seed, no studies', () => {
    expect(viewChoices(search as KgGraph).views).toMatchObject({
      radial: 'Needs a concept that was asked about',
      flow: 'Needs studies',
      force: true,
      list: true,
    })
    expect(viewChoices(connections as KgGraph).views).toMatchObject({ flow: 'Needs studies', radial: true })
  })

  it("offers what each of today's Dug tools gives (real results)", () => {
    const every = { radial: true, force: true, flow: true, list: true }
    for (const tool of ['find_studies', 'find_cohort', 'find_variables', 'get_variable'])
      expect([tool, viewChoices(current[tool]).views]).toEqual([tool, every])
    expect(viewChoices(current.explain_concept).views).toEqual({ ...every, flow: 'Needs studies' })
  })
})
