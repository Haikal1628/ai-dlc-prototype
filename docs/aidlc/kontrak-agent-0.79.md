# Engine changes after PRD 0.78 (for Haikal; sent by Alvien, 18 Dec 2026; PRD 0.79, extended in 0.81)

Three changes reach the agent engine. Each one keeps old runs and old event lines valid: the event schema stays v4, and new
fields are optional, like `criteria`. The order below is design's recommendation, and Alvien may change it.

| # | Change | Who builds it | When |
|---|---|---|---|
| 1 | Approval rules without waiting (PRD 0.78) | Shared rules: the code session. Engine: small | Now, after Help v2 |
| 2 | Sync before merge (PRD §7, specified in 0.17, not built yet) | Haikal (`apps/engine`) | Before G3 |
| 3 | Areas: an agent works only in the part of the app its request is for | Haikal: shared types and engine. Web: code session | After G3 |
| 4 | Parallel runs in one project: a working folder per run, a per-project cap, an early clash warning at G1 | Haikal | After G3, with 3 |
| 5 | A test server per run, before G2 | Haikal and the code session | After 4 |
| 6 | Where the engine runs: GitHub Actions in the organization `new-order-aidlc` (Alvien, 18 Dec 2026) | Haikal, with Alvien for the account and quota | Decided; how and when below |
| 7 | Attached photos as files of the project (B8) | Haikal: shared types, engine and the G1 card | Built, 27 Dec 2026 |

## 1. Approval rules without waiting (PRD 0.78, §4.3 and §4.4)

- The requester decides G1 and G2 of their own request, whatever their role. The project's Product Owners and the Admins may
  also decide any request in the project. A Member never decides someone else's request.
- Separation of duties is removed entirely, with no switch to turn it back on.
- The code session changes `packages/shared/src/aidlc/run.ts`: `separationCode` always allows, and the "solo developer"
  event wording goes. It will send the full list of changes when done.
- Engine: `projectPolicy` keeps reading `soloDeveloper` as an accepted no-op, so old `.aidlc/project.json` files still load.
  Nothing else in the engine depends on separation of duties today. Check that no engine test expects the old refusal.
- G3 contract §2 "Who": read "the requester, or the project's Product Owner or an Admin". There is no solo-developer special
  case anymore.

## 2. Sync before merge (PRD §7, the row "Sinkron sebelum merge")

The gap today: `merge` (engine.ts, the `merge-tree` trial, then `merge --no-ff`) refuses only a textual conflict. Two runs
that each passed CI can merge one after the other without a conflict and still break `main` together, because the second
one was never tested against the first.

What to build:
- **One merge at a time per project.** A merge takes a project-wide lock, so two runs of one repo never merge at once.
- **When `main` moved since the Verified PR:** bring the run branch onto the latest `main`, then run CI and QA again.
  - Both pass, and the files the run changed do not overlap the files that reached `main` meanwhile: merge with no new G2.
  - Both pass, but the files overlap: back to G2 with the new evidence. Under 0.78 the requester decides again, so this
    costs one click, not a wait on someone else.
  - CI or QA fails: the usual rework path, counted against the rework limit.
  - A textual conflict: park `mergeConflict`, as today.
- **When `main` has not moved:** merge as today.
- **Events:** "Synced with main at <sha>" (Orchestrator, apply), then the usual CI and QA events. The extra QA call costs
  about $0.02 and counts toward the run's cost.
- **Tests (stub agents):** two runs approved back to back with disjoint files (the second syncs, reruns CI and QA, and
  merges); the same with overlapping files (back to G2); CI failing after the sync (rework); two merges started at once
  (one waits for the other).

## 3. Areas (after G3)

An area is one part of an app, such as "Cart and checkout": a set of folders inside one repository. A project (one app, one
repository) can be split into areas, so each developer's requests stay in their part and the agent cannot touch someone
else's part by accident. People, area owners and who sees what live in the web's database, not here: since 0.78 the engine
does not need to know who owns an area.

### 3.1 Settings (`.aidlc/project.json` on `main`)

```json
{
  "builderPaths": ["src/", "test/"],
  "areas": [
    { "id": "catalog", "name": "Product catalog", "paths": ["src/catalog/"] },
    { "id": "checkout", "name": "Cart and checkout", "paths": ["src/checkout/"] }
  ],
  "sharedPaths": ["src/lib/", "db/"]
}
```

- Both fields are optional. With no `areas`, the project has one implicit area `app` covering the whole project, so
  today's behaviour is unchanged.
- `readProject` refuses (a clear error, like a missing `ci`): two areas that share a
  path; an `id` that is not lower-case letters, digits and dashes; a duplicate `id`; a `sharedPaths` entry inside an area.
- `builderPaths` is no limit any more (PRD 19.3 M-2, 30 Dec 2026): it says where the code was when the project was set up. Off
  limits to the Builder are `lockedPaths`, `.aidlc/`, `.git/` and files that hold keys such as `.env`
  (`packages/shared/src/aidlc/writable.ts`). An empty list still means that no agent changes code.

### 3.2 A run's area

- A request names an area id, or `app` for the whole app. The web decides who may pick which area; the engine takes what the
  request says.
- At run start, the engine resolves the area against `main` and stores `{ id, name, paths }` in the run's state and in the
  request snapshot event. The run keeps those paths to the end, even if the settings change meanwhile.
- An area id that no longer exists at start: refuse the run with "The area <id> is not in this project's settings."

### 3.3 Gate (`gate.ts`, Builder only)

- Allowed: under the run's area paths or under `sharedPaths` (never a file that is off limits, section 3.1).
- Under another area's paths: refused, with "The change touches the area <name>, which this request is not for: <file>."
  This is the existing refusal path and counts as rework.
- Under `sharedPaths`: allowed, plus one event "Touches shared code" listing the files, and the run moves to the full path
  in triage layer 2, the same way `highRiskPaths` does today (`rerouteReason`). The G1 and G2 cards show the shared files.
- The Planner, the test author and the other roles keep their own rules, unchanged.

### 3.4 Prompts

- The System Analyst and the Software Engineer get the area's name and paths and the shared paths.
- The plan must list every file outside the area it expects to change. When the request truly needs another area, the plan
  says so in plain words, and the requester picks `app` or splits the request. The engine never widens an area on its own.
- Changed by PRD 1.10 (built 23 Dec 2026, Q53): a plan that names files in another area is kept with the run (`alsoAreas`) and
  shown at G1. Approving that plan lets the Software Engineer write there too, and the run then works as one for the whole
  app, after the requests at work now. An area the plan did not name stays refused.
- Only `tasks.md` opens another area (24 Dec 2026): it says what will be changed. The other plan documents may name a file
  to leave alone, and that no longer lets the Software Engineer write there. The G1 card says which other areas the plan
  only names (`namedAreas`), so a forgotten task is seen before the approval.

### 3.5 Shared types (`packages/shared/src/aidlc`)

- `Area = { id: string; name: string; paths: string[] }`.
- The request snapshot event gains an optional `area: Area`. A run without it is the `app` area.
- The event "Touches shared code" is an ordinary event with its file list in the body. It needs no new kind.

### 3.6 Tests (stub agents)

- No `areas`: every existing test passes unchanged.
- Builder writes inside its area: passes. In another area: refused, counted as rework. In `sharedPaths`: passes, event
  written, rerouted to the full path.
- Settings change between run start and the Builder: the run keeps its start paths.
- Each `readProject` refusal in 3.1.

### 3.7 Not in this contract

- How areas look in the web. Decided (PRD 0.85, "Parts"): nobody picks an area or a folder. The Product Owner describes the
  app in words, the web suggests areas (names, sentences and paths) with a model call, and saves them in
  `.aidlc/project.json` once the PO agrees; a request names no area, the web reads it from the request text and sends the
  area id, or `app` when none or several fit. The engine contract above is unchanged.
- A suggested area list for an existing repository (from `CODEOWNERS`, workspaces, top folders). That is web work at
  project creation.

## 4. Parallel runs in one project (PRD decision 14, level 2; added in 0.81)

Today runs of one project advance one after another behind a per-project lock (`fleet.ts`), because they share one working
copy. Level 2 lets them work at the same time.

- **A working folder per run.** Each run gets its own `git worktree` on its run branch (cheap: the object store is shared).
  The Orchestrator still owns `main`; only the merge step touches it, under the project merge lock of §2.
- **Caps.** The global cap stays (`DEFAULT_RUN_CAP`, 3 today). Add a per-project cap (default 2) in `.aidlc/project.json`
  as `parallelRuns`, so one busy project cannot take every slot. A run over a cap waits with the existing `queue` event.
- **Early clash warning at G1.** When a plan reaches G1, compare its expected file list (§3.4 asks the plan to list them)
  with the files of every other active run of the project (planned or changed so far). An overlap adds one event,
  "Run #<n> also changes <files>", and the G1 card shows it. Nothing is blocked: the requester decides, and §2 still
  catches a real conflict at merge.
- **Tests (stub agents):** two runs of one project building at once in separate worktrees; the per-project cap queues a
  third; the clash warning appears for an overlap and not for disjoint files; the kill switch stops every worktree's run.

## 5. A test server per run, before G2 (added in 0.81)

G3 keeps one staging per project after merge. This adds a short-lived test server per run, so several developers can try
their own change at the same time before G2 (like preview deployments).

- **Settings:** an optional `deploy.preview` in `.aidlc/project.json` with a command and a health path, like
  `deploy.staging`. Without it, there is no preview and nothing changes.
- **When:** after green CI and QA, before the run waits for G2. Stopped at merge, at reject, at kill and when the run is
  closed. Own PID only, never by name.
- **Isolation:** its own port, given by the engine through an environment variable (`PORT`), and its own data: the
  command gets a per-run name (`AIDLC_RUN_ID`) to create a throwaway database or schema. A preview never touches
  production data or secrets.
- **Where people open it:** see §6. On a laptop it is `127.0.0.1:<port>`. In GitHub Actions a runner is not reachable from
  people's browsers, so a preview needs a place people can reach; that is an open point for Alvien.
- **Events:** "Test server ready at <address>" or "Test server is not healthy" (the run is not parked for it: the G2 card
  shows the failure, and the requester decides).
- **Shared types:** the G2 card's data gains an optional `preview: { url, healthy }`.

## 6. Where the engine runs: GitHub Actions in the organization (Alvien, 18 Dec 2026; PRD §8.4 and 0.81)

Alvien decided that the engine runs in the GitHub organization `new-order-aidlc`, not on a laptop. PRD §8.4 (the E4
proposal) describes the shape: the same `apps/engine` inside Actions jobs, every workflow started by an event, one step per
job, no job waiting on a person, and a scheduled workflow for SLA and escalation.

Changes to §8.4 that follow from 0.78 to 0.81:
- **No GitHub rule may require a second person.** Branch protection must not require another reviewer, must allow the
  requester's own approval, and must not dismiss the requester's approval on the Orchestrator's own merge commit. The
  Orchestrator enforces the 0.78 rule.
- **Parallel:** a workflow `concurrency` group per run (so one run never has two steps at once), the project merge lock of
  §2 as a separate `concurrency` group per repository, and the caps of §4.
- **Worktrees** are not needed inside Actions: each job checks out its own run branch on a fresh runner.

Open points for Alvien before anything runs (each one uses quota or money, so it needs his OK, working agreement):
1. The Actions minutes of the organization's plan, and whether CI and agent jobs fit in them.
2. The Claude account the jobs use, with a spend limit (PRD decision 9).
3. The pilot repository in the organization.
4. Where a per-run test server (§5) is reachable: a self-hosted runner on a team machine inside the organization, or a
   hosting service. A self-hosted runner also removes the minutes question for long jobs.

**Decided (Alvien, 18 Dec 2026, PRD 0.82): a self-hosted runner on a team machine**, registered to the organization. Agent
and CI jobs and the per-run test servers run there. Still open: which machine, and how people reach a test server. The
servers themselves listen on `127.0.0.1` only (working agreement). Letting teammates open them needs one reviewed entry
point (for example a reverse proxy on the office network that asks for a New Order sign-in), which is an exception to the
working agreement and needs Alvien's explicit OK before it is set up.

## 7. Attached photos as files of the project (B8, 27 Dec 2026)

Agents write text only, so a photo that came with a request could be looked at but never used. Now the plan names it, a
person approves that plan, and the engine copies it.

- **`plan-summary.json`** may have one more key, `photos`: `[{"from": "<attachment name>", "to": "<path in the project>"}]`, at
  most 5. `from` is an attached png, jpeg, gif or webp; `to` is a plain path (letters, digits, `.`, `-`, `_`, `/`) that ends as
  the same kind of picture. No key means no photos; older plans read as before (`planSummaryOf`).
- **After the System Analyst** (`photosRefused`): a plan whose photos cannot be copied never reaches G1. Refused, with the
  reason in the log: no such attachment, a path off limits to the Builder (section 3.1), a path through a link or over a
  folder, a path git ignores, or a list that does not pass its format.
- **At G1** the card has a row "Photos to add". A photo in another area opens that area with the approval, as a task does.
- **Before the Software Engineer** (`apps/engine/src/photos.ts`) the engine copies each photo and logs "Photos put in the
  project"; it copies them again before the gate, so the commit holds the attachment's own bytes whatever the agent wrote.
- **Light path:** there is no plan, so no photo. The Software Engineer asks a blocking question instead of drawing a stand-in,
  and a Product Owner can move the request to the full path.
