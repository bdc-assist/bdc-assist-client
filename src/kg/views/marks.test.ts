import { describe, expect, it } from 'vitest'

import { KG_CSS, mix, textOn } from './marks'

describe('KG_CSS', () => {
  it('follows the --kg-* properties, with the defaults as fallbacks', () => {
    expect(KG_CSS.concept).toBe('var(--kg-concept, #d97706)')
  })

  it('draws variables and bands each in their own blue; Flow bands translucent', () => {
    expect(KG_CSS.variable).toBe('var(--kg-variable, #1e40af)')
    expect(KG_CSS.band).toBe('var(--kg-band, #5983d6)')
    expect(KG_CSS.flowBand).toBe(`color-mix(in srgb, ${KG_CSS.band} 45%, transparent)`)
  })
})

describe('mix and textOn', () => {
  it('mixes in RGB, clamped to 0..1', () => {
    expect(mix('#000000', 'rgb(200, 100, 50)', 0.5)).toBe('rgb(100, 50, 25)')
    expect(mix('#000000', '#ffffff', 2)).toBe('rgb(255, 255, 255)')
  })

  it('picks black text on light colours, white on dark', () => {
    expect(textOn('#fde047')).toBe('#0a0a0a')
    expect(textOn('rgb(30, 64, 175)')).toBe('#fafafa')
  })
})
