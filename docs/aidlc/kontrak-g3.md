# G3 shared contract (approved by Alvien, 18 Dec 2026; PRD 0.73 §8.6 step 1; sections 8 and 9 added in PRD 0.74; built as code, section 10)

Everything here lives in `packages/shared/src/aidlc` and is the only thing the engine (Haikal) and the web (code) both depend on.
Additive: old runs and old event lines stay valid, event schema stays v4 (new fields optional, like `criteria`).

## 1. Stages (`stages.ts`)
Add after `merged`: `staging`, `g3`, `releasing`, `live`, `rolledBack`.
- Names follow the code's style (`needsInput`, `g1`); PRD 12.9's `g3-waiting` / `rolled-back` are renamed to match.
- A project without `deploy` ends at `merged` as today, with the note "This project has no deploy set up".
- With `deploy`: `merged` -> `staging` -> `g3` -> `releasing` -> `live`, or -> `rolledBack`.
- Ended stages: `merged` (no deploy, or release cancelled), `live`, `rolledBack`, `rejected`, `killed`. `live` still accepts a rollback.
  A stage alone is not enough: `isEnded(r)` is an ended stage with no step pending (a live run being rolled back, a killed
  run whose test server is still to stop, have not ended). The engine and the API worker use it from step 2 on.
- Steps for the web (`steps()`): Test server = `staging`, G3 = `g3`, Live = `releasing`/`live`/`rolledBack`; shown only
  for a run that went into the deploy (`inDeploy`).
- Status: `live` reads done "Live"; `rolledBack` reads stopped ("Rolled back"), since the release did not stay.

## 2. Decisions (`run.ts`)
- `Decision` gains `g3` and `rollback`.
- `decideG3(r, viewer, "release" | "hold" | "cancel", reason, at)`, only at stage `g3`:
  - release: stage `releasing`, effect `release` for the worker.
  - hold: stays at `g3`, staging keeps running, an event "G3 held" with the reason.
  - cancel (a reason is required): effect `stopStaging`, then ends at `merged` with "Release cancelled": "The code stays in
    main; the test server is stopped."
- `decideRollback(r, viewer, reason, at)`, only at `live`, a reason required: effect `rollback`.
- Only the project's latest live run may be rolled back: rolling back an older one would silently take a newer release
  out of production. The shared rules cannot see other runs, so the API refuses it (step 3) and the engine never runs it
  (step 2).
- Who (as PRD 0.78 and 1.09 read it, kontrak-agent-0.79 section 1): the requester for their own request, or the project's
  Product Owner (Owner) or an Admin for any request, the Admin without any escalation. There is no solo-developer special
  case anymore. `waitingOn` at `g3` = Owner.
- Nothing is decided while a step is pending (`applying`), as for G1 and G2.
- No G3 timeout: the run waits, it never releases on its own.

## 3. Effects (`Effect.kind`, run by the worker through the engine, like `merge`)
- `staging { ready, sha }`: `ready` false = the readiness check is due first (section 8); true = run
  `deploy.staging.command` on 127.0.0.1 for commit `sha`, keep its PID, poll `deploy.staging.health` until healthy or timeout.
- `release { by, sha }`: stop staging, run `deploy.production.command` for the same `sha` with the named secrets, poll
  `deploy.production.health`. `sha` is the merge commit (on the "Merged" event as `version`, `deploySha`): the version
  tested at G3 is the version released, never `main` as it is by then.
- Production keeps one folder for every release and rollback, `deploy/production` in the deploy home, moved from commit to
  commit (27 Dec 2026). What the live app wrote there and git does not hold (a database file, uploads) stays; it used to
  go with the folder at every release. A rollback puts the code back, never the data. Where the app and the new version
  changed the same project file, the version's is used, the app's goes to `deploy/kept/<time>-run-<n>`, and the log says
  so. A test server still starts in a new folder, without the live app's data.
- `rollback`: `deploy.rollback.command` if set, else run the production command on the previous `main` commit; then health.
- `stopStaging`: stop the staging PID (own PID only, never by name).
- Results (shared functions the engine calls): `deployReadiness`, `stagingChecked` (healthy -> `g3`, else park
  `stagingUnhealthy`), `productionChecked` (healthy -> `live`, else automatic `rollback`), `effectApplied(rollback, sha)`
  (-> `rolledBack`; an empty sha reads "Rolled back to the previous version."), `rollbackFailed` (park `rollbackFailed`),
  `deployCommandFailed` (a command that exits non-zero before any health check: staging parks, a release rolls back, a
  rollback parks, a stop ends the run anyway with "Test server did not stop"). A health or readiness report that does
  not hold together counts as unhealthy / not ready.
- No "commit changed" check at G3 (unlike G2): the release always runs the tested `sha`, whatever main is by then. The
  version a rollback would put back is production's version before the release; the engine records it on the release's
  `command` event as `version` (step 2), and the G3 card reads it there (step 3).
- A run waiting for the project's one test server (section 7) shows the readiness check as its step until its turn
  (step 2 may add a queue line).
- A deploy step under way is never cut off: a system stop waits until it is done (only a readiness check not yet run
  stops), and the kill switch refuses while a release or a rollback runs. Killing or closing a run at the test server or
  G3 leaves `stopStaging` for the worker, so no test server is left running.

## 4. Park causes
`ParkCause` gains `deployNotReady`, `stagingUnhealthy` and `rollbackFailed` (`DeployStop`); all wait on Admin, caused by
the system, with failure cards in words. Resume runs the deploy step again (the readiness check first, or the rollback);
the agents' limits stay, and there is no replan (the change is in main). Close ends the run without a release.

## 5. Events (`events.ts`)
- Each deploy step is a `command` event (existing `command`, `exit`, last output line) plus optional
  `deploy: "staging" | "production" | "rollback" | "stop"`. Secret values masked by the engine before writing.
- New optional `health: { target: "staging" | "production"; url: string; status: number | null; ms: number; ok: boolean; checks: number }`.
- `health` and `readiness` ride through `logEvents`, the one writer the engine and the API share; a v3 or older line
  carrying any of the new fields is refused when read.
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
  The app's Admin fills them in on the project's Settings (28 Dec 2026, PRD 1.34; `modules/aidlc/deploy-keys.ts`): kept
  encrypted, never shown again, read by the worker only, for a deploy step or to start the live app. The project's Product
  Owner sees which are set.
  `<deploy home>/deploy/secrets.json`, filled in by hand, still counts for a key the page holds no value of. The live app
  uses a new value from its next start; one that is down for want of a key is started within seconds.
- Parsed and validated in shared (`deployOf`), so the web can show "No deploy set up" with the same rules.
- The engine starts a server on this computer with the port and address of its health URL in `PORT` and `HOST`; the app
  listens there and nowhere else.
- Two ports per project on this computer, between 12000 and 19999: one for its test server, the next one for its live app.
  The engine keeps them (`apps/engine/src/ports.ts`, one folder for all projects), so two projects never name the same.

## 7. One staging per project
A second run reaching `staging` while another waits at `g3` queues (existing `queue` event) until that one is released or cancelled.

## 8. Deploy readiness before G3 (approved by Alvien, 18 Dec 2026)
A run reaches `g3` only when its deploy can actually run, so a missing key shows before the release, not after it.
- At stage `staging`, before the test server starts (effect `staging` with `ready: false`), the engine checks (code, no AI):
  1. `deploy` parses with `deployOf` (section 6);
  2. every name in `deploy.production.secrets` has a value in the engine's secret store (names checked, values never read out).
- Any check fails: the run parks with `deployNotReady` (a `DeployStop`, waits on Admin like `repoMissing`; not a
  `SystemStop`, whose resume would skip the check), reason in words with the missing names, e.g. "The deploy key
  DEPLOY_TOKEN is not set". Staging is not started, production is not touched. Resume runs the checks again.
- The settings checked are main's from before the run's merge. So a request that repairs settings that did not parse ends at
  its merge, like one that brings the first settings (24 Dec 2026): they apply from the next run. It used to park for good.
  A run that leaves broken settings broken still parks; resume reads the same commit again, so that run can only be closed.
- All pass: `staging` and its health check as in section 3. `g3` is reached only after staging is healthy.
- New optional event field `readiness: { config: boolean; secrets: { name: string; set: boolean }[]; problem?: string }` on an Orchestrator
  event "Deploy readiness checked". Names only, never values.
- The G3 card shows a "Ready to release" block from that event and the staging `health` event: Deploy settings ✓,
  Deploy keys n/n ✓, Test server healthy ✓.

## 9. Setting up deploy for a project (approved by Alvien, 18 Dec 2026)
Setup is done once per project, as an ordinary request (for example "Set up deploy for this project"), not by a new agent
type and not inside every run.
- The Software Engineer (Builder, DevOps skill) writes `.aidlc/project.json` `deploy`, the app's health route, and the
  staging, production and rollback scripts; QA checks the scripts run and the health route answers; a person reviews it
  at G2 and it reaches `main`, where G3 reads it. A DevOps Engineer extra agent (decision 13) may take this work later.
- `.aidlc/project.json` joins `DEFAULT_HIGH_RISK_PATHS` (an exact path from the repository root): a change to deploy
  settings always takes the full path and the Security Engineer when that role is on. Narrower than all of `.aidlc/`,
  because every run writes its own files under `.aidlc/runs/`. Step 2: the engine's diff filters drop `.aidlc/` before
  this check today, so they must keep `.aidlc/project.json`.
- People, never agents: the server or hosting account, and putting deploy key values in the engine's secret store
  (agents never hold secrets, PRD §4).
- The web's "This project has no deploy set up" note offers "Set up deploy", a New request with that title filled in.

Built (28 Dec 2026, PRD 1.34):
- The guide: `apps/engine/rules/deploy.md`, a file in the run folder for the length of a call, with the project's own state
  and ports filled in (`src/deploy-guide.ts`). On the full path the System Analyst, the plan check, the Solution Architect
  and the Software Engineer get it; the QA and Security Engineer get it when the change touches `.aidlc/project.json`, and
  that file's change is in the diff they read.
- The deploy check (`src/deploy-check.ts`): new settings count only from the next request on, so they are tried before
  anybody approves them. After green CI, and only when the change writes `deploy`: the format, the ports, then each
  different start command from a clean checkout on a free port, its health address and first page, and that it does not
  answer on the network. It is one more line of the round, "deploy check". PROBLEM lines go back to the Software Engineer,
  NOTE lines are for QA. When it could not run here, the run stops for a person, with the reason.
- The start command is an agent's code and runs as CI's does: no keys, an empty home folder, a time limit
  (`healthTimeoutSec`). The live app's own command, its keys and a rollback run for the first time at a release.
- A request that sets up or repairs the settings ends at its own merge. The next request gets the test server and can go
  live. The run page says so, and offers "Set up deploy" where main still has no working settings (`deployReady`).

## 10. Built (step 1, 18 Dec 2026)
`deploy.ts` (settings, readiness, health), `stages.ts`, `run.ts` (stages, decisions, effects, transitions above),
`status.ts`, `plain.ts`, `home.ts` (G3 waits; its Home card comes with the web's G3 card), `members.ts`, `events.ts`,
`event-titles.ts`; tests in `deploy.test.ts` and `g3.test.ts`. The web words every new code in English and Indonesian and
adds a Release column to the project board.

Step 2 (engine, 18 Dec 2026): `apps/engine/src/deploy.ts` and the deploy steps in `engine.ts`. Each target runs from its own
git worktree under the deploy home. A server is recorded by PID and start time the moment it starts, and stopped by that
PID only while the start time still matches. Before starting, the engine refuses an address something already answers
at. The test server is claimed atomically (`takeSlot`). Production keeps the releases before it (`history`), so each
rollback goes back one version. An error inside a deploy step becomes the step's own failure (park), never a stuck run.
CLI `g3` and `rollback`.

Step 3 (API and web, 18 Dec 2026):
- The decision route takes `g3` (release, hold, cancel; cancel needs a reason) and `rollback` (reason required, only the
  latest release: 409 with the live run's number otherwise, `notLatestRelease` in `viewer.blocked`).
- Migration `0041_aidlc_g3.sql`.
- The worker gives each project a deploy home `<repos root>/.aidlc-deploy/<projectId>`. Its `deploy/secrets.json` is
  filled in by a person (since 28 Dec 2026 the Settings page does this, section 6).
- The worker finishes a deploy step under way whatever the kill switch says, and wakes a queued run when the test server
  frees.
- Web: the G3 Decision card with "Ready to release" (settings, keys n/n, test server health and its address to open),
  the In production panel with Roll back (a confirm dialog with a required reason), G3 on Home and Decisions, words in
  English and Indonesian.

Review of step 3 (18 Dec 2026), fixed:
- The project refuses a release (Hold and Cancel still go) while its kill switch is on, or while another run's release
  or the live release's rollback is changing production (`killSwitchOn`, `productionBusy`, `viewer.blocked.release`). The
  decision route takes the project row's lock first for a release or a rollback, so two never change production at once.
- A test server step tried again stops the server its last try started.
- A release stops the live version, then writes the production slot as its own before anything else, so a failure after
  that point puts the version before back instead of reporting a rollback while nothing runs. A release tried again stops
  its last try's server before it writes the slot. A rollback command runs in its release's checkout, made again when
  missing.
- Resuming a run parked with its rollback unfinished takes the same lock, and while such a run is parked no other release
  starts.
- A production that is not on this computer is not refused for answering already.
- G3 rows have no due time.

Step 4: the sample project `.superpowers/scratch/contoh-tasks-app` (test server 127.0.0.1:4801, production :4802), run
through G2, G3, release and rollback in the browser.

## 11. The live app between releases (28 Dec 2026, PRD 1.34)
A server the engine started for a release ends with the computer, so the worker looks at every project's production: when
the worker starts, then every 30 seconds (`apps/engine/src/live-watch.ts` `checkLive`, `apps/api/src/modules/aidlc/live-watch.ts`).
- It asks the health address the version was released with. Healthy: nothing happens.
- Its own process is gone (PID and start time): the same commit is started again in production's folder, with its release's
  command, settings and keys, and its health is checked. Its data is still there. When that fails, it is tried again after
  1, 2, 5, 10, then every 30 minutes; 10 minutes up count as well again.
- Its process runs and does not answer as healthy: said from the second look in a row on, and left alone. The engine
  stops a live app only for a release, a rollback, or a person who turns it off.
- Another program has its address, or one of its deploy keys is gone: said as that, and it starts by itself once that is put
  right.
- What a deploy script put live is only asked, never started: the engine has no process of it.
- A release, a rollback or one left unfinished has production to itself: the look skips the project, and both hold the same
  lock (`aidlcProduction`). The kill switch does not end the look: it releases nothing new and no AI works in it.
- What it saw is `aidlc_projects.live_check` (`packages/shared/src/aidlc/live-check.ts`). "In production" on the request's
  page says it, also when nobody has looked for 3 minutes (the worker is off). Down for 3 minutes: the project's Product
  Owners and the Admins are told once (`aidlc.live_down`), in the app and by email.
- Whoever manages the project turns the live app off, with a reason, and on again: in "In production", or in the ⋯ menu of the
  project's page (`POST …/aidlc/project/live`, `aidlc_projects.live_off`). The API only keeps what is wanted; the worker stops or
  starts the app within seconds (queue `aidlc.live`). Off holds, also after the computer restarts, until a person turns it on or
  decides a release or a rollback. Nobody is told that it is down. What a deploy script put live can't be turned off here.
- Archiving a project leaves its live app running and looked at; it can be turned off there, and on again once the project is
  restored. Deleting a project waits until its live app is turned off and has stopped, and says that the app's files and what it
  saved on this computer go too.

## Who builds
- Shared contract (this file, as code + tests): Haikal, reviewed by design, before anything else.
- Engine effects, the readiness check (section 8) and CLI hints: Haikal. `.aidlc/` in `DEFAULT_HIGH_RISK_PATHS`: with the shared contract. API worker, Decisions, G3 card, Test server/Release/Live steps, Roll back button, the G3 card's "Ready to release" block and "Set up deploy": code.
- Sample project staging server: design.
