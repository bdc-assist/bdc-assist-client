import { create } from 'zustand'

/** Select mode in the conversation list: whether it's on, and the conversations ticked
 * (remote ids, in the order ticked). Shared by the list, its bar and the sidebar footer. */
type Selection = {
  selecting: boolean
  selected: readonly string[]
  start(): void
  toggle(remoteId: string): void
  cancel(): void
}

export const useConversationSelection = create<Selection>()((set) => ({
  selecting: false,
  selected: [],
  start: () => set({ selecting: true, selected: [] }),
  toggle: (remoteId) =>
    set((s) => ({
      selected: s.selected.includes(remoteId) ? s.selected.filter((id) => id !== remoteId) : [...s.selected, remoteId],
    })),
  cancel: () => set({ selecting: false, selected: [] }),
}))
