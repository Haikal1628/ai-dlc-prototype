# Engine changes after PRD 0.78 (for Haikal; sent by Alvien, 18 Dec 2026; PRD 0.79)

Three changes reach the agent engine. Each one keeps old runs and old event lines valid: the event schema stays v4, and new
fields are optional, like `criteria`. The order below is design's recommendation, and Alvien may change it.

| # | Change | Who builds it | When |
|---|---|---|---|
| 1 | Approval rules without waiting (PRD 0.78) | Shared rules: the code session. Engine: small | Now, after Help v2 |
| 2 | Sync before merge (PRD §7, specified in 0.17, not built yet) | Haikal (`apps/engine`) | Before G3 |
| 3 | Areas: an agent works only in the part of the app its request is for | Haikal: shared types and engine. Web: code session | After G3 |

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

- Both fields are optional. With no `areas`, the project has one implicit area `app` covering all of `builderPaths`, so
  today's behaviour is unchanged.
- `readProject` refuses (a clear error, like a missing `ci`): an area path outside `builderPaths`; two areas that share a
  path; an `id` that is not lower-case letters, digits and dashes; a duplicate `id`; a `sharedPaths` entry inside an area.
- `builderPaths` stays the outer limit. `lockedPaths` and `.aidlc/` stay off limits to the Builder, as today.

### 3.2 A run's area

- A request names an area id, or `app` for the whole app. The web decides who may pick which area; the engine takes what the
  request says.
- At run start, the engine resolves the area against `main` and stores `{ id, name, paths }` in the run's state and in the
  request snapshot event. The run keeps those paths to the end, even if the settings change meanwhile.
- An area id that no longer exists at start: refuse the run with "The area <id> is not in this project's settings."

### 3.3 Gate (`gate.ts`, Builder only)

- Allowed: under the run's area paths or under `sharedPaths` (always inside `builderPaths`, never `lockedPaths` or `.aidlc/`).
- Under another area's paths: refused, with "The change touches the area <name>, which this request is not for: <file>."
  This is the existing refusal path and counts as rework.
- Under `sharedPaths`: allowed, plus one event "Touches shared code" listing the files, and the run moves to the full path
  in triage layer 2, the same way `highRiskPaths` does today (`rerouteReason`). The G1 and G2 cards show the shared files.
- The Planner, the test author and the other roles keep their own rules, unchanged.

### 3.4 Prompts

- The System Analyst and the Software Engineer get the area's name and paths and the shared paths.
- The plan must list every file outside the area it expects to change. When the request truly needs another area, the plan
  says so in plain words, and the requester picks `app` or splits the request. The engine never widens an area on its own.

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

- How areas look in the web (picking an area on a request, area settings, filtering Home by area). Design sends a mockup to
  Alvien first, and the code session builds it.
- A suggested area list for an existing repository (from `CODEOWNERS`, workspaces, top folders). That is web work at
  project creation.
