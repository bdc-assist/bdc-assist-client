import { describe, expect, it } from 'vitest'

import { dateGroupLabel, lastActivity } from '@/lib/conversation-dates'

const now = new Date(2026, 11, 10, 15, 30) // 10 Dec 2026, local
const daysBack = (n: number, h = 12) => new Date(2026, 11, 10 - n, h)

describe('dateGroupLabel', () => {
  it('puts no date, today and the future under Today', () => {
    expect(dateGroupLabel(undefined, now)).toBe('Today')
    expect(dateGroupLabel(daysBack(0, 0), now)).toBe('Today') // midnight
    expect(dateGroupLabel(new Date(2026, 11, 10, 23, 59), now)).toBe('Today')
    expect(dateGroupLabel(daysBack(-1), now)).toBe('Today')
  })

  it('counts local calendar days, not 24-hour spans', () => {
    const late = new Date(2026, 11, 10, 0, 5)
    expect(dateGroupLabel(new Date(2026, 11, 9, 23, 59), late)).toBe('Yesterday')
    expect(dateGroupLabel(daysBack(1, 0), now)).toBe('Yesterday')
    expect(dateGroupLabel(new Date(2026, 11, 8, 23, 59), late)).toBe('A few days ago')
  })

  it.each([
    [1, 'Yesterday'],
    [2, 'A few days ago'],
    [6, 'A few days ago'],
    [7, 'A week ago'],
    [13, 'A week ago'],
    [14, 'Weeks ago'],
    [30, 'Weeks ago'],
    [31, 'November'], // 9 Nov
  ])('%i days back is %s', (n, label) => {
    expect(dateGroupLabel(daysBack(n), now)).toBe(label)
  })

  it('names the month, with the year only when it is not this year', () => {
    expect(dateGroupLabel(new Date(2026, 9, 3), now)).toBe('October')
    expect(dateGroupLabel(new Date(2025, 8, 20), now)).toBe('September 2025')
    expect(dateGroupLabel(new Date(2025, 11, 20), now)).toBe('December 2025')
  })
})

const stored = (...createdAt: string[]) =>
  JSON.stringify({ headId: 'a', messages: createdAt.map((c, i) => ({ message: { id: `${i}`, createdAt: c }, parentId: null })) })

describe('lastActivity', () => {
  it('takes the latest createdAt', () => {
    const raw = stored('2026-01-02T10:00:00.000Z', '2026-03-04T10:00:00.000Z', '2026-02-01T10:00:00.000Z')
    expect(lastActivity('k1', raw)?.toISOString()).toBe('2026-03-04T10:00:00.000Z')
  })

  it('is undefined for a missing, broken or dateless value', () => {
    expect(lastActivity('k2', null)).toBeUndefined()
    expect(lastActivity('k2', 'not json')).toBeUndefined()
    expect(lastActivity('k2', '{}')).toBeUndefined()
    expect(lastActivity('k2', stored('garbage', ''))).toBeUndefined()
    expect(lastActivity('k2', JSON.stringify({ messages: [null, { message: {} }] }))).toBeUndefined()
  })

  it('ignores invalid dates next to valid ones', () => {
    expect(lastActivity('k3', stored('garbage', '2026-01-02T10:00:00.000Z'))?.toISOString()).toBe('2026-01-02T10:00:00.000Z')
  })

  it('reuses the result for the same stored string and re-reads when it changes', () => {
    const raw = stored('2026-01-02T10:00:00.000Z')
    expect(lastActivity('k4', raw)).toBe(lastActivity('k4', raw))
    expect(lastActivity('k4', stored('2026-05-02T10:00:00.000Z'))?.getMonth()).toBe(4)
    expect(lastActivity('k4', null)).toBeUndefined()
  })
})
