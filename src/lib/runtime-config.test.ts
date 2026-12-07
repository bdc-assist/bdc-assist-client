import { afterEach, expect, it, vi } from 'vitest'

const fallback = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8010'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetModules() // runtime-config reads /config.json once, at import
})

// imports runtime-config fresh, with fetch answering `reply` (a Response, or an error to reject with)
async function configWith(reply: Response | Error) {
  vi.stubGlobal('fetch', vi.fn(async () => { if (reply instanceof Error) throw reply; return reply }))
  return (await import('./runtime-config')).config
}

it('reads apiUrl, reveal and sidePanelUrl from /config.json, with a timeout on the fetch', async () => {
  const config = await configWith(
    Response.json({ apiUrl: 'https://api.example', reveal: 'after-check', sidePanelUrl: 'https://panel.example' }),
  )
  expect(config).toEqual({ apiUrl: 'https://api.example', reveal: 'after-check', sidePanelUrl: 'https://panel.example' })
  expect(fetch).toHaveBeenCalledWith('/config.json', expect.objectContaining({ signal: expect.any(AbortSignal) }))
})

it.each([
  ['an HTML fallback page', new Response('<!doctype html>')],
  ['a 404', new Response('', { status: 404 })],
  ['JSON null', Response.json(null)],
  ['a non-string apiUrl', Response.json({ apiUrl: 42 })],
  ['a network error', new TypeError('Failed to fetch')],
  ['a timeout', new DOMException('signal timed out', 'TimeoutError')],
])('falls back on %s', async (_, reply) => {
  expect((await configWith(reply)).apiUrl).toBe(fallback)
})

it('turns form prefill off with an empty sidePanelUrl', async () => {
  expect((await configWith(Response.json({ apiUrl: 'https://api.example', sidePanelUrl: '' }))).sidePanelUrl).toBeUndefined()
})

it('falls back to VITE_SIDE_PANEL_URL, then the local bdc-side-panel in dev only', async () => {
  vi.stubEnv('VITE_SIDE_PANEL_URL', 'http://127.0.0.1:8013')
  expect((await configWith(new Response('', { status: 404 }))).sidePanelUrl).toBe('http://127.0.0.1:8013')
  vi.resetModules()
  vi.unstubAllEnvs()
  vi.stubEnv('VITE_SIDE_PANEL_URL', undefined)
  expect((await configWith(new Response('', { status: 404 }))).sidePanelUrl).toBe('http://127.0.0.1:8012')
  vi.resetModules()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubEnv('DEV', false)
  expect((await configWith(new Response('', { status: 404 }))).sidePanelUrl).toBeUndefined()
})

it('warns outside dev when /config.json is unusable, and stays quiet in dev', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await configWith(new Response('', { status: 404 }))
  expect(warn).not.toHaveBeenCalled()
  vi.resetModules()
  vi.stubEnv('DEV', false)
  await configWith(new Response('', { status: 404 }))
  expect(warn).toHaveBeenCalledOnce()
})
