import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readConversations } from '@/lib/conversation-storage'
import { regenerateTitle } from '@/lib/conversations'
import { createTitleAdapter, cutTitle, historyOf, requestTitle, untitledLabel } from '@/lib/title'

vi.mock('@/lib/runtime-config', () => ({ config: { apiUrl: 'http://api.test' } }))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/lib/conversation-storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/conversation-storage')>()),
  readConversations: vi.fn(),
}))

const { toast } = await import('sonner')

const msg = (role: string, ...content: { type: string; text?: string }[]) => ({ id: role, role, content })
const q = msg('user', { type: 'text', text: 'What is BDC?' })
const a = msg('assistant', { type: 'data', text: 'ignored' }, { type: 'text', text: 'A ' }, { type: 'text', text: 'platform.' })

const fetchMock = vi.fn()
const reply = (body: unknown, status = 200) => fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }))

beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  fetchMock.mockReset()
  vi.mocked(toast.error).mockReset()
  vi.mocked(readConversations).mockReset()
})

describe('historyOf', () => {
  it('keeps text parts only, joined, and skips messages without text', () => {
    expect(historyOf([q, msg('assistant', { type: 'data' }), a, msg('system', { type: 'text', text: 'x' })])).toEqual([
      { role: 'user', content: 'What is BDC?' },
      { role: 'assistant', content: 'A platform.' },
    ])
  })

  it('cuts a message at 20,000 characters and the list at 200 messages', () => {
    const long = msg('user', { type: 'text', text: 'x'.repeat(25_000) })
    expect(historyOf([long])[0].content).toHaveLength(20_000)
    expect(historyOf(Array.from({ length: 300 }, () => q))).toHaveLength(200)
  })

  it('over 200 messages, keeps the first question and the latest 199', () => {
    const turns = Array.from({ length: 300 }, (_, i) => msg(i % 2 ? 'assistant' : 'user', { type: 'text', text: `m${i}` }))
    const history = historyOf(turns)
    expect(history).toHaveLength(200)
    expect(history.map((m) => m.content)).toEqual(['m0', ...Array.from({ length: 199 }, (_, i) => `m${101 + i}`)])
  })
})

describe('requestTitle', () => {
  it('posts the history to /title and returns the title', async () => {
    reply({ title: 'About BDC' })
    expect(await requestTitle([q, a])).toBe('About BDC')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://api.test/title')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      chat_history: [
        { role: 'user', content: 'What is BDC?' },
        { role: 'assistant', content: 'A platform.' },
      ],
    })
  })

  it('throws on an error status, an empty title, or an empty history', async () => {
    reply({}, 503)
    await expect(requestTitle([q])).rejects.toThrow()
    reply({ title: '  ' })
    await expect(requestTitle([q])).rejects.toThrow()
    await expect(requestTitle([msg('user', { type: 'data' })])).rejects.toThrow()
  })
})

describe('createTitleAdapter', () => {
  const adapter = createTitleAdapter()

  it("returns the server's title for the first question and answer", async () => {
    reply({ title: 'About BDC' })
    const later = [q, a, msg('user', { type: 'text', text: 'And more?' })]
    expect(await adapter.generateTitle(later as never)).toBe('About BDC')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).chat_history).toHaveLength(2)
  })

  it('falls back to the cut-off question on a 503 or a network error', async () => {
    const question = msg('user', { type: 'text', text: 'y'.repeat(60) })
    const cut = `${'y'.repeat(47)}...`
    reply({}, 503)
    expect(await adapter.generateTitle([question, a] as never)).toBe(cut)
    fetchMock.mockRejectedValue(new TypeError('network'))
    expect(await adapter.generateTitle([question, a] as never)).toBe(cut)
  })

  it('waits for the answer: no title (and no request) while only the question is in', async () => {
    expect(await adapter.generateTitle([q] as never)).toBe('')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('regenerateTitle', () => {
  const saved = (messages: unknown[]) =>
    vi.mocked(readConversations).mockReturnValue([
      { thread: { remoteId: 't1' }, messages: { messages: messages.map((m, i) => ({ message: m, parentId: i ? 'x' : null })) } },
    ] as never)

  it('renames with the summary title', async () => {
    saved([{ ...q, id: 'x' }, { ...a, id: 'y' }])
    vi.mocked(readConversations).mockReturnValue([
      {
        thread: { remoteId: 't1' },
        messages: {
          headId: 'y',
          messages: [
            { message: { ...q, id: 'x' }, parentId: null },
            { message: { ...a, id: 'y' }, parentId: 'x' },
          ],
        },
      },
    ] as never)
    reply({ title: 'Summary' })
    const rename = vi.fn()
    await regenerateTitle('t1', rename)
    expect(rename).toHaveBeenCalledWith('Summary')
    expect(toast.error).not.toHaveBeenCalled()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).chat_history).toHaveLength(2)
  })

  it.each([
    ['nothing saved', () => vi.mocked(readConversations).mockReturnValue([])],
    ['a 503', () => (saved([q]), reply({}, 503))],
    ['a network error', () => (saved([q]), fetchMock.mockRejectedValue(new TypeError('network')))],
    ['an empty title', () => (saved([q]), reply({ title: '' }))],
  ])('toasts and does not rename on %s', async (_, setup) => {
    setup()
    const rename = vi.fn()
    await regenerateTitle('t1', rename)
    expect(rename).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith("Couldn't regenerate the title.")
  })
})

describe('untitledLabel', () => {
  const saved = (...texts: [string, string][]) =>
    JSON.stringify({
      messages: texts.map(([role, text], i) => ({
        message: { id: `m${i}`, role, content: [{ type: 'text', text }] },
        parentId: i ? `m${i - 1}` : null,
      })),
    })

  it('is the first question, cut as the simple title cuts it, while the model title is on its way', () => {
    expect(untitledLabel(saved(['user', '  What is BDC?  ']))).toBe('What is BDC?')
    const long = 'I am stuck in a login loop on BDC, who do I contact about it?'
    expect(untitledLabel(saved(['user', long], ['assistant', 'Contact the help desk.']))).toBe(`${long.slice(0, 47)}...`)
  })

  it('has nothing to show without a saved question', () => {
    expect(untitledLabel(null)).toBeUndefined()
    expect(untitledLabel('{not json')).toBeUndefined()
    expect(untitledLabel(saved(['assistant', 'Hello.']))).toBeUndefined()
  })
})

describe('cutTitle', () => {
  it('cuts a question to 50 characters the way the simple title does', () => {
    expect(cutTitle('  Short?  ')).toBe('Short?')
    expect(cutTitle('x'.repeat(51))).toBe(`${'x'.repeat(47)}...`)
    expect(cutTitle('x'.repeat(50))).toBe('x'.repeat(50))
  })
})
