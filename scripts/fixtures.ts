// npm run fixtures: refresh src/kg/fixtures/ from a bdc-assist checkout (../bdc-assist, or
// BDC_ASSIST=<path>). kg/<keyword>.json: bdc-assist's tests/fixtures/kg/, copied as they are
// (what the done event carries for each stub keyword: { kg, sources }). graph/<keyword>.json:
// fromKgList of each, the client's merged graph; tests check fromKgList still makes it, so after
// a change to wire.ts, run this and review the diff. legacy/: the previous Dug server's, kept by
// hand (see src/kg/test-fixtures.ts); only its graphs are remade.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { fromKgList } from '../src/kg/model/wire.ts'

const root = resolve(import.meta.dirname, '..')
const from = join(resolve(root, process.env.BDC_ASSIST ?? '../bdc-assist'), 'tests/fixtures/kg')
const out = join(root, 'src/kg/fixtures')

const files = readdirSync(from).filter((f) => f.endsWith('.json'))
if (!files.length) throw new Error(`no fixtures in ${from}`)
for (const dir of ['kg', 'graph']) {
  rmSync(join(out, dir), { recursive: true, force: true }) // a keyword bdc-assist dropped goes too
  mkdirSync(join(out, dir))
}
const merge = (kg: string, graph: string) =>
  writeFileSync(graph, JSON.stringify(fromKgList(JSON.parse(readFileSync(kg, 'utf8')).kg), null, 1) + '\n')
for (const f of files) {
  copyFileSync(join(from, f), join(out, 'kg', f))
  merge(join(from, f), join(out, 'graph', f))
  console.log(f)
}
for (const f of readdirSync(join(out, 'legacy/kg'))) merge(join(out, 'legacy/kg', f), join(out, 'legacy/graph', f))
