import { describe, expect, it } from 'vitest'

import { viewChoices } from './view'
import { bmiKg, current, RELATED, STUDIES, unseeded } from '../test-fixtures'
import { fromKgList } from '../model/wire'

describe('viewChoices', () => {
  it('offers every view for concept → variable → study, Force first', () => {
    const { views, default: first } = viewChoices(STUDIES)
    expect(Object.values(views).every((a) => a === true)).toBe(true)
    expect(first).toBe('force')
  })

  it('says why a view is missing: no seed, no studies', () => {
    expect(viewChoices(fromKgList(unseeded(bmiKg))!).views).toMatchObject({
      radial: 'Needs a concept that was asked about',
      force: true,
    })
    expect(viewChoices(RELATED).views).toMatchObject({ flow: 'Needs studies', radial: true })
  })

  it("offers what each of today's Dug tools gives (real results)", () => {
    const every = { radial: true, force: true, flow: true, list: true }
    for (const tool of ['find_studies', 'find_cohort', 'find_variables', 'get_variable'])
      expect([tool, viewChoices(current[tool]).views]).toEqual([tool, every])
    expect(viewChoices(current.explain_concept).views).toEqual({ ...every, flow: 'Needs studies' })
  })
})
