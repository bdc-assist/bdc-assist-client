import { describe, expect, it } from 'vitest'

import { shapeOf } from './shape'
import { bmiKg, MF4, RELATED, STUDIES, unseeded } from '../test-fixtures'
import { fromKgList } from './wire'

describe('shapeOf', () => {
  it('says what a graph contains (real Dug results)', () => {
    expect(shapeOf(STUDIES)).toEqual({ seeds: 1, variables: true, studies: true, interConceptLinks: false })
    expect(shapeOf(MF4)).toEqual({ seeds: 1, variables: true, studies: true, interConceptLinks: false }) // the variable
    expect(shapeOf(RELATED)).toMatchObject({ seeds: 1, variables: false, interConceptLinks: true })
    expect(shapeOf(fromKgList(unseeded(bmiKg))!)).toMatchObject({ seeds: 0, variables: true, studies: true })
  })
})
