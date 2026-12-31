import { TEAM, type TeamAgent } from "./org-policy";
import { isEnded, type RunState } from "./run";

/**
 * "Cost and retries" on Settings / AI helpers (PRD 19.7, M-5): what each agent cost and how often it had to work again, per
 * model it really ran on, read from the logs of the requests that ended. A product's plan is left out: there an agent works
 * in many steps, so its count would not compare.
 */
export interface AgentCompare { agent: TeamAgent; model: string; requests: number; usd: number; retries: number }

/** The model a log entry names ("claude-opus-5-5 via Claude Code 2.1.358, Read"). */
const modelOf = (label: string) => label.split(" via ")[0]!;

export function compareAgents(runs: readonly Pick<RunState, "log" | "stage" | "applying" | "product">[]): AgentCompare[] {
  const by = new Map<string, { agent: TeamAgent; model: string; requests: number; cost: number; calls: number }>();
  for (const run of runs) {
    if (run.product || !isEnded(run as RunState)) continue;
    const seen = new Set<string>();
    for (const e of run.log) {
      if (e.cost === undefined || !e.model || !(TEAM as readonly string[]).includes(e.actor)) continue;
      const agent = e.actor as TeamAgent, model = modelOf(e.model), key = `${agent} ${model}`;
      const row = by.get(key) ?? { agent, model, requests: 0, cost: 0, calls: 0 };
      if (!seen.has(key)) { seen.add(key); row.requests++; }
      row.cost += e.cost;
      row.calls++;
      by.set(key, row);
    }
  }
  return [...by.values()]
    .sort((a, b) => TEAM.indexOf(a.agent) - TEAM.indexOf(b.agent) || b.requests - a.requests || a.model.localeCompare(b.model))
    .map((x) => ({ agent: x.agent, model: x.model, requests: x.requests, usd: Math.round((x.cost / x.requests) * 100) / 100, retries: Math.round(((x.calls - x.requests) / x.requests) * 10) / 10 }));
}
