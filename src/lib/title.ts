import { createSimpleTitleAdapter } from '@assistant-ui/react'

import { config } from '@/lib/runtime-config'

// Conversation titles written by the server's model (POST /title), with the cut-off first
// question as the fallback.

type TitleMessage = {
  readonly role: string
  readonly content: readonly { readonly type: string; readonly text?: string }[]
}

// the server's limits
const MAX_CHARS = 20_000
const MAX_MESSAGES = 200

/** The request's chat history: each user and assistant message's text parts joined, none for
 * data parts; messages without text are left out. Over the server's limit, the first question
 * and the latest messages: the server keeps the last ones, and titles from the first question
 * and the latest. */
export function historyOf(messages: readonly TitleMessage[]) {
  const history = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: m.role,
      content: m.content
        .flatMap((p) => (p.type === 'text' ? (p.text ?? '') : []))
        .join('')
        .slice(0, MAX_CHARS),
    }))
    .filter((m) => m.content.trim())
  if (history.length <= MAX_MESSAGES) return history
  const first = history.findIndex((m) => m.role === 'user')
  const latest = history.slice(-(MAX_MESSAGES - 1))
  return first === -1 || first >= history.length - latest.length ? history.slice(-MAX_MESSAGES) : [history[first], ...latest]
}

/** The model's title for `messages`; throws when there's none to be had. */
export async function requestTitle(messages: readonly TitleMessage[]): Promise<string> {
  const chat_history = historyOf(messages)
  if (!chat_history.length) throw new Error('nothing to title')
  const res = await fetch(`${config.apiUrl}/title`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_history }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const { title } = (await res.json()) as { title?: unknown }
  if (typeof title !== 'string' || !title.trim()) throw new Error('empty title')
  return title.trim()
}

const simple = createSimpleTitleAdapter()

/** assistant-ui's title adapter: a title from the first question and its answer. */
export function createTitleAdapter(): ReturnType<typeof createSimpleTitleAdapter> {
  return {
    async generateTitle(messages) {
      const question = messages.find((m) => m.role === 'user')
      const answer = messages.find((m) => m.role === 'assistant')
      // assistant-ui first asks while the answer is still running (it's left out of `messages`
      // then) and skips the after-answer ask once a title exists, so no title here, not the
      // question's, is what lets the real one come
      if (!question || !answer) return question ? '' : simple.generateTitle(messages)
      try {
        return await requestTitle([question, answer])
      } catch {
        return simple.generateTitle(messages)
      }
    },
  }
}

/** What the list shows for a conversation with no title yet (the first answer is still coming;
 * the model titles it after): the first question, cut as the simple title cuts it, read from
 * the saved messages (`raw`). Setting it as the title would stop the model's title. */
export function untitledLabel(raw: string | null): string | undefined {
  try {
    const items = (JSON.parse(raw ?? '') as { messages?: { message?: TitleMessage }[] }).messages ?? []
    const text = items
      .find((i) => i.message?.role === 'user')
      ?.message?.content.find((p) => p.type === 'text')
      ?.text?.trim()
    return text ? cutTitle(text) : undefined
  } catch {
    return undefined
  }
}

/** A question cut to 50 characters, as assistant-ui's simple title cuts it: what shows for a
 * new conversation until the model titles it. */
export function cutTitle(text: string): string {
  const t = text.trim()
  return t.length > 50 ? `${t.slice(0, 47)}...` : t
}
