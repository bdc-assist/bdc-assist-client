// When a saved conversation was last used, and the sidebar heading for that.

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** The sidebar heading for a conversation last used at `date`, counting local calendar days
 * back from `now`. No date (nothing saved yet) counts as today. */
export function dateGroupLabel(date: Date | undefined, now: Date): string {
  if (!date) return 'Today'
  // rounded: a day is 23 or 25 hours across a clock change
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'A few days ago'
  if (days < 14) return 'A week ago'
  if (days < 31) return 'Weeks ago'
  const month = date.toLocaleString('en-US', { month: 'long' })
  return date.getFullYear() === now.getFullYear() ? month : `${month} ${date.getFullYear()}`
}

// parsing a conversation is heavy; its stored string only changes when it is saved
// shortcut: keeps each conversation's last raw string alive, fine for localStorage-sized data
const cache = new Map<string, { raw: string; date: Date | undefined }>()

/** The latest `createdAt` among a conversation's saved messages (`raw` is the stored value
 * under `key`), or undefined when there is none or it can't be read. */
export function lastActivity(key: string, raw: string | null): Date | undefined {
  if (raw === null) {
    cache.delete(key)
    return undefined
  }
  const hit = cache.get(key)
  if (hit?.raw === raw) return hit.date
  let latest = NaN
  try {
    const messages = (JSON.parse(raw) as { messages?: unknown })?.messages
    if (Array.isArray(messages)) {
      for (const m of messages) {
        const t = Date.parse(m?.message?.createdAt)
        if (t > latest || Number.isNaN(latest)) latest = t
      }
    }
  } catch {
    // unreadable: no date
  }
  const date = Number.isNaN(latest) ? undefined : new Date(latest)
  cache.set(key, { raw, date })
  return date
}
