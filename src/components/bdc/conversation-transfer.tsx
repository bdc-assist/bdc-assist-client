import { useAui, useAuiState } from '@assistant-ui/react'
import { DownloadIcon, ListChecksIcon, UploadIcon } from 'lucide-react'
import { useRef } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { exportFile, exportFileName, MAX_IMPORT_BYTES, parseExportFile } from '@/lib/conversation-export'
import { useConversationSelection } from '@/lib/conversation-selection'
import { importConversations, readConversations } from '@/lib/conversation-storage'
import { conversations, conversationStorage } from '@/lib/conversations'

// Export and import of saved conversations: a conversation's menu, select mode and the sidebar
// footer export into one .html file (conversation-export.ts), which Import reads back, here or
// in someone else's browser. All in the browser; nothing goes to the server.

/** Downloads the saved conversations `remoteIds` (every one when not given) as one file. */
export function exportConversations(remoteIds?: readonly string[]) {
  const picked = readConversations(conversationStorage, remoteIds)
  if (!picked.length) {
    toast.error('Nothing to export yet.')
    return
  }
  const now = new Date()
  const url = URL.createObjectURL(new Blob([exportFile(picked, now)], { type: 'text/html' }))
  const link = document.createElement('a')
  link.href = url
  link.download = exportFileName(picked, now)
  document.body.append(link)
  link.click()
  link.remove()
  // not at once: some browsers are still reading it when click() returns
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** The sidebar footer's "Select conversations": turns select mode on (tick boxes in the list,
 * and a bar to export the ticked ones), or off again. Hidden while there are none. */
export function SelectConversations() {
  const ids = useAuiState((s) => s.threads.threadIds)
  const { selecting, start, cancel } = useConversationSelection()
  if (!ids.length) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      className="w-full justify-start"
      aria-pressed={selecting}
      onClick={selecting ? cancel : start}
    >
      <ListChecksIcon />
      Select conversations
    </Button>
  )
}

/** The sidebar footer's "Export all conversations". Hidden while there are none. */
export function ExportAllConversations() {
  const ids = useAuiState((s) => s.threads.threadIds)
  if (!ids.length) return null
  return (
    <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => exportConversations()}>
      <DownloadIcon />
      Export all conversations
    </Button>
  )
}

const REFUSED = {
  'too-large': "It's too large to import (over 10 MB). Nothing was changed.",
  'not-export': "It isn't a BDC Assist export. Nothing was changed.",
  newer: 'It was made by a newer BDC Assist. Nothing was changed.',
  damaged: "It's damaged or incomplete. Nothing was changed.",
}

/** The sidebar footer's "Import conversations": picks an exported file and adds the
 * conversations that aren't here yet to the top of the list. */
export function ImportConversations() {
  const aui = useAui()
  const input = useRef<HTMLInputElement>(null)

  const importFile = async (file: File) => {
    const refuse = (why: keyof typeof REFUSED) =>
      void toast.error(`Couldn't import "${file.name}"`, { description: REFUSED[why] })
    if (file.size > MAX_IMPORT_BYTES) return refuse('too-large')
    let read
    try {
      read = parseExportFile(await file.text())
    } catch {
      return refuse('damaged')
    }
    if ('problem' in read) {
      if (read.problem !== 'empty') return refuse(read.problem)
      toast('Nothing to import', { description: 'The file has no conversations.' })
      return
    }
    const { added, skipped } = await importConversations(conversationStorage, conversations, read.conversations)
    await aui.threads().reload()
    if (!added) {
      const here = skipped === 1 ? 'This conversation is' : 'These conversations are'
      toast('Nothing new to import', { description: `${here} already here.` })
      return
    }
    const already = skipped === 1 ? '1 was already here and was skipped.' : `${skipped} were already here and were skipped.`
    toast.success(`Imported ${added} ${added === 1 ? 'conversation' : 'conversations'}`, {
      description: skipped ? already : undefined,
    })
  }

  return (
    <>
      <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => input.current?.click()}>
        <UploadIcon />
        Import conversations
      </Button>
      <input
        ref={input}
        type="file"
        accept=".html,text/html"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // so picking the same file again imports again
          if (file) void importFile(file)
        }}
      />
    </>
  )
}
