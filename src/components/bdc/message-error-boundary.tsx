import { Component, type ReactNode } from 'react'

/** Around one message's content (or anything else that renders saved conversation data): a
 * part that throws while rendering, say a malformed graph in an imported conversation, costs
 * that piece, not the whole app. `fallback` shows instead; by default a note that the message
 * couldn't be shown. */
export class MessageErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return this.props.fallback ?? <p className="text-muted-foreground text-sm">This message couldn't be shown.</p>
  }
}
