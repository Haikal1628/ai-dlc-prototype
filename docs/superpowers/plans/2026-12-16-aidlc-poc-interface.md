# AI-DLC PoC Interface Implementation Plan (v2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `/aidlc` work area of [PRD AI-DLC v0.12](../../aidlc/PRD-AI-DLC.md) on top of the shared run modules the agent engine already uses. The pages are Home, Project and Run detail. Decisions are made in a Decision card on the run. The area serves multi-member projects and shows transparency in layers. It is desktop only. The 3D office comes last and is optional. Section numbers (§) refer to the PRD. Where this plan and the PRD disagree, the PRD wins: record the conflict in the notebook.

**Starts after:** the agent engine's E5.1 (multi-person decisions) and E5.2 (event schema v2) are done, because the web inherits both from `@starterkit/shared/aidlc/*` ([agent engine plan](2026-12-16-aidlc-agent-engine.md)). Owner's order (16 Dec 2026): agents first, then the web.

**What changed from v1:** v1 was written for PRD v0.5.
- Eleven pages became three, with decisions, the new request form and help moved into cards and panels (§12.4).
- Single Owner and Approver roles became projects with members and pooled decisions (§4.3, §4.4).
- Run detail has four tabs instead of six (§12.4).
- The stepper is the default Flow view; the network view is secondary (§12.5, §12.10).
- Metrics moved to the admin area.
- Desktop only, with no phone layout (§12.1).
- Task 1.1 (state machine) is done: `packages/shared/src/aidlc/run.ts` (commits 09a3daf, 8ae10d7), plus `members.ts` in E5.1.

**Architecture:**
- The run rules live only in `packages/shared/src/aidlc/` (run, members, events). The web adds a simulation clock, scenarios and storage around them in `apps/web/src/features/aidlc/flow.ts`, and never reimplements a rule.
- **Production-ready (owner decision, 16 Dec 2026; PRD decision 15).** State lives in PostgreSQL behind a new `aidlc` API module, never in localStorage. Sign-in, sessions and permissions come from the repo's auth. Project members come from the `spaces` module. Real runs are started by a pg-boss worker that calls `apps/engine`. The browser gets live updates through SSE. The HTML prototype (`prototype-html/`) is not used.
- **One source of truth (design ruling, 16 Dec 2026).** The database holds run state, decisions and events. The engine is a library behind an injected RunStore (E5.2b): a file/git store for the CLI and tests, a Postgres store for the worker, both passing the same contract tests. Git holds code and artifacts only; the database stores their path and sha256. The Verified PR evidence bundle carries an events export with its hash. How a GitHub Actions run writes to the database is decided with E4.
- **Simulation stays, as data.** Demo and simulated runs are rows in the same tables, marked with their source (Simulation, Live, Recorded run). A simulated run is advanced by the worker through the stub agents, so every screen is tested on the same data path as a real run.
- **Recorded runs.** An admin can import an engine `events.jsonl` through the API. It is validated with `parseEvent` and stored read-only with the "Recorded run" label.
- The old `model.ts` and the localStorage store are deleted once every screen reads the API.

**Tech stack (owner decision, 16 Dec 2026: keep the repo stack, add libraries only where a feature needs them):**

| Need | Choice | Why |
| --- | --- | --- |
| Pages, UI, data | Next.js 16, React 19, the kit design system, React Query (already in the repo) | Already proven in every module; no second framework |
| API, jobs, database (WB) | Elysia on Bun, Drizzle on PostgreSQL 18, pg-boss worker, spaces and approvals modules (already in the repo) | Members, roles and maker-checker already exist; no Redis or broker |
| Live updates | Server-sent events on the existing stream pattern in the BFF | No WebSocket server needed |
| Live coding view and G2 diff | **Shiki** for code and diff highlighting, read-only. **CodeMirror 6** only if a scrollable editor feel is needed | Far lighter than Monaco; people read, the agent writes |
| Network view | SVG on kit components, no graph library | About six fixed nodes; a graph library is more weight than value |
| Metrics charts | Recharts through `charts` (already in the repo) | One chart layer |
| 3D office (W6) | React Three Fiber and drei | Decided in the PRD; lazy-loaded, static fallback |

Rules for every added library:
- it is added in the task that first needs it, not up front;
- the version is pinned exact (`AGENTS.md` §5);
- it is loaded through `next/dynamic` with `ssr: false`, so first-load JS stays within 300 KiB (`AGENTS.md` §9);
- the owner's OK is recorded in the notebook before `bun add`.

**Order (owner, 16 Dec 2026):** agents (engine E5) first, then the `aidlc` API module and database (WB), then the main web (W1 to W3), then the admin dashboard (W4).

**Owner of execution:** the session "code". Product Owner: Alvien. Spec questions go to the session "design".

## W0. Before starting

- [ ] Read `AGENTS.md`, `docs/working-agreement.md`, PRD §3, §4, §5, §6, §7, §12, §13.
- [ ] **Desktop-only exception.** `AGENTS.md` §7 requires every page to work from 360 px and runs the tablet and mobile E2E projects. PRD decision 10 makes AI-DLC desktop only. Before building any screen:
  - propose to the owner a decision record in `docs/decisions.md` (next DEC number) and one line in `AGENTS.md` §7 that exempts `/aidlc` from the phone and tablet rules and the 390 px check, with the minimum width [TBD, suggest 1280];
  - keep WCAG 1.4.10 Reflow: at high zoom, Home and the Decision card still work, and the narrow-width notice is a banner that does not block content (PRD §12.1).

  Get the owner's OK first. If the answer is no, build the responsive version.
- [ ] **Two languages, English and Indonesian (owner decision, PRD decision 18).**
  - English is the source language and follows the copy-guide glossary (`AGENTS.md` §10). Indonesian is a translation with its own glossary.
  - Propose the mechanism in the decision record, together with the desktop-only exception: message catalogs, how the language is chosen and stored per person, and how tests cover both languages. If it needs a library, get the owner's OK and pin it exact.
  - No string is typed directly in a component: every product text comes from the catalog.
- [ ] Notebook: `.superpowers/sdd/aidlc-poc-interface/progress.md`. Record the resume point from the pause on 16 Dec.

## Global constraints

- Transparency rules TR-01 to TR-12 and the four layers L1 to L4 (§12.0) on every screen:
  - every event carries an actor label;
  - system evidence carries the "Verified by system" mark, and agent text carries the "Agent explanation" mark;
  - every park shows the six-line failure card;
  - INCONCLUSIVE never looks like success;
  - the Simulation, Live or Recorded run label is always visible.
- Kit patterns only: `PageHeader`, server-style `DataTable` (client data is fine in simulation), `Field`, `ConfirmActionDialog`, `BlockedButton`, toasts, tokens for colour and motion (`AGENTS.md` §6 to §8).
- Motion only for real events (PRD principle "every move tells a real event"), honouring reduced motion.
- Light and dark, at 1440 and at the minimum desktop width, checked in a browser before a screen is called done. No 390 check once W0 is approved.
- Run the related tests while working, and the full `bun run check` before each commit. Commits need the owner's own OK. No push or merge without his permission.

## WB. `aidlc` API module and database (Must, before W1)

Follows `AGENTS.md` §12 and §13 end to end; `projects` and `approvals` are the models to copy. Exit: every rule of the shared run modules is reachable through the API, guarded, tested, and documented in `docs/api/README.md`, and `bun run check` is green.

- [ ] **Decision record first.** Propose a `docs/decisions.md` entry (next DEC number) covering:
  - the module's scope;
  - how it uses `spaces` for members;
  - the worker that runs the engine;
  - the desktop-only exception from W0.

  Get the owner's OK before any table exists.
- [ ] **Tables** (`apps/api/src/modules/aidlc/schema.ts`, migration through `db:generate`): AI-DLC project settings bound to a space (repo path, high-risk approval count, SLA), runs, run events (append-only, schema v2 from E5.2), decisions (gate, person, role, version or SHA, reason, through escalation), questions, artifacts metadata, and the kill switch. Space data uses `space_id`, forced row level security and `withSpace` (`AGENTS.md` §3).
- [ ] **Permissions:** `aidlc.view`, `aidlc.manage` in `packages/shared/src/permissions.ts`. Per-project rights come from space roles mapped to the PRD roles (Requester, Owner, Approver, project Admin, Observer). Add the space roles if `spaces` lacks them.
- [ ] **Contracts:** zod schemas in `packages/shared/src/contracts/aidlc.ts`, the activity actions, `bun run api:schemas`, and the endpoint table.
- [ ] **Routes:**
  - paged list and detail of projects and runs;
  - submit a request;
  - decide G1 and G2;
  - answer a question;
  - resume or close a parked run;
  - the kill switch;
  - import a recorded run;
  - the Home summary as a named non-list GET;
  - the run event stream over SSE.

  Every decision goes through `decisionProblem` and `viewerFor` from shared, inside the transaction, after the row lock (first decision wins under concurrency).
- [ ] **Worker:** a pg-boss queue `aidlc.advance`, one active job per run (`key`), that calls the engine for one step and writes the events and the new state in one transaction. Simulated runs use the stub agents. Live runs use Claude Code only when the owner has turned live runs on, with the engine's per-run limits and a kill switch check before every step. Target repositories stay outside this repository.
- [ ] **Tests:** unit tests for rules; integration tests for every route (guard, 400 before guard, 404, rules, activity entry), plus the `AGENTS.md` §4 cases that apply. Required cases:
  - IDOR across spaces;
  - two Approvers deciding at once, where exactly one wins;
  - a stale version refused;
  - the requester refused at G2.
- [ ] **Seed:** a demo space with fictional members covering every role, a few simulated runs in each state, and one recorded E3 run. No real names or IDs.

## W1. Work area core (Must)

Exit: every A1 scenario (A1-1 to A1-13, §11.4) runs to its expected end state in the browser, driven through the new pages, with several simulated people in several projects.

### W1.0 Reusable AI-DLC elements first (owner decision, 16 Dec 2026)

Every element is built once, as a presentational component (props in, no data fetching, no store access, no side effects), and pages only compose them. Exit: every page in W1 to W4 is assembled from these parts plus kit components; no page re-implements one.

- [ ] Where they live:
  - generic parts that another module could use go to `packages/ui/src/ds/`, with an entry on their design system page (`AGENTS.md` §7: extend the design system before a one-off);
  - AI-DLC-specific parts go to `apps/web/src/features/aidlc/components/`.
- [ ] The first set, derived from the PRD screens:
  - run status chip with its legend (`statusChip`, never a colour literal);
  - path and risk badges;
  - stepper and stepper mini;
  - limit counter ("CI rounds this run");
  - actor label (person, agent or system);
  - source mark ("Verified by system" vs "Agent explanation");
  - L1 status line;
  - six-line failure card;
  - Decision card, with variants G1, G2, question and parked;
  - G2 evidence bundle and checklist;
  - approval progress ("1 of 2") and "already decided by X";
  - person and role chip with avatar;
  - project card;
  - "needs your action" card;
  - summary tile;
  - activity row with the "since your last visit" marker;
  - data source label (Simulation, Live, Recorded run);
  - kill-switch banner.

  The W2 parts (activity log row, network view, code and diff viewer) are added in W2 the same way.
- [ ] Each part has unit tests for its states (`AGENTS.md` §11), five data-region states where it shows data, light and dark, and keyboard access.
- [ ] Data comes from one data hook per page (React Query, query keys in `lib/shared/queries.ts`); a component never imports the hook.

### W1.1 Data, projects and people

**Files:** `apps/web/src/features/aidlc/flow.ts`, `store.tsx`, `shell.tsx`.

- [ ] World holds projects (`Project` from `members.ts`: members, roles, high-risk approval count, delegations), runs per project, the viewer's person, and the last-visit time per person (for the "since your last visit" marker).
- [ ] Seed: 2 or 3 fictional projects with fictional people covering every role. One project should break the "1 Owner, 2 Approvers" rule, so its warning is visible. Use no real names, emails or IDs (`AGENTS.md` §3, owner's privacy rules).
- [ ] Person switcher in the header, showing the person and their roles in the open project. The Simulation badge stays visible. Every decision goes through `viewerFor` and `decisionProblem` from shared, and a refused one renders a `BlockedButton` with the reason (§12.3).
- [ ] Scenarios: a picker for the next run (the existing set plus `questionTimeout`, a gate refusal and a high-risk run with 2 approvals) and a reset with confirmation.
- [ ] One data hook in `features/aidlc/` on React Query; query keys start with `aidlc` (`lib/shared/queries.ts`); pages prefetch through `Prefetch` (`AGENTS.md` §1). No localStorage.

### W1.2 Global frame

- [ ] Sidebar: Home (badge with the number of decisions waiting), Projects, Help, and the Admin group only for org Admin.
- [ ] Top bar: project picker, Ctrl+K search with a visible button, a decision bell fed by the same data as Home, the "+ New request" primary button, the Simulation, Live or Recorded label, and a red kill-switch banner while it is on.

### W1.3 Home `/aidlc` (FR-UI-24)

In this order:
1. **Needs your action:** typed cards for G1, G2, questions and parked runs, sorted with blockers first and then by SLA or waiting time. Each card shows the run, project, type, waiting time, risk and the others in the pool.
2. **Summary tiles:** active projects (N of M), running runs by stage, waiting on people, parked, merged this week, and cost. Cost is visible only to permitted roles; everyone else sees why it is hidden. Each tile opens a filtered list.
3. **Your projects:** one card per project with your role, running runs and stage, decisions waiting, the last finished run, agent state and member avatars. Idle projects sit last, dimmed.
4. **Running now:** stepper mini, who is working and on what, limit counters and age. The rows change only on real events.
5. **Recent activity:** with the "since your last visit" marker.

A per-project filter applies to all five. All numbers come from the same run data as the other pages.

### W1.4 Project `/aidlc/projects`, `/aidlc/projects/[id]` (FR-UI-27)

- [ ] Header: repo name, members, policy version, agent state.
- [ ] Runs tab: a table by default with ID, title, path, risk, status, limits used, age and who it waits on; filters and search live in the URL. A stage-board option has cards that cannot be dragged.
- [ ] Members tab: add or remove a member, set roles, mark a member away with a delegation for a period, and show a warning when the minimum is not met.
- [ ] Settings tab (project Admin): high-risk approval count (1 or 2), SLA [TBD].

### W1.5 New request panel (FR-UI-31)

- [ ] A side panel, opened from "+ New request" anywhere: project and request type, then clarifying questions one step at a time with good-answer examples, then check before sending (triage path with its rule, the gates ahead, who decides). Any answer can be edited before sending.

### W1.6 Run detail `/aidlc/requests/[id]` (FR-UI-32)

- [ ] Header: ID, title, project, path, risk, the L1 status line, last verdict, stepper mini, and "Waiting on: Approver (names)".
- [ ] **Decision card** above the tabs, with the deep link `#decision`. It has variants for G1, G2 (evidence bundle in the §12.6 order, the G2 checklist, and "next decision" for sequential deciders), question and parked (the failure card and its four options).
  - Pooled rules: the first decision wins, and a later one sees "Already decided by X".
  - One reject stops the run, with a reason required.
  - An approval is bound to its version, and a stale one shows as void.
  - A high-risk G2 counts approvals: 1 of 2.
- [ ] Four tabs: Summary (plain language), Flow (stepper by default, §12.5), Activity (added in W2), Artifacts.
- [ ] Right rail: people and roles, limit counters, cost per step and in total, a short timeline.
- [ ] Delete the old `/g1`, `/g2`, `/parked`, `/questions`, `/inbox` and `/requests` list routes and their screens once their content lives in the Decision card and on Home. Redirect any old link to its new place.

### W1.7 Scenarios end to end

- [ ] Unit tests for the web wrappers only; the rules are already tested in shared.
- [ ] A browser walk-through of A1-1 to A1-13 as different people, plus the pooled cases: the second Approver sees "already decided", the G1 approver is refused at G2, a delegation acts for the delegator, and a high-risk run needs 2 approvals. Light and dark. Notes go in the notebook.

## W2. Transparency views (Must)

### W2.1 Activity tab (FR-UI-21, FR-UI-33)

- [ ] One tab holding the live coding view (§12.11: file tree, editor with edits labelled "animation of real edits", terminal, current task in plain language, status bar, replay timeline) and the event log with a filter by actor and by source (system, agent, human).
- [ ] A pause control for auto-scroll (WCAG 2.2.2). Agent narrative and system evidence are styled apart. No idle state goes without a status: show the last event time and what the run waits for.

### W2.2 Flow tab: network view (FR-UI-23, FR-UI-26)

- [ ] A Stepper / Network toggle with the stepper as default. The network is a star with the Orchestrator at the centre, no agent-to-agent edges, edges labelled with artifacts, loop counters and dimmed skipped nodes. It can be paused, and it is static under reduced motion. Nodes and edges take keyboard focus and have screen-reader names. Clicking a node opens the Activity tab for that actor.

### W2.3 Recorded runs

- [ ] Top bar › Simulation menu: "Import run log" accepts an `events.jsonl` from the engine. It is parsed client-side with `parseEvent`, refused with a clear error when the schema version is wrong, and shown read-only with the "Recorded run" label. This is how the E3 and E5 runs are shown to people before the live connection exists.

## W3. Help and stage A test preparation (Must before stage A)

- [ ] Help panel in the same place on every page: contextual tips the first time a person meets a gate or a verdict, empty states that say the next step per role, and a glossary (G1, G2, Verified PR, verdicts, parked). No forced tour.
- [ ] A fixed simulation dataset for the user sessions: at least one run per A2 task (A2-1 to A2-9). It includes the A2-6 run (QA PASS while the diff changes a locked test), several projects for A2-8 and a just-decided G2 for A2-9.
- [ ] A per-screen checklist against TR-01 to TR-12 and L1 to L4, filled in by someone who did not build the screen (A3).
- [ ] A session script for the owner. The team sets the stage A thresholds before the sessions. The owner runs the sessions, not an agent.

## W4. Admin dashboard (after the main web)

Starts only after W1 to W3 are accepted (owner's order, 16 Dec 2026: main web first, then the admin dashboard). Until then the main web carries the few controls it needs: a Simulation menu in the top bar for scenarios, reset and run-log import, and the kill-switch banner driven by simulation data.


- [ ] Metrics (moved here): the 5 decision metrics with thresholds or "[TBD] not set by the team", diagnostics, the aggregate network (FR-UI-25), and a drill-down to runs, per project and in total. Values from recorded runs are labelled as exploration.
- [ ] Policy, Agents and models, Costs, Run audit: read-only from simulation and recorded data (FR-UI-17).
- [ ] Kill switch: active in simulation, stops every run and the queue (FR-UI-13).
- [ ] Simulation: scenarios, speed, reset and run-log import move here from the top-bar Simulation menu.

## W5. GitHub sync (after E4)

Once E4 runs on GitHub Actions, the `aidlc` module syncs run state from the pilot repository (issues, labels, PRs and the run's event log) into the database. The web keeps reading the API only. This needs the E4 decisions (pending, owner discussion on 17 Dec 2026).

## W6. 3D office (optional, deferred)

Only after W1 to W4 are accepted and stage A shows a need (§12.12, decision 8). It needs the owner's approval of the 3D dependency and an asset licence. It is lazy-loaded with a static fallback, and it mirrors log events only. Desktop only.

## Handoff back to the owner (per section)

Per `docs/team.md`: task IDs, decisions taken, files, verification evidence (commands and results), what was not tested, blockers, numbered questions each with a suggestion.
