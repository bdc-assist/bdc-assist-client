import { toEmail, turnsOf, type EmailMessage } from '@/lib/email-export'

// The file "Export" downloads: one .html page that any browser shows as the conversations
// (the "Copy for email" rendering, each graph as its studies table), carrying the conversations
// exactly as they're stored in a JSON block that "Import conversations" reads back. Nothing in
// it runs: the data block isn't a script type a browser executes, and a CSP blocks the rest.

/** A message as assistant-ui stores it (only the fields read here are named). */
export type StoredMessage = EmailMessage & { readonly [key: string]: unknown }
/** A conversation's `bdc-assist:messages:<id>` value: every message, branches included. */
export type StoredMessages = {
  headId?: string | null
  messages: { message: StoredMessage; parentId: string | null }[]
}
/** A conversation's entry in the `bdc-assist:threads` list. */
export type StoredThread = { remoteId: string; status?: string; title?: string; [key: string]: unknown }
export type ExportedConversation = { thread: StoredThread; messages: StoredMessages }
export type ImportProblem = 'not-export' | 'newer' | 'damaged' | 'empty'

export const EXPORT_FORMAT = 'bdc-assist-conversations'
export const EXPORT_VERSION = 1
/** Bigger can't fit: a browser keeps about 5 million characters for the site. */
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024

const DATA_ID = 'bdc-assist-conversations'
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:"

/** The messages in view, first to last: from the head (the last message when none is saved)
 * up through the parents. */
export function headPath({ headId, messages }: StoredMessages): StoredMessage[] {
  const byId = new Map(messages.map((m) => [m.message.id, m]))
  const path: StoredMessage[] = []
  const seen = new Set<string>()
  let id = headId ?? messages.at(-1)?.message.id ?? null
  // stops at the first message, or at an unknown id or a loop in a damaged tree
  for (let item = id ? byId.get(id) : undefined; item && !seen.has(item.message.id); ) {
    seen.add(item.message.id)
    path.push(item.message)
    id = item.parentId ?? null
    item = id ? byId.get(id) : undefined
  }
  return path.reverse()
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// JSON that can sit inside <script>: no "</script>" or "<!--" can form in it
const scriptSafe = (json: string) =>
  json.replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
const day = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The whole file for `conversations`, exported on `date`. */
export function exportFile(conversations: readonly ExportedConversation[], date: Date): string {
  const one = conversations.length === 1
  const firstTitle = conversations[0]?.thread.title
  const title = one ? (firstTitle ? `BDC Assist: ${firstTitle}` : 'BDC Assist') : `BDC Assist: ${conversations.length} conversations`
  const long = date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
  const intro = `Exported from BDC Assist on ${long}. To continue ${one ? 'this conversation' : 'these conversations'}, open BDC Assist, then Import conversations.`
  const pages = conversations
    .map((c) => {
      try {
        return toEmail(turnsOf(headPath(c.messages), 'full', ''), {
          title: c.thread.title ?? '',
          date,
          graphs: true,
          graph: () => ({ table: true }),
        }).html
      } catch {
        // a part it can't render (a malformed graph): the data block below still carries it
        const name = c.thread.title ? `"${c.thread.title}"` : 'A conversation'
        return `<p style="font-family: Arial, Helvetica, sans-serif">${escapeHtml(`${name} can't be shown here. Import this file into BDC Assist to see it.`)}</p>`
      }
    })
    .join('\n<hr>\n')
  const data = { format: EXPORT_FORMAT, version: EXPORT_VERSION, exported: date.toISOString(), conversations }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
</head>
<body>
<p style="font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #8a8a8a">${escapeHtml(intro)}</p>
${pages}
<script type="application/json" id="${DATA_ID}">${scriptSafe(JSON.stringify(data))}</script>
</body>
</html>
`
}

/** The file's name: the conversation's title, or a dated name. */
export function exportFileName(conversations: readonly ExportedConversation[], date: Date): string {
  if (conversations.length !== 1) return `bdc-assist-conversations-${day(date)}.html`
  const name = (conversations[0].thread.title ?? '')
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .trim()
  return `${name || `bdc-assist-conversation-${day(date)}`}.html`
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isId = (v: unknown) => v === undefined || v === null || typeof v === 'string'
const isMessage = (m: unknown) =>
  isRecord(m) &&
  typeof m.id === 'string' &&
  (m.role === 'user' || m.role === 'assistant' || m.role === 'system') &&
  Array.isArray(m.content) &&
  m.content.every((p) => isRecord(p) && typeof p.type === 'string') &&
  // this app attaches no files, so any attachment is foreign (and a malformed one breaks rendering)
  (m.attachments === undefined || (Array.isArray(m.attachments) && m.attachments.length === 0))
const isConversation = (c: unknown): c is ExportedConversation =>
  isRecord(c) &&
  isRecord(c.thread) &&
  typeof c.thread.remoteId === 'string' &&
  isRecord(c.messages) &&
  isId(c.messages.headId) &&
  Array.isArray(c.messages.messages) &&
  c.messages.messages.every((i) => isRecord(i) && isMessage(i.message) && isId(i.parentId))

/** The conversations in an exported file, or why it can't be imported. All or nothing: one
 * malformed conversation refuses the file. A second conversation with the same id is dropped. */
export function parseExportFile(text: string): { conversations: ExportedConversation[] } | { problem: ImportProblem } {
  // parsed, never put in the page: nothing in the file runs
  const block = new DOMParser().parseFromString(text, 'text/html').getElementById(DATA_ID)
  if (!block) return { problem: 'not-export' }
  let data: unknown
  try {
    data = JSON.parse(block.textContent ?? '')
  } catch {
    return { problem: 'damaged' }
  }
  if (!isRecord(data) || data.format !== EXPORT_FORMAT) return { problem: 'not-export' }
  if (typeof data.version !== 'number') return { problem: 'damaged' }
  if (data.version > EXPORT_VERSION) return { problem: 'newer' }
  if (!Array.isArray(data.conversations)) return { problem: 'damaged' }
  if (!data.conversations.length) return { problem: 'empty' }
  if (!data.conversations.every(isConversation)) return { problem: 'damaged' }
  const ids = new Set<string>()
  const conversations = (data.conversations as ExportedConversation[]).filter(
    (c) => !ids.has(c.thread.remoteId) && !!ids.add(c.thread.remoteId),
  )
  return { conversations }
}
