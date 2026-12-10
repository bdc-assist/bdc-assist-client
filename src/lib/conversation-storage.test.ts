import { describe, expect, it } from 'vitest'

import type { ExportedConversation, StoredMessages } from '@/lib/conversation-export'
import {
  createConversationStorage,
  importConversations,
  messagesKey,
  readConversations,
  readOpenConversation,
  saveOpenConversation,
  THREADS_KEY,
  type ThreadAdapter,
} from '@/lib/conversation-storage'

/** Just enough of the Storage interface, backed by a Map; `full` makes writes throw. */
function memoryStorage(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries))
  const s = {
    full: false,
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (s.full) throw new DOMException('full', 'QuotaExceededError')
      map.set(k, v)
    },
    removeItem: (k: string) => void map.delete(k),
  }
  return s
}

describe('createConversationStorage', () => {
  it('reads and writes through to storage', async () => {
    const backing = memoryStorage()
    const storage = createConversationStorage(backing as unknown as Storage)
    await storage.setItem('a', '1')
    expect(backing.map.get('a')).toBe('1')
    expect(await storage.getItem('a')).toBe('1')
    await storage.removeItem('a')
    expect(await storage.getItem('a')).toBeNull()
  })

  it('drops the old single conversation', () => {
    const backing = memoryStorage({ 'bdc-assist:thread:v1': '{}', other: 'x' })
    createConversationStorage(backing as unknown as Storage)
    expect([...backing.map.keys()]).toEqual(['other'])
  })

  it('keeps a failed write in memory, newer than storage', async () => {
    const backing = memoryStorage({ a: 'old' })
    const storage = createConversationStorage(backing as unknown as Storage)
    backing.full = true
    await storage.setItem('a', 'new')
    expect(backing.map.get('a')).toBe('old')
    expect(await storage.getItem('a')).toBe('new')
    // once a write lands, storage is current again
    backing.full = false
    await storage.setItem('a', 'newer')
    backing.map.set('a', 'changed elsewhere')
    expect(await storage.getItem('a')).toBe('changed elsewhere')
  })

  it('works in memory without storage', async () => {
    const storage = createConversationStorage(null)
    await storage.setItem('a', '1')
    expect(await storage.getItem('a')).toBe('1')
    await storage.removeItem('a')
    expect(await storage.getItem('a')).toBeNull()
  })
})

describe('open conversation', () => {
  it('remembers the open conversation, and forgets it for a new one', () => {
    const backing = memoryStorage() as unknown as Storage
    expect(readOpenConversation(backing)).toBeUndefined()
    saveOpenConversation(backing, 'abc')
    expect(readOpenConversation(backing)).toBe('abc')
    saveOpenConversation(backing, undefined)
    expect(readOpenConversation(backing)).toBeUndefined()
  })

  it('does without storage', () => {
    saveOpenConversation(null, 'abc')
    expect(readOpenConversation(null)).toBeUndefined()
  })
})

describe('storage full', () => {
  /** A storage that refuses writes beyond `quota` characters, as a browser would. */
  function quotaStorage(quota: number) {
    const map = new Map<string, string>()
    const used = () => [...map].reduce((n, [k, v]) => n + k.length + v.length, 0)
    return {
      map,
      get length() {
        return map.size
      },
      key: (i: number) => [...map.keys()][i] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (used() - (map.has(k) ? k.length + map.get(k)!.length : 0) + k.length + v.length > quota) {
          throw new DOMException('full', 'QuotaExceededError')
        }
        map.set(k, v)
      },
      removeItem: (k: string) => void map.delete(k),
    }
  }

  it('reports full with what the unsaved write needs, and saves it once space is freed', async () => {
    const backing = quotaStorage(30)
    const storage = createConversationStorage(backing as unknown as Storage)
    const seen: boolean[] = []
    storage.subscribe(() => seen.push(storage.status().full))
    await storage.setItem('old', 'x'.repeat(17)) // 20 characters
    await storage.setItem('new', 'y'.repeat(17)) // 20 more: doesn't fit
    expect(storage.status()).toEqual({ full: true, needed: 20 })
    expect(storage.peek('new')).toBe('y'.repeat(17))
    expect(storage.usage()).toBe(20)
    await storage.removeItem('old')
    expect(storage.status()).toEqual({ full: false, needed: 0 })
    expect(backing.map.get('new')).toBe('y'.repeat(17))
    expect(seen).toEqual([true, false])
  })

  it('keeps the same status object while nothing changes', async () => {
    const storage = createConversationStorage(quotaStorage(100) as unknown as Storage)
    const before = storage.status()
    await storage.setItem('a', '1')
    expect(storage.status()).toBe(before)
  })

  it("isn't full when storage is merely unavailable", async () => {
    const storage = createConversationStorage(null)
    await storage.setItem('a', '1')
    expect(storage.status().full).toBe(false)
  })
})

const repo = (q: string): StoredMessages => ({
  headId: 'u',
  messages: [{ message: { id: 'u', role: 'user', content: [{ type: 'text', text: q }] }, parentId: null }],
})
const listed = (s: { map: Map<string, string> }) =>
  (JSON.parse(s.map.get(THREADS_KEY) ?? '[]') as { remoteId: string; title?: string }[]).map((t) =>
    t.title ? `${t.remoteId}:${t.title}` : t.remoteId,
  )

/** A stored list of conversations, each with its messages unless `noMessages`. */
function saved(threads: { remoteId: string; status?: string }[], noMessages: string[] = []) {
  const entries: Record<string, string> = { [THREADS_KEY]: JSON.stringify(threads) }
  for (const t of threads) if (!noMessages.includes(t.remoteId)) entries[messagesKey(t.remoteId)] = JSON.stringify(repo(t.remoteId))
  return memoryStorage(entries)
}

/** Like assistant-ui's localStorage adapter: initialize puts the conversation first, rename titles it. */
function fakeAdapter(storage: ReturnType<typeof createConversationStorage>) {
  const hadMessages: boolean[] = []
  const list = () => JSON.parse(storage.peek(THREADS_KEY) ?? '[]') as { remoteId: string; title?: string }[]
  const adapter: ThreadAdapter = {
    async initialize(id) {
      hadMessages.push(storage.peek(messagesKey(id)) !== null)
      await storage.setItem(THREADS_KEY, JSON.stringify([{ remoteId: id, status: 'regular' }, ...list()]))
    },
    async rename(id, title) {
      await storage.setItem(THREADS_KEY, JSON.stringify(list().map((t) => (t.remoteId === id ? { ...t, title } : t))))
    },
  }
  return { adapter, hadMessages }
}

const incoming = (remoteId: string, title?: string): ExportedConversation => ({
  thread: { remoteId, status: 'regular', ...(title && { title }) },
  messages: repo(remoteId),
})

describe('readConversations', () => {
  it('reads saved conversations in list order, regular ones only', () => {
    const backing = saved([{ remoteId: 'b', status: 'regular' }, { remoteId: 'x', status: 'archived' }, { remoteId: 'a' }])
    const read = readConversations(createConversationStorage(backing as unknown as Storage))
    expect(read.map((c) => c.thread.remoteId)).toEqual(['b', 'a'])
    expect(read[0].messages).toEqual(repo('b'))
  })

  it('reads the given ids in the given order', () => {
    const backing = saved([{ remoteId: 'b' }, { remoteId: 'a' }])
    const storage = createConversationStorage(backing as unknown as Storage)
    expect(readConversations(storage, ['a', 'b']).map((c) => c.thread.remoteId)).toEqual(['a', 'b'])
  })

  it('skips ids with no saved messages', () => {
    const backing = saved([{ remoteId: 'new' }, { remoteId: 'a' }], ['new'])
    const storage = createConversationStorage(backing as unknown as Storage)
    expect(readConversations(storage, ['gone', 'new', 'a']).map((c) => c.thread.remoteId)).toEqual(['a'])
    expect(readConversations(storage).map((c) => c.thread.remoteId)).toEqual(['a'])
  })

  it('reads unsaved values too', async () => {
    const backing = saved([{ remoteId: 'a' }], ['a'])
    const storage = createConversationStorage(backing as unknown as Storage)
    backing.full = true
    await storage.setItem(messagesKey('a'), JSON.stringify(repo('kept in memory')))
    expect(readConversations(storage)[0].messages).toEqual(repo('kept in memory'))
  })
})

describe('importConversations', () => {
  it('imports new conversations to the top, in file order, with their titles', async () => {
    const backing = saved([{ remoteId: 'old', status: 'regular' }])
    const storage = createConversationStorage(backing as unknown as Storage)
    const { adapter } = fakeAdapter(storage)
    const result = await importConversations(storage, adapter, [incoming('n1', 'One'), incoming('n2', 'Two')])
    expect(result).toEqual({ added: 2, skipped: 0 })
    expect(listed(backing)).toEqual(['n1:One', 'n2:Two', 'old'])
    expect(JSON.parse(backing.map.get(messagesKey('n2'))!)).toEqual(repo('n2'))
  })

  it('skips conversations already saved, archived ones too', async () => {
    const backing = saved([{ remoteId: 'a', status: 'archived' }])
    const before = new Map(backing.map)
    const storage = createConversationStorage(backing as unknown as Storage)
    const { adapter } = fakeAdapter(storage)
    expect(await importConversations(storage, adapter, [incoming('a', 'Changed')])).toEqual({ added: 0, skipped: 1 })
    expect(backing.map).toEqual(before)
  })

  it('writes the messages before the list entry', async () => {
    const storage = createConversationStorage(memoryStorage() as unknown as Storage)
    const { adapter, hadMessages } = fakeAdapter(storage)
    await importConversations(storage, adapter, [incoming('n1'), incoming('n2')])
    expect(hadMessages).toEqual([true, true])
  })
})
