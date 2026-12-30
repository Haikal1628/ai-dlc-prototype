/**
 * What the AI works with besides Claude Code itself, for Settings / AI helpers ("The tools behind the AI"). The web and the
 * API may not import the engine, so the facts stand here and `engine-tools.test.ts` in the API holds them to the engine's
 * own code: change the engine and that test fails until this file says so too.
 */
/** Where a project's own check commands run: straight on the server, with no sandbox around them (`runCi`; K3 changes it). */
export const CHECKS_RUN_ON = "server";
/** The skills given out, by their published names, under the one agent that gets them (the engine's `ROLE_SKILLS`). */
export const AGENT_SKILLS = [
  { agent: "Designer", skills: [
    { folder: "frontend-design", name: "Frontend Design" },
    { folder: "ui-ux-pro-max", name: "UI/UX Pro Max" },
    { folder: "impeccable", name: "Impeccable" },
    { folder: "web-design-guidelines", name: "Web Design Guidelines" },
    { folder: "unslop", name: "Unslop" },
  ] },
  { agent: "Builder", skills: [
    { folder: "ponytail", name: "Ponytail" },
    { folder: "karpathy", name: "Karpathy Guidelines" },
    { folder: "ecc", name: "ECC" },
    { folder: "mattpocock", name: "Matt Pocock Skills" },
    { folder: "superpowers", name: "Superpowers" },
  ] },
  { agent: "Security", skills: [{ folder: "cloudflare", name: "Cloudflare Security Audit" }] },
] as const;
