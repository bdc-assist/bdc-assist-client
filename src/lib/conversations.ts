import { createLocalStorageAdapter } from '@assistant-ui/core/react'
import { toast } from 'sonner'

import { headPath } from '@/lib/conversation-export'
import { browserStorage, createConversationStorage, readConversations, STORAGE_PREFIX } from '@/lib/conversation-storage'
import { createTitleAdapter, requestTitle } from '@/lib/title'

// The app's saved conversations, shared by the app and the sidebar's export and import: the
// storage they're written through, and assistant-ui's thread-list adapter over it.

export const conversationStorage = createConversationStorage(browserStorage())

// several conversations, saved in this browser; each is titled by the model after its first answer
export const conversations = createLocalStorageAdapter({
  storage: conversationStorage,
  prefix: STORAGE_PREFIX,
  titleGenerator: createTitleAdapter(),
})

/** "Regenerate title": a title for the whole saved conversation, set through `rename` (the
 * thread-list item's, so it's saved and shown). Failing leaves the title and says so. */
export async function regenerateTitle(remoteId: string, rename: (title: string) => unknown): Promise<void> {
  try {
    const saved = readConversations(conversationStorage, [remoteId])[0]
    if (!saved) throw new Error('nothing saved')
    await rename(await requestTitle(headPath(saved.messages)))
  } catch {
    toast.error("Couldn't regenerate the title.")
  }
}
