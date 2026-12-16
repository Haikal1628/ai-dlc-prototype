# AI-DLC PoC Interface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the `/aidlc` simulation into the PRD's final concept and make it run **end to end** in the browser: request, triage, light or full path, G1, Builder, CI, QA, Verified PR, G2, merge, plus every failure path (retry, rework, replan, parked, escalation). The 3D office comes last and is optional.

**Spec:** [PRD AI-DLC v0.5](../../aidlc/PRD-AI-DLC.md). Section numbers below (§) refer to it. Where this plan and the PRD disagree, the PRD wins; record the conflict in the progress notebook.

**Architecture:** Keep the existing shape of `apps/web/src/features/aidlc/`: `model.ts` is the pure state machine (no React), `store.tsx` keeps a `World` in localStorage and calls `tick()`, screens render from the model. No API, database or real agent in phases 1-3. Phase 4 moves state behind an API module and is gated by an Architect decision.

**Tech Stack:** As pinned in the repo (`AGENTS.md` §2). **No new dependency** in phases 1-3 (the network view is SVG on kit components, §12.10.4). A 3D library in phase 5 needs owner approval and an exact pin (`AGENTS.md` §5).

**Owner of execution:** Core (`docs/team.md`). Product Owner: Alvien.

## Before starting

- [ ] Read `AGENTS.md`, `docs/working-agreement.md`, the PRD §3, §4, §5, §6, §7, §12, §13.
- [ ] **The branch `feat/aidlc-poc-scope` holds uncommitted work by the owner** in `apps/web/src/features/aidlc/` and deleted G3/release pages (seen 16 Dec 2026). Do not overwrite or revert it. Ask the owner whether to build on top of it, have it committed first, or start from `main` in a worktree. Record the answer.
- [ ] Copy language: `AGENTS.md` §10 requires English product copy; the current `/aidlc` screens are Indonesian; PRD §12.1 marks it [TBD]. Get the owner's decision before writing new copy. Default if no answer: English, per `AGENTS.md`.
- [ ] Create the notebook `.superpowers/sdd/aidlc-poc-interface/progress.md` (commits, test results, decisions, what remains).

## Global constraints

- Follow the transparency rules TR-01 to TR-12 (§12.0) on every screen: actor label on every event, reason shown, evidence linked, failures as visible as success, "Simulation" label everywhere.
- Status shown with text, never colour alone; five run states (§12.7).
- Kit patterns only: `PageHeader`, `DataTable`, `Field`, `ConfirmActionDialog`, `BlockedButton`, toasts, tokens for colour and motion (`AGENTS.md` §6-§8).
- Light and dark, 1440 and 390, checked in a browser before a screen is called done (`docs/working-agreement.md`).
- Related tests while working; full `bun run check` before each commit. No push or merge without the owner's permission.

## Phase 1: core flow end to end (Must)

Exit: every scenario in Task 1.6 runs to its expected end state in the browser and in `model.test.ts`.

### Task 1.1: State machine (`model.ts`)

**Files:** Modify `apps/web/src/features/aidlc/model.ts`, `model.test.ts`.

- [ ] Write failing tests first for each transition and limit below.
- [ ] Stages: `intake`, `triage`, `planning`, `g1`, `needsInput`, `building`, `ci`, `qa`, `verified` (waiting G2), `merged`, `parked`, `rejected`, `killed`. Remove `staging`, `g3`, `canary`, `healthy`, `rollback` (FR-UI-12).
- [ ] Triage returns `{ path: "light" | "full", risk, rule }`; high-risk categories always `full` (§5.2). The rule text is stored for display (TR-03).
- [ ] Actors: `Owner`, `Approver`, `Admin` (people), `Planner`, `Builder`, `QA` (agents), `Orchestrator`, `CI` (system). Every log event carries its actor (TR-02).
- [ ] Limits from a policy object (defaults: CI 2, rework 2, replan 1, §7): CI fail retries until the limit, then `parked`; QA `FAIL` reworks, then replan (full path only), then `parked`; `INCONCLUSIVE` and `BLOCKED` park at once and never reach G2.
- [ ] Gates: G1 decided only by `Owner`; G2 only by `Approver` who is not the run's requester (SoD, §4.3). G1 timeout parks; G2 timeout marks escalation, never auto-approves (§6).
- [ ] Blocking questions set `needsInput`; non-blocking ones take the default answer and log it (§5.4).
- [ ] Each run records cost and duration per step, model and version (simulated values, labelled), for TR-06 and TR-12.

### Task 1.2: Store, roles and scenarios

**Files:** Modify `store.tsx`, `shell.tsx`.

- [ ] Role switcher in the header (Owner, Approver, Admin) and an always-visible "Simulation" badge (FR-UI-02, FR-UI-11).
- [ ] Scenario injection for the next run: CI fails twice, QA FAIL three times, QA INCONCLUSIVE, QA BLOCKED, G1 timeout (FR-UI-16). Deterministic, not random.
- [ ] Reset simulation data with confirmation (FR-UI-14).

### Task 1.3: Request pages

**Files:** `new-request-screen.tsx`, `list-screen.tsx`, routes under `apps/web/src/app/(aidlc)/aidlc/requests/`.

- [ ] New request with live triage preview: path, deciding rule, gates ahead, run limits (§12.4, FR-UI-01).
- [ ] Request list: number, title, path, risk, status, current actor, limits used, age, cost; filters and search.

### Task 1.4: Run detail

**Files:** `request-screen.tsx`, `parts.tsx`, `ui.tsx`.

- [ ] Header: title, status, path, current actor, decision button when it is the viewer's turn.
- [ ] Tabs: Summary (plain language, FR-UI-18), Flow (stepper with limit counters, skipped steps for the light path, §12.5), Artifacts (versioned), Log (append-only, filter by actor), Cost. The Live coding tab arrives in phase 2.

### Task 1.5: Decision pages and inbox

**Files:** `gate-screens.tsx`, `inbox-screen.tsx`, new `parked-screen.tsx`, `questions-screen.tsx`, routes `g1`, `g2`, `parked`, `questions`; delete the G3 and release routes if the owner's work has not already.

- [ ] One layout for G1, G2 and Parked: reading material on the left in fixed order, sticky decision panel on the right with who may decide and why a button is blocked (§12.4).
- [ ] G2 shows the 8-part evidence bundle in the order of §12.6; AI comments last; Approve enabled only with CI green, verdict PASS and SoD satisfied (FR-UI-03, FR-UI-08).
- [ ] Parked shows cause, exhausted limits, last evidence and the four options (FR-UI-09).
- [ ] Inbox tabs: Waiting for me, Decided by me, All waiting for people; simple questions answerable inline.
- [ ] Home (`overview-screen.tsx`): "Your turn" cards, small pipeline board, metrics summary, recent activity with actors.

### Task 1.6: End-to-end scenarios

**Files:** `model.test.ts`; a Playwright spec under `apps/web/tests/e2e/` only if the owner asks for E2E (`docs/working-agreement.md`).

- [ ] Light path: request, Builder, CI green, QA PASS, G2 approve, merged; Planner and G1 shown as skipped.
- [ ] Full path: Planner, G1 approve, build, QA PASS, G2, merged.
- [ ] CI fails once then passes; CI fails twice then parked.
- [ ] QA FAIL, rework twice, replan once, then parked.
- [ ] QA INCONCLUSIVE parks; QA BLOCKED parks; neither reaches G2.
- [ ] G1 timeout parks; G2 timeout escalates without approval.
- [ ] Requester switched to Approver cannot approve G2 (blocked with reason).
- [ ] Browser walk-through of each scenario, light and dark, 1440 and 390; notes in the notebook.

## Phase 2: transparency views (Must)

### Task 2.1: Live coding view (§12.11, FR-UI-21)

- [ ] File tree, editor with animated edits labelled "animation of real edits", terminal, current task in plain language, status bar (skill, CI and rework counters, duration, cost), timeline scrubber to replay.
- [ ] Planner, CI and QA variants with the same layout. Content generated from simulation data and labelled "Simulation".
- [ ] Opens from the Live coding tab in Run detail.

### Task 2.2: Network view (§12.10, FR-UI-23, FR-UI-24, FR-UI-26)

- [ ] Star layout, Orchestrator at the centre, fixed node positions, no agent-to-agent edges.
- [ ] Edges labelled with artifacts, particles on handover, loop arcs with counters, dimmed skipped nodes, pulsing "Your turn" on the human node.
- [ ] Click a node opens the live coding view; click an edge shows the artifact, version and time.
- [ ] Flow tab gets a Stepper / Network toggle; Home gets the small network for the focused run (urgency order of §12.12.5).
- [ ] Keyboard focus and screen-reader names on nodes and edges; static under reduced motion; no horizontal page scroll at 390.

### Task 2.3: Prepare design test A (§11.4)

- [ ] All A1 scenarios (A1-1 to A1-11) pass in `model.test.ts` and in a browser walk-through.
- [ ] Seed a fixed simulation dataset for the user sessions: at least one run per A2 task, including a G2 run whose QA verdict is PASS while its diff changes a locked test (A2-6).
- [ ] Per-screen transparency checklist (TR-01 to TR-12), filled by someone who did not build the screen (A3).
- [ ] Hand the owner the dataset, the checklist results and a session script; the team sets the A thresholds before the sessions. The sessions themselves are run by the owner, not by an agent.

## Phase 3: metrics, guide and admin (Should)

- [ ] Metrics page: 5 decision metrics with thresholds or "[TBD] not set by the team", diagnostics, aggregate network (FR-UI-25), each number drills down to its runs.
- [ ] Guide page: 5-step tour, status meanings, glossary, why gates exist.
- [ ] Admin pages read-only from simulation data: Policy, Agents and models, Costs, Run audit (FR-UI-17); Kill switch active (FR-UI-13). Menu follows role (FR-UI-15).

## Phase 4: persistence behind the API (needs Architect decision)

Not started without a recorded decision in `docs/decisions.md`. Scope when approved: an `aidlc` API module following `AGENTS.md` §13, permissions `aidlc.view`, `aidlc.request`, `aidlc.decide_g1`, `aidlc.decide_g2`, `aidlc.manage` (§12.2), web pages guarded with `requirePagePermission`, the simulator moved to the worker. This is what lets the admin area truly manage the work area.

## Phase 5: 3D office (optional, deferred)

Only after phases 1-3 are accepted and a user test shows the network view is not enough (§12.12, decision 8). Requires owner approval of a 3D dependency and an art direction. Lazy-loaded, static fallback, mirrors log events only.

## Handoff back to the owner (per phase)

Per `docs/team.md`: task IDs, decisions taken, files, verification evidence (commands and results), what was not tested, blockers, numbered questions each with a suggestion.
