import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { both, html } from "./render.test-util";
import { WorkBody } from "./work-view";
import type { RailRole } from "../role-rail";

// See the work, the Software Engineer view (PRD 12.11, 0.59): real events only, text only, plain empty states.
const T = Date.UTC(2026, 11, 18, 8, 0, 0);
let seq = 0;
const ev = (e: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind">): RunEvent =>
  ({ v: 4, run: 1, seq: ++seq, at: T + seq * 1000, source: "agent", basis: "evidence", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const limits = { ci: { used: 1, max: 2 }, rework: { used: 1, max: 2 }, replan: { used: 0, max: 1 } };
const steps = [{ key: "request", state: "done" }, { key: "plan", state: "done" }, { key: "planApproval", state: "done" }, { key: "build", state: "current" }, { key: "finalApproval", state: "todo" }, { key: "added", state: "todo" }] as const;
const rail: RailRole[] = [
  { agent: "BusinessAnalyst", state: "skipped" }, { agent: "Planner", state: "done" }, { agent: "Architect", state: "skipped" }, { agent: "Designer", state: "done" },
  { agent: "TestAutomation", state: "done" }, { agent: "Builder", state: "now", task: 3, of: 5 }, { agent: "Security", state: "next" }, { agent: "QA", state: "later" },
];
const body = (events: RunEvent[], o: { live?: boolean; summary?: boolean; rail?: RailRole[]; gate?: "g1" | "g2" } = {}) =>
  h(WorkBody, { actor: "Builder", events, steps, limits, live: o.live ?? false, now: T + 60_000, summary: o.summary ?? false, onSummary: () => {}, rail: o.rail ?? rail, gate: o.gate ?? null });

describe("Summary only and the dock (PRD 12.11, curation: no slider, no speed control)", () => {
  const tasks = [{ title: "Read the list", done: true }, { title: "Add the button", done: false }, { title: "Write tests", done: false }];
  it("Summary only keeps the header and the rail and says one sentence; the files, editor and terminal go", () => {
    seq = 0;
    const events = [ev({ actor: "Orchestrator", kind: "step", source: "system", title: "Task list updated", tasks }), ev({ actor: "Builder", kind: "edit", file: "src/a.js", patch: "@@ -1 +1 @@\n-a\n+b" })];
    const { en, id } = both(body(events, { live: true, summary: true }));
    expect(en).toMatch(/<button[^>]*aria-pressed="true"[^>]*bg-tray[^>]*>[\s\S]*?Summary only/);
    // Focus lands on who is working when the sheet opens (not a control): the heading block takes it.
    expect(en).toMatch(/data-slot="work-heading" tabindex="-1"/);
    expect(en).toContain("The Software Engineer is on task 2 of 3: Add the button.");
    expect(id).toContain("tugas 2 dari 3");
    expect(en.match(/data-slot="role-node"/g)).toHaveLength(8);
    expect(en).not.toContain('data-slot="work-tab"');
    expect(en).not.toContain("Terminal");
    const full = html(body(events, { live: true }));
    expect(full).toMatch(/<button[^>]*aria-pressed="false"[^>]*>[\s\S]*?Summary only/);
    expect(full).not.toContain("The Software Engineer is on task");
  });
  it("one 52 px bar (v4): who, the title cut to one line with its full text on hover, the mini rail, the run's facts and Summary only; no Replay", () => {
    seq = 0;
    const long = "Code written for the monthly invoice export with the date range in the file name and the totals row";
    const withLines = html(body([ev({ actor: "Builder", kind: "edit", file: "src/a.js", patch: "@@ -1 +1 @@\n-a\n+b" }), ev({ actor: "Builder", kind: "step", title: long, cost: 0.1, ms: 1000 })]));
    const bar = withLines.slice(withLines.indexOf('data-slot="work-bar"'), withLines.indexOf("</header>"));
    expect(withLines).toMatch(/<header data-slot="work-bar" class="[^"]*\bh-13\b/);
    expect(bar).toMatch(new RegExp(`<p title="${long}" class="[^"]*\\btruncate\\b`));
    // In order on the one row: the rail, the facts (no cost limit, decision 34), then Summary only.
    expect(bar).toMatch(/data-slot="role-node"[\s\S]*Started[\s\S]*\$0\.10[\s\S]*Fix attempts 1[\s\S]*Summary only/);
    expect(bar).not.toMatch(/ of \$/);
    expect(withLines).not.toContain('data-slot="work-dock"');
    expect(withLines).not.toContain("Replay");
    expect(withLines).not.toContain('type="range"');
    expect(withLines).not.toMatch(/speed/i);
  });
});

describe("See the work: the Software Engineer view", () => {
  it("files touched, the change as numbered diff lines, the terminal with exit code and the status bar", () => {
    seq = 0;
    const events = [
      ev({ actor: "Builder", kind: "step", title: "Step started" }),
      ev({ actor: "Builder", kind: "edit", file: "src/date.js", patch: "@@ -1,2 +1,2 @@\n const a = 1;\n-const b = 2;\n+const b = '<b>3</b>';" }),
      ev({ actor: "TestAutomation", kind: "edit", file: "tests/acceptance/x.test.js", patch: "@@ -0,0 +1 @@\n+t" }),
      ev({ actor: "Builder", kind: "step", title: "Code and self-tests pushed (effort medium)", cost: 0.42, ms: 90_000 }),
      ev({ actor: "CI", kind: "command", source: "system", command: "bun test", exit: 1, ms: 1500, text: "✓ formats a date\n✗ keeps two decimals" }),
    ];
    const { en, id } = both(body(events, { live: true }));
    // Polish against mockup B: plain headline, a solid role-coloured avatar, labelled stage pills, file tabs, "Line n".
    expect(en).toContain("Code and its own tests handed in");
    expect(en).not.toContain("(effort medium)");
    expect(en).toMatch(/data-slot="work-avatar"[^>]*bg-role-se text-role-on[^>]*><span data-slot="role-glyph" data-role="Builder"/);
    expect(en.match(/data-slot="role-node"/g)).toHaveLength(8);
    expect(en).not.toContain('data-slot="work-step"');
    expect(en).not.toContain("plain-stepper");
    expect(en).toContain("task list shows here once the System Analyst writes it.");
    // The latest logged list: done ones ticked, the first undone one current, "n of m".
    const listed = both(body([...events, ev({ actor: "Orchestrator", kind: "step", source: "system", title: "Task list updated", tasks: [{ title: "Read the list", done: true }, { title: "Add the button", done: false }, { title: "Write tests", done: false }] })]));
    // Steps counts what is done, the rail names the task under way: "1 of 3 done" beside "Task 2 of 3" (design).
    expect(listed.en).toContain("1 of 3 done");
    expect(listed.id).toContain("1 dari 3 selesai");
    expect(listed.en).toMatch(/data-task="done"[^>]*>[\s\S]*?Read the list/);
    expect(listed.en).toMatch(/data-task="current" aria-current="step"[^>]*>[\s\S]*?Add the button/);
    expect(listed.en).toMatch(/data-task="todo"[^>]*>[\s\S]*?Write tests/);
    expect(listed.en).not.toContain("task list shows here once");
    // A skipped step says so in words, not only to screen readers; the rail follows the step list's length.
    const skipped = html(h(WorkBody, { actor: "Builder", events, steps: steps.map((s) => (s.key === "plan" ? { ...s, state: "skipped" as const } : s)), limits, live: false, now: T, summary: false, onSummary: () => {} }));
    // Light path (design, first real run): no plan is ever written, so Steps says so instead of waiting for one.
    expect(skipped).toContain("A small change has no written plan. The Software Engineer works from the request.");
    expect(skipped).not.toContain("once the System Analyst writes it");
    expect(en).toMatch(/<ol aria-label="Who works on this request, in order" class="[^"]*\bflex h-13\b/);
    expect(en.match(/data-slot="work-tab"/g)).toHaveLength(1);
    expect(en).toContain("Line 1");
    expect(en).not.toContain("@@ -1,2 +1,2 @@");
    expect(en).toContain("❯");
    expect(en).toContain("✗");
    expect(en).toContain(">Live<");
    expect(en).toContain("src/date.js");
    expect(en).not.toContain("tests/acceptance/x.test.js"); // another agent's file
    expect(en).toContain("&lt;b&gt;3&lt;/b&gt;"); // text, never HTML
    expect(en).not.toContain("<b>3</b>");
    expect(en).toMatch(/data-line="add"[^>]*>[\s\S]*?>2<[\s\S]*?const<\/span> b/);
    expect(en).not.toContain("Animation of a real edit"); // taken out, Alvien, 30 Dec 2026
    expect(en).toContain("bun test");
    expect(en).toContain("exit 1");
    expect(en).toContain("✗ keeps two decimals");
    expect(en).toContain("Fix attempts 1");
    expect(en).toContain("$0.42");
    expect(id).toContain("Percobaan perbaikan 1");
  });

  it("the editor gets the main space; the terminal is capped at about a third of the body and scrolls itself (Alvien, 1875 px)", () => {
    seq = 0;
    const events = [ev({ actor: "Builder", kind: "edit", file: "a.ts", patch: "@@ -1 +1 @@\n-a\n+b" }), ev({ actor: "CI", kind: "command", source: "system", command: "bun test", exit: 0, ms: 9, text: "ok" })];
    const { en } = both(body(events, { live: true }));
    // The change starts with 45 percent, the Terminal with 55 (0.9 to 1.1); people move the line between them.
    expect(en).toMatch(/data-slot="work-split"[\s\S]*?flex:45 1 0px[\s\S]*?role="separator"[\s\S]*?flex:55 1 0px/);
    expect(en).not.toContain("max-h-72");
    expect(en).toMatch(/aria-label="Terminal"[\s\S]*?data-slot="terminal-scroll"[^>]*scroll-quiet/);
  });

  it("editor and terminal are one dark panel in both themes, a hairline between; neon syntax; diff bands with a +/− gutter (PRD 0.68)", () => {
    seq = 0;
    const events = [
      ev({ actor: "Builder", kind: "edit", file: "ui/labels.ts", patch: "@@ -1,2 +1,2 @@\n // labels\n-export const empty = \"No tasks yet\";\n+export const empty = \"Nothing to do yet\";" }),
      ev({ actor: "CI", kind: "command", source: "system", command: "bun test", exit: 0, ms: 2100, text: "✓ 3 pass" }),
      ev({ actor: "CI", kind: "command", source: "system", command: "bun run lint", exit: 1, ms: 800, text: "1 problem" }),
    ];
    const { en } = both(body(events, { live: true }));
    // One panel: the split itself is the dark surface, and the editor and terminal draw no card of their own.
    expect(en).toMatch(/data-slot="work-split"[^>]*bg-code-panel/);
    expect(en).toMatch(/role="separator"[^>]*aria-orientation="horizontal"[^>]*aria-label="Size of the change and the Terminal"/);
    expect(en).not.toMatch(/aria-label="(Editor|Terminal)"[^>]*bg-card/);
    // A keyword pink, a string mint, flat (PRD 1.40: no glow); a comment grey italic.
    expect(en).toMatch(/<span class="[^"]*text-code-pink[^"]*">export<\/span>/);
    expect(en).toMatch(/<span class="[^"]*text-code-mint[^"]*">&quot;Nothing to do yet&quot;<\/span>/);
    expect(en).toMatch(/<span class="[^"]*text-code-mute[^"]*italic[^"]*">\/\/ labels<\/span>/);
    // Diff bands: added on the green band with +, removed on the red band struck through with − (U+2212), plain text.
    expect(en).toMatch(/data-line="add"[^>]*bg-code-add[\s\S]*?>\+</);
    expect(en).toMatch(/data-line="del"[^>]*bg-code-del[^>]*>[\s\S]*?>\u2212<[\s\S]*?line-through[^>]*>export const empty = &quot;No tasks yet&quot;;</);
    // TERMINAL in small caps; a row per command with its status dot and duration.
    expect(en).toMatch(/aria-label="Terminal"[\s\S]*?uppercase[^>]*>[\s\S]*?Terminal/);
    expect(en).toMatch(/data-slot="term-row" data-status="ok"[\s\S]*?bun test[\s\S]*?2,100 ms/);
    expect(en).toMatch(/data-slot="term-row" data-status="fail"[\s\S]*?bun run lint[\s\S]*?exit 1/);
    // The result stands out: a pass line mint, other output quiet (design review of 60618cf).
    expect(en).toMatch(/<p class="[^"]*text-code-mint[^"]*">✓ 3 pass<\/p>/);
    expect(en).toMatch(/<p class="[^"]*text-code-mute[^"]*">1 problem<\/p>/);
    // The tabs sit over the code.
    expect(en).toMatch(/data-slot="work-tab"[\s\S]*?data-line=/);
  });

  it("the role rail replaces the stage pills: every role in order with its icon and state (PRD 0.66, 0.69)", () => {
    seq = 0;
    const { en, id } = both(body([], { live: true }));
    expect(en).toMatch(/<ol aria-label="Who works on this request, in order"/);
    const nodes = [...en.matchAll(/data-slot="role-node" data-agent="(\w+)" data-state="(\w+)"/g)].map((m) => `${m[1]}:${m[2]}`);
    expect(nodes).toEqual(rail.map((r) => `${r.agent}:${r.state}`));
    // A mini rail (v4): no words under the circles; each is a button named with its role and state, its name shown on
    // hover, focus or a click: the done roles' own wording, the task count, Next, Later, Not needed.
    for (const [agent, name] of [["Planner", "System Analyst · Plan written"], ["Builder", "Software Engineer · Task 3 of 5"], ["Security", "Security Engineer · Next"],
      ["QA", "QA Engineer · Later"], ["BusinessAnalyst", "Business Analyst · Not needed"]] as const) {
      expect(en).toMatch(new RegExp(`data-agent="${agent}"[^>]*>(?:(?!data-slot="role-node")[\\s\\S])*?<button type="button" aria-label="${name}"[\\s\\S]*?<span aria-hidden="true" data-slot="role-tip"[^>]*>${name}</span>`));
    }
    expect(id).toContain("Tugas 3 dari 5");
    // The one at work moves and carries its progress ring; a done one has its green check.
    expect(en).toMatch(/data-agent="Builder" data-state="now"[\s\S]*?data-role-move="loop"[\s\S]*?data-slot="role-ring"/);
    // The mini rail has no travelling dot (v4 hides it): the ring and the moving glyph say who works.
    expect(en).not.toMatch(/data-slot="role-spark"/);
    expect(en).toMatch(/data-agent="Planner" data-state="done"[\s\S]*?data-role-move="once"[\s\S]*?data-slot="role-check"/);
    expect(en).toMatch(/data-agent="BusinessAnalyst" data-state="skipped"[^>]*>[\s\S]*?border-dashed/);
    // The line is brand-accent from the start up to the role at work, --line after it (design review of afea9b3).
    const segs = [...en.matchAll(/data-slot="role-line" data-to="(\w+)" class="[^"]*\b(bg-brand-accent|bg-line)\b/g)].map((m) => `${m[1]}:${m[2]}`);
    expect(segs).toEqual(["Planner:bg-brand-accent", "Architect:bg-brand-accent", "Designer:bg-brand-accent", "TestAutomation:bg-brand-accent", "Builder:bg-brand-accent", "Security:bg-line", "QA:bg-line"]);
    // The header's avatar is the role's icon, moving while it works.
    expect(en).toMatch(/data-slot="work-avatar"[\s\S]*?data-role-move="loop"/);
  });

  it("shapes and entry (PRD 0.66): Steps a dot timeline, files as pills, large radii, parts appear in order", () => {
    seq = 0;
    const tasks = [{ title: "Read the list", done: true }, { title: "Add the button", done: false }, { title: "Write tests", done: false }];
    const en = html(body([ev({ actor: "Orchestrator", kind: "step", source: "system", title: "Task list updated", tasks }), ev({ actor: "Builder", kind: "edit", file: "src/a.js", patch: "@@ -1 +1 @@\n-a\n+b" })], { live: true }));
    // A timeline: one line down the left, a dot per task (done green with a check, current accent with a halo, todo hollow).
    expect(en).toMatch(/data-slot="task-timeline"[^>]*>[\s\S]*?data-slot="timeline-line" class="[^"]*bg-line-strong/);
    expect(en).toMatch(/data-task="done"[\s\S]*?data-slot="task-dot"[^>]*bg-healthy-mark/);
    expect(en).toMatch(/data-task="current"[\s\S]*?data-slot="task-dot"[^>]*bg-brand-accent[^>]*ring-4/);
    expect(en).toMatch(/data-task="todo"[\s\S]*?data-slot="task-dot"[^>]*ring-line/);
    // The open file is a pill; the side column has the large radius.
    expect(en).toMatch(/<button type="button" aria-pressed="true" class="[^"]*rounded-full[^"]*">[\s\S]*?src\/a\.js/);
    expect(en).toMatch(/<aside class="[^"]*rounded-xl/);
    // Entry in order: the body's parts, the rail's roles, the tasks and the files (stagger-children: reduced motion fades).
    expect(en).toMatch(/data-slot="work-body" class="[^"]*stagger-children/);
    expect(en).toMatch(/<ol aria-label="Who works on this request, in order" class="[^"]*stagger-children/);
    expect(en).toMatch(/data-slot="task-timeline" class="[^"]*stagger-children/);
  });

  it("waiting at G1 or G2: the header says so and nothing moves (design, PRD 0.69)", () => {
    seq = 0;
    const still: RailRole[] = rail.map((r) => (r.state === "now" ? { agent: r.agent, state: "done" as const } : r));
    const g2 = both(body([], { rail: still, gate: "g2" }));
    expect(g2.en).toContain("Waiting for final approval");
    expect(g2.en).not.toContain('data-role-move="loop"');
    expect(g2.en).not.toContain("role-spark");
    expect(html(body([], { rail: still, gate: "g1" }))).toContain("Waiting for plan approval");
    expect(g2.id).toContain("Menunggu persetujuan akhir");
  });

  it("a file without a patch says so with its name; nothing yet says when it fills", () => {
    seq = 0;
    const one = html(body([ev({ actor: "Builder", kind: "edit", file: "assets/logo.png" })]));
    expect(one).toContain("This change has no line view.");
    expect(one).toContain("assets/logo.png");
    const none = html(body([]));
    expect(none).toContain("The change shows here once the agent edits a file.");
    expect(none).toContain("Commands show here once the automatic checks run on this change.");
    expect(none).toContain("No file changed yet.");
    expect(none).toContain("The plan&#x27;s task list shows here");
  });

  it("never shows a made-up sample in place of real code (decision 34: no Practice)", () => {
    seq = 0;
    const p = html(body([ev({ actor: "Builder", kind: "edit", file: "src/date.js" })]));
    expect(p).not.toContain("format-date.js");
    expect(p).not.toContain("Practice");
    expect(p).toMatch(/<aside[\s\S]*?src\/date\.js/);
    const empty = html(body([]));
    expect(empty).toContain("No file changed yet.");
    expect(empty).toContain("The change shows here once the agent edits a file.");
    expect(empty).not.toContain("format-date.js");
  });

  it("a locked test is marked on the QA Automation view", () => {
    seq = 0;
    const q = html(h(WorkBody, { actor: "TestAutomation", events: [ev({ actor: "TestAutomation", kind: "edit", file: "tests/acceptance/x.test.js", patch: "@@ -0,0 +1 @@\n+t" })], steps, limits, live: false, now: T, summary: false, onSummary: () => {} }));
    expect(q).toContain("Locked test");
  });
});

describe("live activity in the Terminal (design ruling, 23 Dec 2026)", () => {
  const activity = [
    { seq: 1, head: "Reading src/a.js", lines: [] },
    { seq: 2, head: "Writing src/b.js (1 line)", lines: ["+ <script>alert(1)</script>", "<img src=x onerror=alert(2)>"] },
  ];
  it("shows what the agent does, block by block, as text only: markup in a block is never markup on the page", () => {
    seq = 0;
    const out = html(h(WorkBody, { actor: "Builder", events: [], steps, limits, live: true, now: T, summary: false, onSummary: () => {}, rail, activity }));
    expect(out).toContain('data-slot="live-row"');
    expect(out).not.toContain("What the agent does, as it does it"); // taken out, Alvien, 30 Dec 2026
    // The opening word in its kind's colour, the rest plain: together the line as it was reported.
    expect(out).toMatch(/<span class="[^"]*text-code-cyan[^"]*">Reading<\/span> src\/a\.js<\/p>/);
    expect(out).toMatch(/<span class="[^"]*text-code-mint[^"]*">Writing<\/span> src\/b\.js \(1 line\)<\/p>/);
    // The typed line is in the editor in its syntax colours, still as text.
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain("(1)&lt;/script&gt;");
    expect(out).not.toContain("<script>");
    expect(out).not.toMatch(/<img[^>]*onerror/);
    expect(out).not.toContain("Commands show here once");
  });
  it("without blocks (a week old, or recorded) the Terminal shows the run log's commands as before, never an empty box", () => {
    seq = 0;
    const events = [ev({ actor: "Builder", kind: "command", command: "bun test", exit: 0, text: "3 pass" })];
    const out = html(h(WorkBody, { actor: "Builder", events, steps, limits, live: false, now: T, summary: false, onSummary: () => {}, rail, activity: [] }));
    expect(out).not.toContain('data-slot="live-row"');
    expect(out).not.toContain("Commands the system ran on this change"); // taken out, Alvien, 30 Dec 2026
    expect(out).toContain("bun test");
  });
  it("a live read that failed says so with Retry, in the Terminal, and the run log's commands stay under it", () => {
    seq = 0;
    const events = [ev({ actor: "Builder", kind: "command", command: "bun test", exit: 0, text: "3 pass" })];
    const { en, id } = both(h(WorkBody, { actor: "Builder", events, steps, limits, live: true, now: T, summary: false, onSummary: () => {}, rail, activity: [], onActivityRetry: () => {} }));
    expect(en).toMatch(/role="alert"[^>]*>[^<]*live activity/i);
    expect(en).toMatch(/<button[^>]*>[\s\S]*?Try again<\/button>/);
    expect(en).toContain("bun test");
    expect(id).not.toContain("live activity");
    const fine = html(h(WorkBody, { actor: "Builder", events, steps, limits, live: true, now: T, summary: false, onSummary: () => {}, rail, activity: [] }));
    expect(fine).not.toContain('role="alert"');
  });
});

describe("live activity outside the editor views", () => {
  const activity = [{ seq: 1, head: "Reading .aidlc/project.json", lines: ["  Read 31 lines"] }];
  const of = (actor: "Planner" | "Architect" | "Designer" | "Security", rows: typeof activity) =>
    html(h(WorkBody, { actor, events: [], steps, limits, live: true, now: T, summary: false, onSummary: () => {}, rail, activity: rows }));
  it("the document roles and the Security Engineer show what they do while they do it", () => {
    for (const actor of ["Planner", "Architect", "Designer", "Security"] as const) {
      expect(of(actor, activity), actor).toMatch(/>Reading<\/span> \.aidlc\/project\.json<\/p>/);
      expect(of(actor, []), `${actor}, nothing yet`).not.toContain('data-slot="live-terminal"');
    }
    // At work before its first log line: the title says so, never "Not started".
    expect(of("Planner", activity)).toContain("Working on this request");
  });
});

describe("live coding shows in the change, not in the Terminal (Alvien, 23 Dec 2026)", () => {
  const typing = [{ seq: 1, head: "Writing src/page.html", lines: ["+ <h1>Bali</h1>"] }, { seq: 2, head: "Writing src/page.html (from line 2)", lines: ["+ <p>Ubud</p>"] }];
  const slot = (out: string, from: string) => out.slice(out.indexOf(from));
  const of = (actor: "Builder" | "Planner", activity: typeof typing, live = true) =>
    html(h(WorkBody, { actor, events: [], steps, limits, live, now: T, summary: false, onSummary: () => {}, rail, activity }));
  it("the editor holds the typed lines and says so; the Terminal has one row for the file", () => {
    const out = of("Builder", typing), terminal = slot(out, 'data-slot="terminal-scroll"'), editor = out.slice(0, out.indexOf('data-slot="terminal-scroll"'));
    expect(editor.replace(/<[^>]+>/g, "")).toContain("Ubud");
    expect(editor).toContain('data-slot="typing-now"');
    expect(editor).toContain('data-slot="code-cursor"');
    expect(terminal.replace(/<[^>]+>/g, "")).not.toContain("Ubud");
    expect(terminal.match(/data-slot="live-row"/g)).toHaveLength(1);
  });
  it("once the step is over the editor shows the change itself, never old typing", () => {
    expect(of("Builder", typing, false)).not.toContain('data-slot="typing-now"');
  });
  it("a long answer handed in stays folded with its text one press away; short ones and other work show at once (PRD 1.40)", () => {
    const long = ["one", "two", "three", "four"];
    const out = of("Builder", [{ seq: 1, head: "Searching for x", lines: long }, { seq: 2, head: "Handing in the answer", lines: long }, { seq: 3, head: "Handing in the answer", lines: ["short"] }, { seq: 4, head: "  ⎿ 21 results", lines: long }], false);
    expect(out.match(/<details data-slot="term-answer"/g)).toHaveLength(1);
    expect(out).not.toMatch(/<details data-slot="term-answer"[^>]* open/);
    expect(out).toMatch(/<summary[^>]*>[\s\S]*?Show the answer[\s\S]*?<\/summary>[\s\S]*?>three</);
  });
  it("a document grows in its own place while it is written", () => {
    const out = of("Planner", [{ seq: 1, head: "Writing .aidlc/runs/5/plan.md", lines: ["+ # Plan", "+ Enam gambar"] }]);
    expect(slot(out, "<article")).toMatch(/Enam gambar/);
    expect(slot(out, 'data-slot="live-terminal"')).not.toContain("Enam gambar");
    expect(out).toContain('data-slot="doc-cursor"');
  });
});
