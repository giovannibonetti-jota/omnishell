import assert from 'node:assert/strict'
import fc from 'npm:fast-check@3.23.2'
import { exercise } from '../check-battery.ts'

// Snapcards' count-step, the cell pronto emitted and the bundle beside it.
const snapcards = new URL('../../snapcards/shell/handlers/', import.meta.url)
const source = await Deno.readTextFile(new URL('count-step.js', snapcards))
const bundle = await Deno.readFile(new URL('roc-cells.wasm', snapcards))
const jessie = (ceiling: number) => `({ context, event }, params) => {
  const held = Number(context.items[0]?.card_count ?? 5);
  const typed = String(event.value ?? "").trim();
  const asked = params.delta === 0 ? (typed === "" ? NaN : Number(typed)) : held + params.delta;
  return Number.isFinite(asked) ? Math.min(${ceiling}, Math.max(1, Math.round(asked))) : held;
};`
const inputs = fc.record({
  state: fc.record({ items: fc.array(fc.record({ card_count: fc.integer({ min: 1, max: 20 }) }), { minLength: 1, maxLength: 1 }) }),
  event: fc.record({ value: fc.option(fc.constantFrom('', '3', ' 4.6 ', 'abc', '25'), { nil: undefined }) }, { requiredKeys: [] }),
})
const run = (reference: string) => exercise('shell/handlers/count-step.js', 'handler', source, inputs, { params: { delta: 1 } }, { numRuns: 200, seed: 7 }, undefined, [], undefined, bundle, reference)

Deno.test('a Roc cell is held to the Jessie it replaced on every drawn input', async () => {
  assert.equal((await run(jessie(20))).error, undefined)
  // One step short at the top: only the inputs at the ceiling tell them apart.
  assert.match((await run(jessie(19))).error ?? '', /the cell answers 20 where the Jessie it replaced answers 19/)
})
