import { useAuiState } from '@assistant-ui/react'
import { lazy, Suspense, useSyncExternalStore } from 'react'

import { MessageErrorBoundary } from '@/components/bdc/message-error-boundary'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

// "Email…" in an answer's menu, next to Export as Markdown (design/email-export.html): a dialog picks this answer or the whole
// conversation, with or without its graphs; the email is copied (HTML + plain text, see
// lib/email-export.tsx) and, unless "Copy only", the mail client opens with the subject for
// the user to paste into. A mailto: body can't carry HTML or images, and long ones get cut.

// The answer whose Email was picked. The dialog lives outside the message (mounted once,
// EmailDialog): an older answer's action bar goes away when the pointer leaves the answer,
// e.g. into the dialog, and would take a dialog inside it along.
let target: string | null = null
const listeners = new Set<() => void>()
const setTarget = (id: string | null) => {
  target = id
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Opens the Email dialog for this answer: for its "Email…" item in the action bar's menu.
 * After the menu has closed, so the focus it hands back to its trigger doesn't land after
 * the dialog has taken it. */
export function useOpenEmail() {
  const id = useAuiState((s) => s.message.id)
  return () => void setTimeout(() => setTarget(id))
}

const EmailChoices = lazy(() => import('@/components/bdc/email-choices'))

// instead of the choices when part of the conversation can't be read (say, a malformed graph in
// an imported one)
const CANT_EMAIL = (
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Can't email this conversation</DialogTitle>
      <DialogDescription>Part of it couldn't be read.</DialogDescription>
    </DialogHeader>
  </DialogContent>
)

/** Mount once inside the runtime provider. */
export function EmailDialog() {
  const answerId = useSyncExternalStore(subscribe, () => target)
  const close = () => setTarget(null)
  return (
    <Dialog open={answerId !== null} onOpenChange={(open) => !open && close()}>
      {answerId !== null && (
        <Suspense fallback={null}>
          <MessageErrorBoundary key={answerId} fallback={CANT_EMAIL}>
            <EmailChoices answerId={answerId} onClose={close} />
          </MessageErrorBoundary>
        </Suspense>
      )}
    </Dialog>
  )
}
