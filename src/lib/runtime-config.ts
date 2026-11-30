// Per-environment settings, read once at startup from /config.json. A deployment mounts that file
// (from a ConfigMap), so one image runs everywhere; Vite would bake VITE_* in at build time.
// Without it (npm run dev): VITE_API_URL / VITE_REVEAL, then the local defaults.
export type RuntimeConfig = { apiUrl: string; reveal?: string }

async function load(): Promise<Partial<RuntimeConfig>> {
  try {
    const res = await fetch('/config.json', { cache: 'no-store' })
    return res.ok ? await res.json() : {}
  } catch {
    return {} // no file, or an HTML fallback page instead of JSON
  }
}

const file = await load()

export const config: RuntimeConfig = {
  // demo_services.sh runs bdc-assist on :8010; the stub server is on :8011
  apiUrl: file.apiUrl ?? import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8010',
  reveal: file.reveal ?? import.meta.env.VITE_REVEAL,
}
