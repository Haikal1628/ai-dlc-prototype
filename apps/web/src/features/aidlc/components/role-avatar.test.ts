// @vitest-environment happy-dom
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { inApp } from "./render.test-util";
import { Face } from "./flow-stepper";
import { dotFill } from "./activity-feed";
import { RoleAvatar, roleFill } from "./role-avatar";

/** The ink that reads on a fill: white on an agent's own colour (the same in both themes), the page's colour on one that gets lighter in the dark. */
const ink = (classes: string) => (/\bbg-role-/.test(classes) ? "text-role-on" : "text-bg");
const inks = (classes: string) => classes.match(/\btext-(role-on|bg)\b/g);

describe("letters and icons on a coloured disc read in both themes", () => {
  it("a role's fill brings its own ink", () => {
    for (const a of ["Planner", "Builder", "QA", "Approver", "Orchestrator"] as const) expect(inks(roleFill(a)), a).toEqual([ink(roleFill(a))]);
    expect(roleFill("Builder")).toContain("bg-role-se");
    expect(roleFill("Approver")).toContain("bg-cat-slate");
  });
  it("on every disc that shows one: the avatar, a face whose account is gone, and an activity dot", () => {
    const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
    for (const actor of ["Builder", "Approver"] as const) {
      for (const out of [html(h(RoleAvatar, { actor, name: "Some One" })), html(inApp(h(Face, { who: actor === "Builder" ? { kind: "agent", actor } : { kind: "person", role: actor, name: null } } as never)))]) {
        const disc = /class="([^"]*rounded-full[^"]*)"/.exec(out)![1]!;
        expect(inks(disc), disc).toEqual([ink(disc)]);
      }
    }
    for (const e of [{ decision: "approved" }, { decision: "changes" }, { decision: "rejected" }, { who: { kind: "system" } }, { who: { kind: "agent", actor: "QA" } }, { who: { kind: "person", role: "Approver" } }]) {
      const c = dotFill(e as never);
      expect(inks(c), c).toEqual([ink(c)]);
    }
  });
});
