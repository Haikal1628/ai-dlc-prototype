# antislop, pinned copy

Rules against generic design, copy and comments, from https://github.com/miqdadbadjuber/anti-slop (MIT, see `LICENSE`).

- Release 4.1.4, commit `39f240b9d6fbc435ea77ab640dfd1b1df9dc54af`.
- `core.md` is upstream's `skills/antislop/SKILL.md`; every other file is `skills/antislop-<name>/SKILL.md`. All unchanged.
- `src/antislop.ts` says which agent gets which file, and leaves out what is meant for a person at a
  chat: in `core.md` how to update and the question "during or after", in `ui.md` the question for a design reference.
  Smaller "ask the user" remarks stay in the text; the prompts (`src/prompts.ts`, `SLOP`) tell the agents to decide instead.
- Not copied: `antislop-pixel` and `contrast-check.py`, which need a shell (no agent has one), and the `references/` folders.

The agents run with the person's own plugins and skills off (`--safe-mode`), so this copy is the only one they see
(PRD SEC-05: skills are pinned). To move to a newer release: read its changes first, replace the files, then update the
release above and the checksums in `test/antislop.test.ts`.
