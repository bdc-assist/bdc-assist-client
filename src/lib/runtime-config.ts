// Per-environment settings, read once at startup from /config.json. A deployment mounts that file
// (from a ConfigMap), so one image runs everywhere; Vite would bake VITE_* in at build time.
// Without it (npm run dev): VITE_API_URL / VITE_REVEAL / VITE_SIDE_PANEL_URL, then the local defaults
// (sidePanelUrl's only in dev).
// sidePanelUrl: bdc-side-panel, which drafts the BDC site's forms; undefined (set empty) for no form prefill.
export type RuntimeConfig = { apiUrl: string; reveal?: string; sidePanelUrl?: string }

// The first render waits for this fetch, so a stalled request must not leave the page blank.
const TIMEOUT_MS = 3000

async function load(): Promise<Record<string, unknown>> {
  try {
    const res = await fetch('/config.json', { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json: unknown = await res.json()
    if (json !== null && typeof json === 'object') return json as Record<string, unknown>
    throw new Error('not a JSON object')
  } catch (e) {
    // npm run dev has no /config.json; anywhere else this means the chat would call the local default
    if (!import.meta.env.DEV) console.warn(`/config.json unusable (${e}); falling back to built-in defaults`)
    return {}
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
const file = await load()

export const config: RuntimeConfig = {
  // demo_services.sh runs bdc-assist on :8010; the stub server is on :8011
  apiUrl: str(file.apiUrl) ?? import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8010',
  reveal: str(file.reveal) ?? import.meta.env.VITE_REVEAL,
  // demo_services.sh runs bdc-side-panel on :8012, its stub is on :8013; "" turns form prefill off. The local
  // default is for npm run dev only: a deployed page calling 127.0.0.1 can make the browser ask the user for
  // local network access, so a deployment without the setting has no form prefill.
  sidePanelUrl:
    (str(file.sidePanelUrl) ??
      import.meta.env.VITE_SIDE_PANEL_URL ??
      (import.meta.env.DEV ? 'http://127.0.0.1:8012' : '')) ||
    undefined,
}
