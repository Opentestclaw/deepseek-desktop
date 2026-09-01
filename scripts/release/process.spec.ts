import { describe, expect, it } from 'vitest'
import { attempt } from './process.ts'

describe('release process helpers', () => {
  it('captures native-build output beyond the Node default buffer', () => {
    const bytes = 2 * 1024 * 1024
    const result = attempt(process.execPath, ['-e', `process.stdout.write('x'.repeat(${String(bytes)}))`])

    expect(result.status).toBe(0)
    expect(Buffer.byteLength(result.stdout)).toBe(bytes)
    expect(result.stderr).toBe('')
  })
})
