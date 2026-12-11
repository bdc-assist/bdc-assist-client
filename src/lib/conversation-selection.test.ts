import { describe, expect, it } from 'vitest'

import { useConversationSelection } from '@/lib/conversation-selection'

describe('useConversationSelection', () => {
  it('ticks, unticks, and forgets on cancel', () => {
    const s = useConversationSelection.getState()
    s.start()
    s.toggle('a')
    s.toggle('b')
    s.toggle('a')
    expect(useConversationSelection.getState()).toMatchObject({ selecting: true, selected: ['b'] })
    s.cancel()
    expect(useConversationSelection.getState()).toMatchObject({ selecting: false, selected: [] })
  })
})
