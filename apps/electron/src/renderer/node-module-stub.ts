/** Browser stub for the vendored Loader's Node-only createRequire import. */

export function createRequire(): never {
  throw new Error('electron renderer: Node module loading is unavailable')
}
