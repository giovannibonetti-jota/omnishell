// interpreter/roc-cell.js as the server renderer runs it: a Worker compiles
// no wasm at run time, so each bundle a role names was imported compiled at
// deploy (prepare-worker.ts writes the map) and is looked up by its path.
import bundles from '@omnishell/roc-bundles'
import { rocBundle } from '../interpreter/roc-cell.js'

export { BUNDLE, cellName, FUEL, HEADER, IMPORTS, rocBundle } from '../interpreter/roc-cell.js'

export function loadBundle(url) {
  const at = new URL(url, 'https://release.invalid').pathname.replace(/\/_immutable-[0-9a-f]{64}-/, '/')
  const module = bundles[at]
  if (module === undefined) return Promise.reject(new Error(`the Roc bundle ${at} was not compiled at startup`))
  return rocBundle(module)
}
