import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { batchSchema, MAX_BATCH } from './ingestSchema'

// The ingest contract, pinned down when zod went from 3 to 4 (2026-12).
// Zod 4 changed defaults, error messages and number/datetime checks; these
// cases are the payloads real proxies send, so they must keep parsing.

// Shape built by packages/proxy/src/proxy.ts: JSON.stringify drops the
// undefined errorCode / projectId / customerLabel before it reaches us.
const fromProxy = {
  serverName: 'filesystem',
  toolName: 'read_file',
  model: 'claude-sonnet-4-6',
  inputTokens: 12,
  outputTokens: 480,
  latencyMs: 37,
  success: true,
  calledAt: new Date('2026-12-16T09:30:00.123Z').toISOString(),
  sessionId: '6c1f8a43-3a8e-4bd4-9a39-2f7d1d0c1e55',
}

describe('ingest batch schema', () => {
  test('accepts what the proxy sends, unchanged', () => {
    const parsed = batchSchema.safeParse([fromProxy])
    assert.ok(parsed.success, JSON.stringify(parsed.error?.issues))
    assert.deepEqual(parsed.data[0], fromProxy)
  })

  test('fills model and success when an old client leaves them out', () => {
    const { model: _m, success: _s, ...bare } = fromProxy
    const parsed = batchSchema.safeParse([bare])
    assert.ok(parsed.success)
    assert.equal(parsed.data[0].model, 'claude-sonnet-4-6')
    assert.equal(parsed.data[0].success, true)
  })

  test('keeps a failed call with its error code', () => {
    const parsed = batchSchema.safeParse([{ ...fromProxy, success: false, errorCode: '-32603' }])
    assert.ok(parsed.success)
    assert.equal(parsed.data[0].success, false)
    assert.equal(parsed.data[0].errorCode, '-32603')
  })

  test('drops unknown fields instead of rejecting the call', () => {
    const parsed = batchSchema.safeParse([{ ...fromProxy, somethingNew: 1 }])
    assert.ok(parsed.success)
    assert.equal('somethingNew' in parsed.data[0], false)
  })

  test(`accepts ${MAX_BATCH} calls and rejects ${MAX_BATCH + 1}`, () => {
    assert.ok(batchSchema.safeParse(Array(MAX_BATCH).fill(fromProxy)).success)
    assert.equal(batchSchema.safeParse(Array(MAX_BATCH + 1).fill(fromProxy)).success, false)
  })

  test('rejects counts that are not whole, non-negative numbers', () => {
    for (const inputTokens of [-1, 1.5, '12', null]) {
      assert.equal(batchSchema.safeParse([{ ...fromProxy, inputTokens }]).success, false, String(inputTokens))
    }
  })

  test('rejects a calledAt that is not an ISO timestamp', () => {
    for (const calledAt of ['yesterday', '2026-12-16', '16/12/2026 09:30']) {
      assert.equal(batchSchema.safeParse([{ ...fromProxy, calledAt }]).success, false, calledAt)
    }
  })

  test('rejects names and labels over their length limits', () => {
    assert.equal(batchSchema.safeParse([{ ...fromProxy, serverName: 'x'.repeat(101) }]).success, false)
    assert.equal(batchSchema.safeParse([{ ...fromProxy, customerLabel: 'x'.repeat(81) }]).success, false)
  })

  test('keeps the { formErrors, fieldErrors } error body that 400 responses carry', () => {
    const parsed = batchSchema.safeParse([{ ...fromProxy, toolName: undefined }])
    assert.equal(parsed.success, false)
    const flat = parsed.error!.flatten()
    assert.ok(Array.isArray(flat.formErrors))
    assert.equal(typeof flat.fieldErrors, 'object')
  })
})
