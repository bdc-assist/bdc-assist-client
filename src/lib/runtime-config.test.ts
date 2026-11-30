import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules() // runtime-config reads /config.json once, at import
})

it('reads apiUrl and reveal from /config.json', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ apiUrl: 'https://api.example', reveal: 'after-check' })))
  const { config } = await import('./runtime-config')
  expect(config).toEqual({ apiUrl: 'https://api.example', reveal: 'after-check' })
})

it('falls back when /config.json is missing or not JSON', async () => {
  const fallback = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8010'
  vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>')))
  expect((await import('./runtime-config')).config.apiUrl).toBe(fallback)
  vi.resetModules()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
  expect((await import('./runtime-config')).config.apiUrl).toBe(fallback)
})
