/**
 * What the AI works with besides Claude Code itself, for Settings / AI helpers ("The tools behind the AI"). The web and the
 * API may not import the engine, so the facts stand here and `engine-tools.test.ts` in the API holds them to the engine's
 * own code: change the engine and that test fails until this file says so too.
 */
/** Where a project's own check commands run: straight on the server, with no sandbox around them (`runCi`; K3 changes it). */
export const CHECKS_RUN_ON = "server";
/** The skills given to an agent, by their published names, and the one agent that gets them (`SKILL_FILES`, `SLOP_FILES`). */
export const AGENT_SKILLS: readonly { folder: string; name: string }[] = [
  { folder: "frontend-design", name: "Frontend Design" },
  { folder: "ui-ux-pro-max", name: "UI/UX Pro Max" },
  { folder: "impeccable", name: "Impeccable" },
  { folder: "web-design-guidelines", name: "Web Design Guidelines" },
];
export const SKILLS_AGENT = "Designer";
