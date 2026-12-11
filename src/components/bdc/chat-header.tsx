import { useAuiState } from '@assistant-ui/react'
import { useEffect } from 'react'

import { FormMenu } from '@/components/bdc/form-prefill/form-menu'
import { NewConversation } from '@/components/bdc/new-conversation'
import { SidebarToggle } from '@/components/bdc/sidebar-toggle'
import { ThemeToggle } from '@/components/bdc/theme-toggle'
import { SIDE_PANEL_URL } from '@/lib/side-panel'
import { cutTitle } from '@/lib/title'

/** The bar above the thread: sidebar toggle and New conversation on the left, the open
 * conversation's title in the middle (none for a new one; the browser tab shows it too), the
 * theme toggle on the right (with bdc-side-panel, the form menu before it).
 * The thread scrolls below it, so nothing sits over the text. */
export function ChatHeader() {
  const saved = useAuiState(
    (s) => s.threads.threadItems.find((t) => t.id === s.threads.mainThreadId)?.title ?? '',
  )
  // until the model titles a new conversation (after its first answer): its first question
  const question = useAuiState(
    (s) => s.thread.messages.find((m) => m.role === 'user')?.content.flatMap((p) => (p.type === 'text' ? [p.text] : []))[0] ?? '',
  )
  const title = saved || cutTitle(question)
  // the browser tab follows the conversation
  useEffect(() => {
    document.title = title ? `BDC Assist · ${title}` : 'BDC Assist'
  }, [title])
  return (
    <header className="flex h-10 shrink-0 items-center gap-1 border-b px-2">
      {/* equal side widths keep the title centred */}
      <div className="flex w-18 items-center gap-1">
        <SidebarToggle />
        <NewConversation />
      </div>
      <h1 className="min-w-0 flex-1 truncate text-center text-sm font-medium">{title}</h1>
      <div className="flex w-18 justify-end gap-1">
        {SIDE_PANEL_URL && <FormMenu />}
        <ThemeToggle />
      </div>
    </header>
  )
}
