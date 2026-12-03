# Changelog

## 1.0.0 (2026-12-03)

First release.

- `context_status` tool: tokens used, window size, percent full, and whether a compaction is scheduled.
- `compact_now` tool: schedules a compaction for the end of Claude's turn, with an optional `focus` and an optional `continue_with` note that's sent back afterwards so Claude resumes on its own.
- A message from the user, or pressing Esc, before the compaction starts cancels it, and Claude is told.
- If the user writes while the compaction is running, the continue note is attached to their message instead of being dropped.
- Toasts for compacted, skipped and cancelled.
- Subagents are told the tools work on the main session only.
