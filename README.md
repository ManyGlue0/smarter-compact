# smarter-compact

A Claude Code mod that lets Claude manage its own context. It gives Claude two tools: one to check how full its context window is, and one to compact the conversation itself, with an optional note to itself so it picks the work back up right after.

## Why

A long session that goes quiet (Claude waiting on a background server, a long build, or you taking a break) lets the prompt cache expire. The next message then pays for the whole history again. Claude Code's idle compaction doesn't fire while a background task is running, which is exactly when sessions tend to sit idle.

With smarter-compact, Claude can see that its context is large and that a natural break is coming, and compact *before* going quiet, so the next message starts from a short summary instead of the full history.

## What Claude gets

| Tool | What it does |
| --- | --- |
| `context_status` | Returns tokens used, the window size, percent full, and whether a compaction is already scheduled. |
| `compact_now` | Schedules a compaction (the same as `/compact`) that runs as soon as Claude's current turn ends. |

`compact_now` takes two optional inputs:

- **`focus`**: what the summary must keep, passed as `/compact <focus>`.
- **`continue_with`**: a note Claude writes to itself. It's sent back as a message right after the compaction, so Claude resumes on its own (for example: "Resume: finish the auth refactor; tests still failing in session.test.ts; dev server running on :3000").

The guidance on *when* to compact lives in the tool descriptions: at a natural break, with a large context, and never in the middle of a multi-step edit. Native auto-compact is left alone and still covers running out of room.

## How it behaves

- **It waits for the turn to end.** A compaction can't run mid-turn, so `compact_now` queues it and it runs as soon as Claude finishes the reply.
- **You can cancel it by writing.** If you send a message before the compaction starts, it's cancelled, you get a toast, and Claude is told the context was *not* compacted.
- **Esc cancels it too.** Interrupting the turn drops the pending compaction.
- **The continue note is never lost.** If you write while the compaction is already running, the note is attached to your message (marked to be read first), so Claude gets both in one turn.
- **Toasts tell you what happened:** compacted (with the focus), skipped, or cancelled.
- **Main session only.** A subagent calling the tools is told they work on the main session only.

## Requirements

Claude Code with mod (function hooks) support. Tested on Claude Code 2.1.310 and 2.1.333. Mods are an early-access feature, so the API may change between releases.

## Install

This repository is its own plugin marketplace (see `.claude-plugin/marketplace.json`), so Claude Code installs the mod straight from it.

At the prompt of a Claude Code terminal session:

```
/plugin install smarter-compact --marketplace ManyGlue0/smarter-compact
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```
claude plugin install smarter-compact --marketplace ManyGlue0/smarter-compact
```

In the desktop app, where `/plugin` doesn't run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `ManyGlue0/smarter-compact`, then **Add plugin**.

To turn it off or remove it, open `/plugin`. To get a newer version later, run `claude plugin update smarter-compact`.

## Tip: tell Claude to use it

Claude decides when to compact. To make it a habit in every project, add a line like this to your `~/.claude/CLAUDE.md`:

```
- Manage your own context using the smarter-compact mod.
```

## Development

```
claude --plugin-dir ./smarter-compact      # run a session with the mod loaded from this folder
claude plugin validate ./smarter-compact   # check the manifest and hooks module
claude plugin test ./smarter-compact       # run hooks/register.test.ts
```

The mod is one hooks module, `hooks/register.ts`. When Claude Code loads the mod from a folder, it writes the API's type declarations to `.claude-plugin/types/` (git-ignored), and `tsconfig.json` extends them, so `tsc -p .` type-checks the module.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
