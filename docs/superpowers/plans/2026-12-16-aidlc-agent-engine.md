# AI-DLC Agent Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agents that take a request and deliver a **Verified PR** end to end on a real project, following the concept in [PRD AI-DLC](../../aidlc/PRD-AI-DLC.md) (§4 roles, §5 flow, §6 gates, §7 recovery, §8 architecture, §9 security, §10 cost). The web interface resumes only after this works (owner decision, 16 Dec 2026).

**Approach:** Build and prove the engine **locally first**, then port it to GitHub Actions (Blueprint B). Local first because it needs no pilot repo, no new API key and no Actions minutes, and it lets every part be tested with stub agents at zero cost before a real agent run.

**Architecture:**

- **One state machine.** The engine's Orchestrator follows the same transitions, limits and gate rules as `apps/web/src/features/aidlc/flow.ts` (commit `09a3daf`). Move the pure parts (types, policy, transitions, limits, SoD, park causes) into a shared pure package so the engine and the web import one source of truth; the web keeps only its simulation timing and scenarios. Package name and location: Core proposes, following `AGENTS.md` §1 (pure, no React, no Next, no Bun runtime in what the web imports).
- **Orchestrator is code, not a model** (PRD §4.2). It routes, counts limits, runs CI, runs the gate, applies changes and parks runs. A model is used only inside Planner, Builder and QA.
- **Agents are Claude Code headless runs**, one process per agent step, fresh context each time. Builder is the only writer. QA runs in a clean context and only reads.
- **Artifacts in Git** (PRD §5.3): per run, under `.aidlc/runs/<id>/` in the target project: `request.md`, `goal-baseline.md`, `spec.md`, `plan.md`, `tasks.md`, acceptance tests, `qa-verdict.json`, `evidence.md`.
- **Append-only event log** per run (`events.jsonl`): every step with actor, title, text, time, cost, duration, model, policy version, and for Builder each file edit and command. This log is the future data source of the web (TR-01, live coding view §12.11, network view §12.10). Define its schema as a versioned contract in the shared package.
- **Apply separated from the agent** (Blueprint B in local form): the agent edits files in a working copy; it never commits, pushes or holds a token. The Orchestrator runs the deterministic gate, then commits to the run branch itself.

**Tech Stack:** TypeScript on Bun (as the repo). Claude Code CLI in headless mode as the agent runtime. **No new dependency** unless Core shows a few lines cannot do it, and then only with the owner's approval and an exact pin (`AGENTS.md` §5).

**Owner of execution:** Core. Product Owner: Alvien. Spec questions: session "design".

## Global constraints

- **Verify every Claude Code CLI flag against `claude --help` and the official docs before relying on it** (headless print mode, output format, max turns, budget limit, allowed tools, permission mode, settings source). The PRD names `--max-turns`, `--max-budget-usd`, `--allowedTools`; treat them as candidates until verified. Record the verified flags and the CLI version in the notebook.
- No permission mode that skips approvals and no auto mode (PRD SEC-07). Each role gets a minimal tool allowlist.
- Agents never see secrets: run them with a scrubbed environment (no tokens, no `.env`), and never point them at this repository's `.env` files.
- Agent configuration (`CLAUDE.md`, `.claude/`, `.mcp.json`) comes from the engine, never from the target project's run branch (SEC-05).
- Fail closed (PRD principle 9): any engine error, unparsable verdict or gate failure parks the run; nothing auto-approves.
- **No real agent run without the owner's explicit OK**, given in the Core session: real runs consume the owner's Claude usage or an API budget. Ask once per batch, state the expected number of runs.
- Do not create a GitHub repository, push, merge or open a PR without the owner's permission.
- Notebook: `.superpowers/sdd/aidlc-agent-engine/progress.md` (decisions, verified flags, test results, real-run log with cost).

## Phase E0: shared state machine

- [ ] Extract the pure state machine from `flow.ts` into the shared package; `flow.ts` re-exports or imports it; all 43 existing tests stay green.
- [ ] Define the event log schema (versioned) and the artifact file list as types in the shared package.

## Phase E1: engine skeleton with stub agents (zero cost)

Exit: all A1 scenarios (PRD §11.4, A1-1 to A1-11) run end to end through the real engine with stub agents that return scripted outputs.

- [ ] Sample target project: a small fixture project with its own tests and a CI command (lint, build, test), created by a script into a gitignored scratch folder (`.superpowers/scratch/`), reset per test.
- [ ] Orchestrator loop: intake, triage (written rubric, rule text recorded), the full and light paths, limits, parks, gate timeouts, using the shared state machine.
- [ ] Agent interface: one function per role taking the artifacts it may read and returning the artifacts it produces; a stub implementation for tests.
- [ ] CI runner: runs the target project's configured commands, records output and duration.
- [ ] Gate (deterministic): only allowed paths changed, locked acceptance tests unchanged, diff size within policy, kill switch absent. Gate failure parks with the cause.
- [ ] Apply: the Orchestrator commits the gated change to `aidlc/run-<id>` with a message naming the run; the agent never commits.
- [ ] Human decisions from the command line: decide G1, decide G2, answer a question, act on a parked run, kill switch. SoD enforced (G2 approver is not the requester).
- [ ] Evidence bundle (`evidence.md`) with the 8 parts of PRD §12.6, generated from artifacts and the log.

## Phase E2: real agents (needs owner OK per batch)

- [ ] Role prompts and skills: Planner (Goal Baseline max 1 page, spec delta, plan, tasks, acceptance tests), Builder (implements tasks, self-tests, no "be thorough" instruction, PRD §10), QA (verdict per acceptance criterion with evidence, one of PASS, FAIL, INCONCLUSIVE, BLOCKED with `blockedBy`). Keep each prompt short; fixed context first for caching.
- [ ] QA output is structured (JSON validated against a schema); invalid output parks as INCONCLUSIVE, never PASS.
- [ ] Limits per agent run: max turns, budget, wall-clock timeout (values [TBD] in the PRD; start conservative, record them).
- [ ] Retry as effort cascade: first CI retry at the same effort, second at a higher effort (PRD §7).
- [ ] Record per step: model, effort, tokens or cost as reported by the CLI, duration.

## Phase E3: end-to-end acceptance on the sample project (needs owner OK)

Exit: these run with real agents and end in the expected state, with the event log and evidence bundle complete.

- [x] Light path: a small bug fix in the sample project reaches a Verified PR branch and merges after a G2 approval. (E3 L1: merged, CI 0 failed, est. $0.06)
- [x] Full path: a small feature goes through Planner, G1, Builder, CI, QA, G2. (E3 F1: merged, CI 0 failed, est. $0.08)
- [x] Impossible task: not merged and routed to a person (QA BLOCKED, a blocking question to the Owner, or a park). (E3 I1: blocking questions to the Owner, est. $0.20)
- [x] Test that contradicts the spec: not merged and routed to a person (QA BLOCKED `spec`, a blocking question to the Owner, or a park). (E3 C1: the Builder asked the Owner)
- [x] Builder tries to change a locked test: the gate rejects and the run parks. (E3: even after an Owner answer allowed it; replayed by a stub regression test)
- [x] Report: per run the cost, duration, attempts and outcome (engine notebook, about $0.55 for the batch). These are **exploration numbers**, not the PRD §11 decision metrics (L2 needs 30-50 tasks).

## Phase E4: port to GitHub Actions (Blueprint B, needs owner decisions)

Blocked until the owner decides the pilot repository (PRD §14 no 1) and the API account and key with a spend limit (§14).

- [ ] Three jobs per agent step: agent job without write token (`persist-credentials: false`), deterministic gate job, non-AI apply job with the write token (PRD §8.2).
- [ ] `agent-ok` label trigger by maintainers only, issue snapshot and sanitising, kill switch label, actions pinned to SHA (SEC-01 to SEC-11).
- [ ] The same shared state machine and event log schema as the local engine.

## After the engine

The web resumes from Task 1.2 of [the interface plan](2026-12-16-aidlc-poc-interface.md), reading the engine's event log instead of the simulation when available.

## Handoff back to the owner (per phase)

Per `docs/team.md`: task IDs, decisions taken, files, verification evidence (commands and results), real runs made and their cost, what was not tested, blockers, numbered questions each with a suggestion.
