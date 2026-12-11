import type { AsyncStorageLike } from '@assistant-ui/core/react'

import type { ExportedConversation, StoredMessages, StoredThread } from '@/lib/conversation-export'

// Saved conversations stay in the browser. assistant-ui's localStorage thread-list adapter keeps
// the list at `${STORAGE_PREFIX}threads` and each conversation's messages at
// `${STORAGE_PREFIX}messages:<id>`; this is the storage it writes through.

export const STORAGE_PREFIX = 'bdc-assist:'

// the one conversation kept before there was a list: dropped, not migrated
const OLD_KEY = 'bdc-assist:thread:v1'

/** The browser's localStorage, or null where it's unavailable (merely reading
 * it throws when site data is blocked). */
export function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

// the conversation open at the last visit, reopened on load
const OPEN_KEY = `${STORAGE_PREFIX}open`

/** The id of the conversation that was open last, if any. */
export function readOpenConversation(storage: Storage | null): string | undefined {
  try {
    return storage?.getItem(OPEN_KEY) ?? undefined
  } catch {
    return undefined
  }
}

/** Remembers the open conversation; none for a new one that has no messages yet. */
export function saveOpenConversation(storage: Storage | null, id: string | undefined) {
  try {
    if (id) storage?.setItem(OPEN_KEY, id)
    else storage?.removeItem(OPEN_KEY)
  } catch {
    // not remembered: the next visit starts a new conversation
  }
}

/** Where a conversation's messages are kept (the adapter's key for them). */
export const messagesKey = (remoteId: string) => `${STORAGE_PREFIX}messages:${remoteId}`

/** About how much localStorage a site gets, in characters (browsers count UTF-16 code units). */
export const STORAGE_QUOTA = 5 * 1024 * 1024

/** Whether saving is stuck on a full storage, and how many characters the unsaved writes
 * add: about what has to be freed, since a full storage has next to nothing left. A new
 * object only when it changes (for useSyncExternalStore). */
export type StorageStatus = { full: boolean; needed: number }

export type ConversationStorage = AsyncStorageLike & {
  status(): StorageStatus
  subscribe(listener: () => void): () => void
  /** A key's current value, unsaved or stored, read synchronously. */
  peek(key: string): string | null
  /** Characters this site's localStorage holds (keys and values). */
  usage(): number
}

/** A write refused because storage is full (Firefox has its own name for it). */
function isQuotaError(err: unknown): boolean {
  return (
    err instanceof DOMException &&
    (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  )
}

/** `storage` for the thread-list adapter. Where storage is missing or a write
 * fails (private mode, blocked site data, full), the value is kept in memory
 * instead: conversations still work, they just aren't kept after a reload.
 * When a write fails because storage is full, the status says so, and every
 * removal retries the unsaved writes, so freeing space saves them. */
export function createConversationStorage(storage: Storage | null): ConversationStorage {
  // values that couldn't be written; newer than whatever storage holds
  const memory = new Map<string, string>()
  const listeners = new Set<() => void>()
  let status: StorageStatus = { full: false, needed: 0 }
  try {
    storage?.removeItem(OLD_KEY)
  } catch {
    // nothing to forget
  }

  const stored = (key: string) => {
    try {
      return storage?.getItem(key) ?? null
    } catch {
      return null
    }
  }
  const setStatus = (full: boolean) => {
    // the unsaved values, less what they'd replace
    let needed = 0
    if (full) for (const [k, v] of memory) needed += k.length + v.length - (stored(k)?.length ?? 0)
    if (full === status.full && needed === status.needed) return
    status = { full, needed: Math.max(needed, 0) }
    for (const l of listeners) l()
  }
  // writes `value`, or keeps it in memory when it can't be written (and says why)
  const write = (key: string, value: string): 'ok' | 'full' | 'failed' => {
    try {
      if (!storage) throw new Error('no storage')
      storage.setItem(key, value)
      memory.delete(key)
      return 'ok'
    } catch (err) {
      memory.set(key, value)
      return isQuotaError(err) ? 'full' : 'failed'
    }
  }
  const retry = () => {
    if (!status.full) return
    let full = false
    for (const [k, v] of [...memory]) if (write(k, v) === 'full') full = true
    setStatus(full)
  }

  return {
    async getItem(key) {
      return memory.has(key) ? memory.get(key)! : stored(key)
    },
    async setItem(key, value) {
      if (write(key, value) === 'full') setStatus(true)
      else retry() // it fit: maybe the earlier ones do now too
    },
    async removeItem(key) {
      memory.delete(key)
      try {
        storage?.removeItem(key)
      } catch {
        // gone from memory at least
      }
      retry()
    },
    status: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    peek: (key) => (memory.has(key) ? memory.get(key)! : stored(key)),
    usage() {
      let n = 0
      try {
        for (let i = 0; i < (storage?.length ?? 0); i++) {
          const k = storage!.key(i)
          if (k !== null) n += k.length + (storage!.getItem(k)?.length ?? 0)
        }
      } catch {
        // unreadable: count nothing
      }
      return n
    },
  }
}

/** The list of saved conversations (the adapter's key for it). */
export const THREADS_KEY = `${STORAGE_PREFIX}threads`

/** What import needs of the thread-list adapter: `initialize` lists a conversation first,
 * `rename` titles it. Going through it queues these writes with the adapter's own. */
export type ThreadAdapter = {
  initialize(remoteId: string): Promise<unknown>
  rename(remoteId: string, title: string): Promise<void>
}

const parsed = (raw: string | null): unknown => {
  try {
    return raw === null ? null : JSON.parse(raw)
  } catch {
    return null
  }
}
const savedList = (storage: Pick<ConversationStorage, 'peek'>): StoredThread[] => {
  const list = parsed(storage.peek(THREADS_KEY))
  return Array.isArray(list) ? list.filter((t) => typeof t?.remoteId === 'string') : []
}

/** Saved conversations with their messages, as export takes them: all of them in list order, or
 * `remoteIds` in that order. Left out: archived ones (the app has no view of them) and ones with
 * no saved messages. Unsaved values count, so what's exported is what's shown. */
export function readConversations(
  storage: Pick<ConversationStorage, 'peek'>,
  remoteIds?: readonly string[],
): ExportedConversation[] {
  const list = savedList(storage).filter((t) => (t.status ?? 'regular') === 'regular')
  const threads = remoteIds ? remoteIds.flatMap((id) => list.find((t) => t.remoteId === id) ?? []) : list
  return threads.flatMap((thread) => {
    const messages = parsed(storage.peek(messagesKey(thread.remoteId))) as StoredMessages | null
    return Array.isArray(messages?.messages) ? [{ thread, messages }] : []
  })
}

/** Saves the conversations that aren't here yet (by id, archived ones included) at the top of
 * the list, in their order, and counts what was added and skipped. Each one's messages are
 * written before its list entry, so a listed conversation has them. A full storage keeps the
 * writes in memory, as for any other. */
export async function importConversations(
  storage: ConversationStorage,
  adapter: ThreadAdapter,
  conversations: readonly ExportedConversation[],
): Promise<{ added: number; skipped: number }> {
  const here = new Set(savedList(storage).map((t) => t.remoteId))
  const added = conversations.filter((c) => !here.has(c.thread.remoteId))
  // initialize puts each one first, so the last goes in first
  for (const { thread, messages } of [...added].reverse()) {
    await storage.setItem(messagesKey(thread.remoteId), JSON.stringify(messages))
    await adapter.initialize(thread.remoteId)
    if (thread.title) await adapter.rename(thread.remoteId, thread.title)
  }
  return { added: added.length, skipped: conversations.length - added.length }
}
