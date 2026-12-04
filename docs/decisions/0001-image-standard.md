# 0001: Adopting the bdc-assist image standard

Nov 30, 2026. Step 3 of `bdc-assist/ci` `STANDARD.md`, including the one application change it requires.

| Choice | Why |
| --- | --- |
| The API URL and reveal mode come from `/config.json`, fetched once at startup (`src/lib/runtime-config.ts`, a top-level `await` so `App.tsx` builds its adapter with the result). | Spec: Vite bakes `VITE_*` in at build time, which breaks one image everywhere; the chart mounts `/config.json` from a ConfigMap. |
| Precedence: `/config.json`, then `VITE_API_URL` / `VITE_REVEAL`, then `http://127.0.0.1:8010`. A missing file, a 404, a network error, no answer within 3 s (`AbortSignal.timeout`, since the first render waits for it), or anything but a JSON object with string values falls through, with a `console.warn` outside dev. | `npm run dev` and the stub-server workflow keep working unchanged. The image build sets no `VITE_*`, so in a container only `/config.json` counts. |
| The module is `src/lib/runtime-config.ts`, not `src/config.ts`. | `@/config` would sit next to the existing `src/config/` folder. |
| `deploy/nginx.conf`: SPA fallback to `index.html`; `/config.json` served with `no-store` (404 if not mounted); `/assets/` immutable; `index.html` `no-cache`; `GET /healthz` returns 200. | Browsers never cache the config (a ConfigMap file mounted with `subPath` still only changes when the pod restarts, so the chart restarts the pod on a config change); a deploy's new asset hashes load; probes have a fixed path. |
| Runs as UID `10001` (`USER 10001` over nginx-unprivileged's 101). | Spec: every image runs as `10001`. Tested with a read-only root and `/tmp` tmpfs. |
| The runtime stage runs `apk upgrade --no-cache` (as root, before `USER 10001`). | `nginxinc/nginx-unprivileged` had not been rebuilt since Oct 19, 2026; its Alpine packages carried a fixable CRITICAL (`brotli-libs`) that fails the image build, plus 19 fixable HIGHs. After the upgrade Trivy finds none. Decided Nov 30. Caveat: CI's layer cache reuses this layer until the base digest changes. |
