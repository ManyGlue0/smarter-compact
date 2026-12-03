import type { EngineInterface, PromptOrigin, Register } from 'claude-code'

const STATUS_TOOL = 'mcp__smarter-compact__context_status'
const COMPACT_TOOL = 'mcp__smarter-compact__compact_now'

const STATUS_DESCRIPTION = `Returns how full your context window is: tokens used, window size and percent full, plus whether a compaction is already scheduled.

Check it before you start something long that leaves the session quiet, e.g. kicking off a background server, a long build or test run, or handing back to the user for a break. A large context (roughly 200K+ tokens) that sits idle while the prompt cache expires makes the next message expensive; compacting first with compact_now avoids that.`

const COMPACT_DESCRIPTION = `Schedules a compaction of this conversation (the same as /compact). It runs as soon as your current turn ends, so after calling this, finish your reply briefly and stop: do not call more tools.

When to use: your context is large (check context_status) AND you are at a natural break, e.g. about to wait on a background job, or a chunk of work is done and the next part doesn't need the full history. Don't compact in the middle of reasoning or a multi-step edit, and don't compact just because you crossed a threshold; native auto-compact still covers running out of room.

- focus (optional): what the summary must keep, passed as /compact <focus>. Name files, decisions, open problems and the current plan.
- continue_with (optional): a note to yourself, sent as a message right after compaction so you resume work immediately, e.g. "Resume: finish the auth refactor; tests still failing in session.test.ts; dev server running on :3000". Omit it to wait idle for the user.

If the user sends a message before the compaction runs, it is cancelled and you are told.`

type Pending = { focus?: string; continueWith?: string }

// The person (or their SDK host) typing, as opposed to notifications, peers or plugins.
const USER_ORIGINS: ReadonlySet<PromptOrigin['kind']> = new Set(['composer', 'bridge', 'sdk'])

const MAIN_ONLY =
  'smarter-compact works on the main session only: a subagent cannot read or compact its own context through this mod.'

const fmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}K` : `${n}`)

// Module state: a reload drops a pending compaction, which is fine (reloads happen only on edits).
let scheduled: Pending | undefined
let compacting: Pending | undefined
let userWroteDuringCompaction = false

async function runCompaction($: EngineInterface, attempt: number) {
  // Re-check: the user may have typed between the turn's end and now.
  const job = scheduled
  if (job === undefined) return
  compacting = job
  let result
  try {
    result = await $.session.compact(job.focus ? { instructions: job.focus } : {})
  } catch {
    compacting = undefined
    // Rejects while a turn still runs: give the engine a moment to settle, then retry.
    if (attempt < 10) $.clock.after(500, () => void runCompaction($, attempt + 1))
    else {
      scheduled = undefined
      $.ui.toast('Claude tried to compact the session, but it could not run.')
    }
    return
  }
  compacting = undefined
  scheduled = undefined
  if (result.skip !== undefined) {
    userWroteDuringCompaction = false
    $.ui.toast(`Compaction skipped: ${result.skip}`)
    return
  }
  $.ui.toast(job.focus ? `Claude compacted the session (focus: ${job.focus})` : 'Claude compacted the session')
  if (job.continueWith && !userWroteDuringCompaction) {
    await $.prompt.submit({
      text: `Your continue note, written before compacting:\n\n${job.continueWith}`,
    })
  }
  userWroteDuringCompaction = false
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'context_status',
      description: STATUS_DESCRIPTION,
      inputSchema: { type: 'object', properties: {} },
    })
    await $.tool.register({
      name: 'compact_now',
      description: COMPACT_DESCRIPTION,
      inputSchema: {
        type: 'object',
        properties: {
          focus: {
            type: 'string',
            description: 'What the compaction summary must keep (passed as /compact <focus>).',
          },
          continue_with: {
            type: 'string',
            description: 'A note sent to you right after compaction so you can resume. Omit to wait idle.',
          },
        },
      },
    })
    return next(e)
  })

  on('tool.call', { tool: STATUS_TOOL }, async ($, e) => {
    if (e.agentId !== undefined) return { result: MAIN_ONLY }
    const { context } = await $.session.usage()
    const used = context.tokens === undefined ? 'unknown (no response yet)' : `${fmt(context.tokens)} tokens`
    const lines = [
      `Context used: ${used}`,
      `Window: ${fmt(context.window)} tokens`,
      `Percent full: ${context.percent ?? 'unknown'}%`,
    ]
    if (scheduled) lines.push('A compaction is already scheduled for the end of this turn.')
    return { result: lines.join('\n') }
  })

  on('tool.call', { tool: COMPACT_TOOL }, ($, e) => {
    if (e.agentId !== undefined) return { result: MAIN_ONLY }
    const focus = typeof e.focus === 'string' && e.focus.trim() ? e.focus.trim() : undefined
    const continueWith =
      typeof e.continue_with === 'string' && e.continue_with.trim() ? e.continue_with.trim() : undefined
    scheduled = { focus, continueWith }
    return {
      result:
        'Compaction scheduled: it runs as soon as this turn ends. Wrap up your reply now without calling more tools.' +
        (continueWith ? ' Your continue_with note will be sent to you afterwards.' : ' No continue note: the session will wait for the user afterwards.'),
    }
  })

  on('turn.complete', async ($, e, next) => {
    const answer = await next(e)
    if (e.agentId === undefined && scheduled !== undefined) {
      if (e.isAborted) {
        // The user pressed Esc: they're back, so treat it like a new message.
        scheduled = undefined
        $.ui.toast('Pending compaction cancelled (turn interrupted).')
      } else {
        $.clock.after(0, () => void runCompaction($, 0))
      }
    }
    return answer
  })

  on('prompt.submit', ($, e, next) => {
    if (!USER_ORIGINS.has(e.origin.kind)) return next(e)
    if (scheduled !== undefined && compacting === undefined) {
      scheduled = undefined
      $.ui.toast('Pending compaction cancelled: you sent a message.')
      return next({
        ...e,
        context: [
          ...(e.context ?? []),
          'smarter-compact: the compaction you scheduled with compact_now was cancelled because the user sent this message before it ran. The context was NOT compacted.',
        ],
      })
    }
    if (compacting !== undefined && compacting.continueWith) {
      // The note rides on the user's message instead of arriving as a separate prompt.
      userWroteDuringCompaction = true
      return next({
        ...e,
        context: [
          ...(e.context ?? []),
          `smarter-compact: the user wrote this while your scheduled compaction was running. Read your continue note first, written before compacting; it holds the state you need to resume:\n\n${compacting.continueWith}`,
        ],
      })
    }
    return next(e)
  })
}
