# G3 shared contract (approved by Alvien, 18 Dec 2026; PRD 0.73 §8.6 step 1)

Everything here lives in `packages/shared/src/aidlc` and is the only thing the engine (Haikal) and the web (code) both depend on.
Additive: old runs and old event lines stay valid, event schema stays v4 (new fields optional, like `criteria`).

## 1. Stages (`stages.ts`)
Add after `merged`: `staging`, `g3`, `releasing`, `live`, `rolledBack`.
- Names follow the code's style (`needsInput`, `g1`); PRD 12.9's `g3-waiting` / `rolled-back` are renamed to match.
- A project without `deploy` ends at `merged` as today, with the note "This project has no deploy set up".
- With `deploy`: `merged` -> `staging` -> `g3` -> `releasing` -> `live`, or -> `rolledBack`.
- Ended stages: `merged` (no deploy, or release cancelled), `live`, `rolledBack`, `rejected`, `killed`. `live` still accepts a rollback.
- Steps for the web (`STEP_AT`): Test server = `staging`, Release approval = `g3`, Live = `releasing`/`live`/`rolledBack`.

## 2. Decisions (`run.ts`)
- `Decision` gains `g3` and `rollback`.
- `decideG3(r, viewer, "release" | "hold" | "cancel", reason, at)`, only at stage `g3`:
  - release: stage `releasing`, effect `release` for the worker.
  - hold: stays at `g3`, staging keeps running, an event "Release held" with the reason.
  - cancel: effect `stopStaging`, then ends at `merged` with "Release cancelled. The code stays in main; staging is stopped."
- `decideRollback(r, viewer, reason, at)`, only at `live`: effect `rollback`.
- Who: Owner (Product Owner) or Admin for both; a solo-developer project lets its developer decide (as G2). `waitingOn` at `g3` = Owner.
- No G3 timeout: the run waits, it never releases on its own.

## 3. Effects (`Effect.kind`, run by the worker through the engine, like `merge`)
- `staging`: run `deploy.staging.command` on 127.0.0.1, keep its PID, poll `deploy.staging.health` until healthy or timeout.
- `release`: stop staging, run `deploy.production.command` with the named secrets, poll `deploy.production.health`.
- `rollback`: `deploy.rollback.command` if set, else run the production command on the previous `main` commit; then health.
- `stopStaging`: stop the staging PID (own PID only, never by name).
- Results: staging healthy -> `g3`; staging unhealthy -> park `stagingUnhealthy`; production healthy -> `live`;
  production unhealthy -> automatic `rollback`; rollback done -> `rolledBack`; rollback fails -> park `rollbackFailed`.

## 4. Park causes
`ParkCause` gains `stagingUnhealthy` and `rollbackFailed`; both wait on Admin (system stops), with failure cards in words.

## 5. Events (`events.ts`)
- Each deploy step is a `command` event (existing `command`, `exit`, last output line) plus optional
  `deploy: "staging" | "production" | "rollback" | "stop"`. Secret values masked by the engine before writing.
- New optional `health: { target: "staging" | "production"; url: string; status: number | null; ms: number; ok: boolean; checks: number }`.
- G3 and rollback decisions are `decision` events by a person ("G3 released", "G3 held", "G3 cancelled", "Roll back asked").
- Rollback result: Orchestrator event "Rolled back" with `version` = the commit put back, text "Rolled back to <short sha>".

## 6. Project config (`.aidlc/project.json`, read from `main`)
```json
"deploy": {
  "staging":    { "command": ["bun", "run", "serve:staging"], "health": "http://127.0.0.1:4801/health" },
  "production": { "command": ["bun", "run", "deploy"], "health": "https://example.test/health", "secrets": ["DEPLOY_TOKEN"] },
  "rollback":   { "command": ["bun", "run", "rollback"] },
  "healthTimeoutSec": 60
}
```
- Staging health must be http://127.0.0.1; anything else is refused when the config is read.
- `secrets` are names only; values come from the engine's secret store, never the repo, never a log.
- Parsed and validated in shared (`deployOf`), so the web can show "No deploy set up" with the same rules.

## 7. One staging per project
A second run reaching `staging` while another waits at `g3` queues (existing `queue` event) until that one is released or cancelled.

## Who builds
- Shared contract (this file, as code + tests): Haikal, reviewed by design, before anything else.
- Engine effects and CLI hints: Haikal. API worker, Decisions, G3 card, Test server/Release/Live steps, Roll back button: code.
- Sample project staging server: design.
