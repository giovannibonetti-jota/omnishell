import assert from 'node:assert/strict'
import { prepareWorker, roleFactory } from '../server/prepare-worker.ts'
import { evaluateRole } from '../interpreter/jessie.js'

Deno.test('startup role factories isolate request closures and reject global retention', async () => {
  const factory = await evaluateRole(roleFactory('let value; (input) => { const previous = value; value = input; return previous; }', 'handler'))
  const first = factory()
  assert.equal(first('secret'), undefined)
  assert.equal(first('next'), 'secret')
  assert.equal(factory()('other request'), undefined)
  const global = await evaluateRole(roleFactory('(value) => { globalThis.retained = value; }', 'handler'))
  assert.throws(() => global()('secret'), TypeError)
  const renderer = await evaluateRole(roleFactory('export default (ctx) => ctx.label', 'renderer'))
  assert.equal(renderer()({ label: 'rendered' }), 'rendered')
})

Deno.test('worker startup resolves Statechart and preserves role grants', async () => {
  const root = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${root}/public/shell/handlers`, { recursive: true })
    await Deno.writeTextFile(`${root}/public/shell/shell.json`, JSON.stringify({ routes: [{files: {handlers: ['shell/handlers/step.js']}}], endowments: {'shell/handlers/step.js': ['Statechart']} }))
    await Deno.writeTextFile(`${root}/public/shell/handlers/step.js`, '({ context }) => context')
    await prepareWorker(`${root}/public`, `${root}/generated`)
    const startup = await import(`file://${root}/generated/jessie-startup.js`)
    assert.equal(typeof startup.SAFE_ENDOWMENTS.Statechart, 'function')
    const roles = JSON.parse(await Deno.readTextFile(`${root}/generated/roles.json`))
    assert.deepEqual(roles[0].endowments, ['Statechart'])
  } finally {
    await Deno.remove(root, { recursive: true })
  }
})

Deno.test('worker startup imports each Roc cell bundle compiled, and the server loader answers from it', async () => {
  const root = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${root}/public/shell/handlers`, { recursive: true })
    await Deno.writeTextFile(`${root}/public/shell/shell.json`, JSON.stringify({ routes: [{ files: { handlers: ['shell/handlers/count-step.js', 'shell/handlers/plain.js'] } }] }))
    // A cell pronto emitted (Snapcards' count-step) and the bundle beside it.
    const snapcards = new URL('../../snapcards/shell/handlers/', import.meta.url)
    await Deno.copyFile(new URL('count-step.js', snapcards), `${root}/public/shell/handlers/count-step.js`)
    await Deno.copyFile(new URL('roc-cells.wasm', snapcards), `${root}/public/shell/handlers/roc-cells.wasm`)
    await Deno.writeTextFile(`${root}/public/shell/handlers/plain.js`, '({ context }) => context')
    await prepareWorker(`${root}/public`, `${root}/generated`)
    const map = await Deno.readTextFile(`${root}/generated/roc-bundles.js`)
    assert.match(map, /"\/shell\/handlers\/roc-cells\.wasm": b0/)
    // As the CompiledWasm rule hands it over: a module, not bytes.
    const module = await WebAssembly.compile(await Deno.readFile(`${root}/generated/roc/shell/handlers/roc-cells.wasm`))
    const { rocBundle } = await import('../interpreter/roc-cell.js')
    const cells = await rocBundle(module)
    assert.equal(cells('count-step')({ context: { items: [{ card_count: 5 }] }, event: {}, params: { delta: 3 } }), 8)
  } finally {
    await Deno.remove(root, { recursive: true })
  }
})
