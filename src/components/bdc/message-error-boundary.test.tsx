// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

import { MessageErrorBoundary } from '@/components/bdc/message-error-boundary'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('MessageErrorBoundary', () => {
  it('shows a note instead of a message part that throws', async () => {
    const Boom = () => {
      throw new Error('bad part')
    }
    const el = document.createElement('div')
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    await act(async () =>
      createRoot(el).render(
        <MessageErrorBoundary>
          <Boom />
        </MessageErrorBoundary>,
      ),
    )
    quiet.mockRestore()
    expect(el.textContent).toBe("This message couldn't be shown.")
  })

  it('shows the message when nothing throws', async () => {
    const el = document.createElement('div')
    await act(async () => createRoot(el).render(<MessageErrorBoundary>Hello.</MessageErrorBoundary>))
    expect(el.textContent).toBe('Hello.')
  })
})

describe('MessageErrorBoundary fallback', () => {
  it('shows the given fallback instead', async () => {
    const Boom = () => {
      throw new Error('bad graph')
    }
    const el = document.createElement('div')
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    await act(async () =>
      createRoot(el).render(
        <MessageErrorBoundary fallback={<p>Can't email this conversation.</p>}>
          <Boom />
        </MessageErrorBoundary>,
      ),
    )
    quiet.mockRestore()
    expect(el.textContent).toBe("Can't email this conversation.")
  })
})
