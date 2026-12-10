// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { asthmaCopd } from '@/kg/test-fixtures'
import { GRAPH_PART } from '@/lib/bdc-adapter'
import {
  EXPORT_FORMAT,
  exportFile,
  exportFileName,
  parseExportFile,
  type ExportedConversation,
  type StoredMessage,
} from '@/lib/conversation-export'

const DATE = new Date(2026, 11, 10)
type Part = StoredMessage['content'][number]
const text = (t: string): Part => ({ type: 'text', text: t })
const user = (id: string, t: string): StoredMessage => ({ id, role: 'user', content: [text(t)] })
const answer = (id: string, ...content: Part[]): StoredMessage => ({
  id,
  role: 'assistant',
  content,
  status: { type: 'complete', reason: 'stop' },
})
const item = (message: StoredMessage, parentId: string | null) => ({ message, parentId })
const graphPart: Part = { type: 'data', name: GRAPH_PART, data: { graph: asthmaCopd, parts: [] } }

// the second question was edited: two branches under a1, the newer one in view
const branched: ExportedConversation = {
  thread: { remoteId: 'c1', status: 'regular', title: 'Asthma studies' },
  messages: {
    headId: 'a2b',
    messages: [
      item(user('u1', 'What is BDC?'), null),
      item(answer('a1', text('A data ecosystem.')), 'u1'),
      item(user('u2a', 'Old question?'), 'a1'),
      item(answer('a2a', text('Old answer.')), 'u2a'),
      item(user('u2b', 'New question?'), 'a1'),
      item(answer('a2b', text('New answer.'), graphPart), 'u2b'),
    ],
  },
}
const conversation = (answerText: string, remoteId = 'c2', title = 'Plain'): ExportedConversation => ({
  thread: { remoteId, status: 'regular', title },
  messages: { headId: 'a', messages: [item(user('q', 'Hi?'), null), item(answer('a', text(answerText)), 'q')] },
})
const plain = conversation('Hello.')
// the page a person reads: everything before the data block
const readablePart = (file: string) => file.slice(0, file.indexOf('<script'))

describe('exportFile and parseExportFile', () => {
  it('round-trips conversations through the file', () => {
    expect(parseExportFile(exportFile([branched, plain], DATE))).toEqual({ conversations: [branched, plain] })
  })

  it('shows only the branch in view', () => {
    const page = readablePart(exportFile([branched], DATE))
    expect(page).toContain('New question?')
    expect(page).not.toContain('Old question?')
  })

  it('shows each graph as its studies table', () => {
    expect(readablePart(exportFile([branched], DATE))).toContain('Knowledge graph (List view)')
  })

  it('keeps </script> in message text inside the data block', () => {
    const evil = conversation('</script><script>alert(1)</script>')
    const file = exportFile([evil], DATE)
    expect(file.match(/<script/gi)).toHaveLength(1)
    expect(parseExportFile(file)).toEqual({ conversations: [evil] })
  })

  it('escapes raw HTML in answers', () => {
    const page = readablePart(exportFile([conversation('<img src=x onerror=alert(1)>')], DATE))
    expect(page).not.toContain('<img')
    expect(page).toContain('&lt;img')
  })

  it('blocks scripts with a CSP', () => {
    expect(exportFile([plain], DATE)).toContain(`content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"`)
  })

  it('says how to use it', () => {
    expect(exportFile([plain], DATE)).toContain(
      'To continue this conversation, open BDC Assist, then Import conversations.',
    )
    expect(exportFile([plain, branched], DATE)).toContain('To continue these conversations')
  })

  it('refuses what it cannot import', () => {
    const block = (json: string) =>
      `<html><script type="application/json" id="bdc-assist-conversations">${json}</script></html>`
    const ok = { format: EXPORT_FORMAT, version: 1, exported: '', conversations: [plain] }
    const file = (over: object) => block(JSON.stringify({ ...ok, ...over }))
    expect(parseExportFile('hello')).toEqual({ problem: 'not-export' })
    expect(parseExportFile(file({ format: 'other' }))).toEqual({ problem: 'not-export' })
    expect(parseExportFile(block('{not json'))).toEqual({ problem: 'damaged' })
    expect(parseExportFile(file({ version: '1' }))).toEqual({ problem: 'damaged' })
    expect(parseExportFile(file({ version: 2 }))).toEqual({ problem: 'newer' })
    expect(parseExportFile(file({ conversations: {} }))).toEqual({ problem: 'damaged' })
    expect(parseExportFile(file({ conversations: [] }))).toEqual({ problem: 'empty' })
    expect(parseExportFile(file({ conversations: [{ ...plain, thread: {} }] }))).toEqual({ problem: 'damaged' })
    const noContent = { ...plain, messages: { messages: [{ message: { id: 'm', role: 'user' }, parentId: null }] } }
    expect(parseExportFile(file({ conversations: [plain, noContent] }))).toEqual({ problem: 'damaged' })
    const badPart = { ...plain, messages: { messages: [item({ id: 'm', role: 'user', content: ['hi'] } as never, null)] } }
    expect(parseExportFile(file({ conversations: [badPart] }))).toEqual({ problem: 'damaged' })
    const badParent = { ...plain, messages: { messages: [{ message: user('m', 'hi'), parentId: 3 }] } }
    expect(parseExportFile(file({ conversations: [badParent] }))).toEqual({ problem: 'damaged' })
  })

  it('keeps the first of two conversations with one id', () => {
    const copy = { ...plain, thread: { ...plain.thread, title: 'Copy' } }
    expect(parseExportFile(exportFile([plain, copy], DATE))).toEqual({ conversations: [plain] })
  })
})

describe('exportFileName', () => {
  const titled = (title?: string): ExportedConversation => ({ ...plain, thread: { remoteId: 'c2', title } })

  it('names the file', () => {
    expect(exportFileName([titled('Asthma: studies/TOPMed?')], DATE)).toBe('Asthma studies TOPMed.html')
    expect(exportFileName([titled('???')], DATE)).toBe('bdc-assist-conversation-2026-12-10.html')
    expect(exportFileName([titled(undefined)], DATE)).toBe('bdc-assist-conversation-2026-12-10.html')
    expect(exportFileName([titled('x'.repeat(300))], DATE)).toBe('x'.repeat(100) + '.html')
    expect(exportFileName([plain, branched], DATE)).toBe('bdc-assist-conversations-2026-12-10.html')
  })
})

describe('review fixes', () => {
  const fileOf = (conversations: unknown[]) =>
    `<script type="application/json" id="bdc-assist-conversations">${JSON.stringify({ format: EXPORT_FORMAT, version: 1, exported: '', conversations })}</script>`

  it('refuses messages with attachments (this app never makes them; they can break rendering)', () => {
    const attached = (attachments: unknown[]): ExportedConversation => ({
      ...plain,
      messages: { messages: [item({ ...user('m', 'hi'), attachments } as StoredMessage, null)] },
    })
    const image = { id: 'f', type: 'image', name: 'x.png', status: { type: 'complete' }, content: [], file: {} }
    expect(parseExportFile(fileOf([attached([image])]))).toEqual({ problem: 'damaged' })
    expect(parseExportFile(fileOf([attached({} as never)]))).toEqual({ problem: 'damaged' })
    expect(parseExportFile(fileOf([attached([])]))).toEqual({ conversations: [attached([])] })
  })

  it('still exports a conversation whose graph it cannot draw', () => {
    const broken = conversation('Hello.', 'c3', 'Broken graph')
    broken.messages.messages[1].message = answer('a', text('See the graph.'), { type: 'data', name: GRAPH_PART, data: null })
    const file = exportFile([plain, broken], DATE)
    expect(readablePart(file)).toContain('Hello.')
    expect(readablePart(file)).toContain('"Broken graph" can\'t be shown here. Import this file into BDC Assist to see it.')
    expect(parseExportFile(file)).toEqual({ conversations: [plain, broken] })
  })
})
