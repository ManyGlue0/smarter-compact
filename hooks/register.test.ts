import { expect, test } from 'claude-code/testing'

const STATUS = 'mcp__smarter-compact__context_status'
const COMPACT = 'mcp__smarter-compact__compact_now'

test('context_status reports usage, and notes a scheduled compaction', async ($, on) => {
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 250_000, window: 1_000_000, percent: 25 }, rateLimits: [] },
  }))

  const before = await $.tool.call({ tool: STATUS })
  expect(before.result).toBe('Context used: 250K tokens\nWindow: 1000K tokens\nPercent full: 25%')

  const scheduled = await $.tool.call({ tool: COMPACT, focus: 'the auth refactor', continue_with: 'resume' })
  expect(String(scheduled.result)).toContain('Compaction scheduled')

  const after = await $.tool.call({ tool: STATUS })
  expect(String(after.result)).toContain('already scheduled')
})

test('subagents are told the tools work on the main session only', async $ => {
  const status = await $.tool.call({ tool: STATUS, agentId: 'a1' })
  expect(String(status.result)).toContain('main session only')

  const compact = await $.tool.call({ tool: COMPACT, agentId: 'a1' })
  expect(String(compact.result)).toContain('main session only')
})
