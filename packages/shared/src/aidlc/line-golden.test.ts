import { describe, expect, it } from "vitest";
import { lineCases } from "./line-fixtures.test-util";
import { statusLine } from "./status";
import { failureCard, POLICY, type FailureCard } from "./run";

/**
 * The English L1 line and failure card, byte for byte, captured from the code before they became codes (design ruling
 * on W1): the API, the engine and the event log keep exactly these sentences.
 */
const T = 1_800_000_000_000;
const GOLDEN: Record<string, { line: string; card: FailureCard | null }> = {
  "intake": {
    "line": "The Orchestrator is reading the request. Last event 3 h ago.",
    "card": null
  },
  "triage": {
    "line": "The Orchestrator is deciding if this is a small change, by written rules. Last event 3 h ago.",
    "card": null
  },
  "planning": {
    "line": "The System Analyst is writing the plan and the acceptance tests. Last event 3 h ago.",
    "card": null
  },
  "g1": {
    "line": "Waiting on the requester, a Product Owner or an Admin to approve the plan. Last event 3 h ago.",
    "card": null
  },
  "needsInput": {
    "line": "Waiting on the requester, a Product Owner or an Admin to answer the question. Last event 3 h ago.",
    "card": null
  },
  "building": {
    "line": "The Software Engineer is writing the code. Last event 3 h ago.",
    "card": null
  },
  "ci": {
    "line": "The automatic checks are running: the project's checks and tests. Last event 3 h ago.",
    "card": null
  },
  "qa": {
    "line": "The QA Engineer is checking the change against the acceptance tests. Last event 3 h ago.",
    "card": null
  },
  "verified": {
    "line": "Waiting for the final approval: whether the work goes into the app. Last event 3 h ago.",
    "card": null
  },
  "merged": {
    "line": "Added to the app after final approval. Last event 3 h ago.",
    "card": null
  },
  "parked": {
    "line": "Paused: a limit or condition stopped the run. Waiting on an Admin. Last event 3 h ago.",
    "card": null
  },
  "rejected": {
    "line": "Rejected at a gate. Last event 3 h ago.",
    "card": null
  },
  "killed": {
    "line": "Stopped by the kill switch. Last event 3 h ago.",
    "card": null
  },
  "planning replanning": {
    "line": "The System Analyst is rewriting the plan. Last event 3 h ago.",
    "card": null
  },
  "g1 escalated": {
    "line": "Waiting on the requester, a Product Owner or an Admin to approve the plan. Last event 3 h ago.",
    "card": null
  },
  "needsInput escalated": {
    "line": "Waiting on the requester, a Product Owner or an Admin to answer the question. Last event 3 h ago.",
    "card": null
  },
  "building rework": {
    "line": "The Software Engineer is reworking the code (rework 2). Last event 3 h ago.",
    "card": null
  },
  "verified escalated": {
    "line": "Waiting for the final approval: whether the work goes into the app. Last event 3 h ago.",
    "card": null
  },
  "rejected closed": {
    "line": "Closed without adding anything to the app. Last event 3 h ago.",
    "card": null
  },
  "parked ciLimit": {
    "line": "Paused: The project's tests kept failing in CI. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The project's tests kept failing in CI.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "CI ran 2 of 2 times; none left. 5 CI runs on this run in all.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked ciLimit escalated full": {
    "line": "Paused: The project's tests kept failing in CI. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The project's tests kept failing in CI.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "CI ran 2 of 2 times; none left. 5 CI runs on this run in all.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked ciLimit one left": {
    "line": "Paused: The project's tests kept failing in CI. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The project's tests kept failing in CI.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "CI ran 1 of 2 times; 1 left. 5 CI runs on this run in all.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked qaLimit": {
    "line": "Paused: QA did not pass the change within the limits. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA did not pass the change within the limits.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2, replans 0 of 1; none left.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked qaLimit escalated full": {
    "line": "Paused: QA did not pass the change within the limits. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA did not pass the change within the limits.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2, replans 0 of 1; none left.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked reworkRequestLimit": {
    "line": "Paused: The Approver asked for more reworks than the limit allows. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The Approver asked for more reworks than the limit allows.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2; none left.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked reworkRequestLimit escalated full": {
    "line": "Paused: The Approver asked for more reworks than the limit allows. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The Approver asked for more reworks than the limit allows.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2; none left.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked inconclusive": {
    "line": "Paused: QA could not be confirmed: not enough evidence to decide. A person decides. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA could not be confirmed: not enough evidence to decide. A person decides.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2 (1 left); CI 2 of 2.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked inconclusive escalated full": {
    "line": "Paused: QA could not be confirmed: not enough evidence to decide. A person decides. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA could not be confirmed: not enough evidence to decide. A person decides.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2 (1 left); CI 2 of 2.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked blocked": {
    "line": "Paused: QA cannot go on without a person. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA cannot go on without a person.",
      "cause": "The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2 (1 left); CI 2 of 2.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked blocked escalated full": {
    "line": "Paused: QA cannot go on without a person. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA cannot go on without a person.",
      "cause": "The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2 (1 left); CI 2 of 2.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked blocked by spec": {
    "line": "Paused: QA cannot go on without a person. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "QA cannot go on without a person.",
      "cause": "The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2 (1 left); CI 2 of 2.",
      "next": "An Owner decides: resume with the limits reset, or close the run."
    }
  },
  "parked blocked by access": {
    "line": "Paused: QA cannot go on without a person. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA cannot go on without a person.",
      "cause": "The reason the engine gave.",
      "causedBy": "external",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2 (1 left); CI 2 of 2.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked blocked by technical": {
    "line": "Paused: QA cannot go on without a person. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "QA cannot go on without a person.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Reworks 1 of 2 (1 left); CI 2 of 2.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked g1Timeout": {
    "line": "Paused: Nobody approved the plan in time. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "Nobody approved the plan in time.",
      "cause": "Decision not made in time. The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Escalated to the project Admin after one SLA, parked after the second.",
      "next": "An Owner decides: resume with the limits reset, or close the run."
    }
  },
  "parked g1Timeout escalated full": {
    "line": "Paused: Nobody approved the plan in time. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "Nobody approved the plan in time.",
      "cause": "Decision not made in time. The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Escalated to the project Admin after one SLA, parked after the second.",
      "next": "An Owner decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked gate": {
    "line": "Paused: The gate refused an agent's change. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The gate refused an agent's change.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A gate refusal stops the run at once; there is no automatic retry.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked gate escalated full": {
    "line": "Paused: The gate refused an agent's change. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The gate refused an agent's change.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A gate refusal stops the run at once; there is no automatic retry.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked stepCostLimit": {
    "line": "Paused: This step reached its cost limit. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "This step reached its cost limit.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A step that reaches its cost limit stops at once; there is no automatic retry.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked stepCostLimit escalated full": {
    "line": "Paused: This step reached its cost limit. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "This step reached its cost limit.",
      "cause": "The reason the engine gave.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A step that reaches its cost limit stops at once; there is no automatic retry.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked stopped": {
    "line": "Paused: A person stopped this request. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "A person stopped this request.",
      "cause": "The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Nothing failed, so no limit was used: the run goes on where it stopped.",
      "next": "An Owner decides: let it go on where it stopped, or close the run."
    }
  },
  "parked stopped escalated full": {
    "line": "Paused: A person stopped this request. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "A person stopped this request.",
      "cause": "The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Nothing failed, so no limit was used: the run goes on where it stopped.",
      "next": "An Owner decides (or, once escalated, the project Admin): let it go on where it stopped, replan, or close the run."
    }
  },
  "parked gate with gate text": {
    "line": "Paused: The gate refused an agent's change. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "The gate refused an agent's change.",
      "cause": "The reason the engine gave. A file outside the plan changed.",
      "causedBy": "agent",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A gate refusal stops the run at once; there is no automatic retry.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked questionTimeout": {
    "line": "Paused: Nobody answered the Software Engineer's question in time. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "Nobody answered the Software Engineer's question in time.",
      "cause": "Decision not made in time. The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Escalated to the project Admin after one SLA, parked after the second.",
      "next": "An Owner decides: resume with the limits reset, or close the run."
    }
  },
  "parked questionTimeout escalated full": {
    "line": "Paused: Nobody answered the Software Engineer's question in time. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "Nobody answered the Software Engineer's question in time.",
      "cause": "Decision not made in time. The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Escalated to the project Admin after one SLA, parked after the second.",
      "next": "An Owner decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked g2Timeout": {
    "line": "Paused: Nobody gave the final approval in time. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "Nobody gave the final approval in time.",
      "cause": "Decision not made in time. The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Escalated to the project Admin after one SLA, parked after the second.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked g2Timeout escalated full": {
    "line": "Paused: Nobody gave the final approval in time. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "Nobody gave the final approval in time.",
      "cause": "Decision not made in time. The reason the engine gave.",
      "causedBy": "person",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "Escalated to the project Admin after one SLA, parked after the second.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked budget": {
    "line": "Paused: Budget limit reached. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "Budget limit reached.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A budget stop ends the step before the agent is called; nothing is retried until the budget allows it.",
      "next": "The project Admin decides: resume with the limits reset, or close the run."
    }
  },
  "parked budget escalated full": {
    "line": "Paused: Budget limit reached. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "Budget limit reached.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A budget stop ends the step before the agent is called; nothing is retried until the budget allows it.",
      "next": "The project Admin decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked changed": {
    "line": "Paused: Changed after the decision. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "Changed after the decision.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A decision that no longer matches git is never applied on its own; a person decides again.",
      "next": "An Owner decides: resume with the limits reset, or close the run."
    }
  },
  "parked changed escalated full": {
    "line": "Paused: Changed after the decision. Waiting on a Product Owner. Last event 3 h ago.",
    "card": {
      "what": "Changed after the decision.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A decision that no longer matches git is never applied on its own; a person decides again.",
      "next": "An Owner decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked changed from verified": {
    "line": "Paused: Changed after the decision. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "Changed after the decision.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A decision that no longer matches git is never applied on its own; a person decides again.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked repoMissing": {
    "line": "Paused: Repository not found. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "Repository not found.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides: resume with the limits reset, or close the run."
    }
  },
  "parked repoMissing escalated full": {
    "line": "Paused: Repository not found. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "Repository not found.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked liveOff": {
    "line": "Paused: Live mode is not available on this server. An Admin can turn on live mode. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "Live mode is not available on this server. An Admin can turn on live mode.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides: resume with the limits reset, or close the run."
    }
  },
  "parked liveOff escalated full": {
    "line": "Paused: Live mode is not available on this server. An Admin can turn on live mode. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "Live mode is not available on this server. An Admin can turn on live mode.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked stepFailed": {
    "line": "Paused: The system could not finish this step. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The system could not finish this step.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides: resume with the limits reset, or close the run."
    }
  },
  "parked stepFailed escalated full": {
    "line": "Paused: The system could not finish this step. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The system could not finish this step.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked projectNotLive": {
    "line": "Paused: This project is not live, so no agent works on it. Send the request again in a live project. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "This project is not live, so no agent works on it. Send the request again in a live project.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run. It can only be closed.",
      "next": "The project Admin decides: close the run."
    }
  },
  "parked projectNotLive escalated full": {
    "line": "Paused: This project is not live, so no agent works on it. Send the request again in a live project. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "This project is not live, so no agent works on it. Send the request again in a live project.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run. It can only be closed.",
      "next": "The project Admin decides (or, once escalated, the project Admin): close the run."
    }
  },
  "parked killSwitch": {
    "line": "Paused: The project's kill switch is on. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The project's kill switch is on.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides: resume with the limits reset, or close the run."
    }
  },
  "parked killSwitch escalated full": {
    "line": "Paused: The project's kill switch is on. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The project's kill switch is on.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "No agent works on this run until the project Admin resumes it.",
      "next": "The project Admin decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "parked mergeConflict": {
    "line": "Paused: This change clashes with another run that is already in the app. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "This change clashes with another run that is already in the app.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A clash is never resolved on its own; main stays as it was until a person decides.",
      "next": "An Approver decides: resume with the limits reset, or close the run."
    }
  },
  "parked mergeConflict escalated full": {
    "line": "Paused: This change clashes with another run that is already in the app. Waiting on an Admin. Last event 3 h ago.",
    "card": {
      "what": "This change clashes with another run that is already in the app.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Nothing was added to the app. The run branch keeps the work so far, and no agent works until a person decides.",
      "attempts": "A clash is never resolved on its own; main stays as it was until a person decides.",
      "next": "An Approver decides (or, once escalated, the project Admin): resume with the limits reset, replan, or close the run."
    }
  },
  "staging": {
    "line": "The Orchestrator is checking the deploy settings and keys before the test server starts. Last event 3 h ago.",
    "card": null
  },
  "g3": {
    "line": "Waiting on the requester, a Product Owner or an Admin for release approval: release, hold or cancel. Last event 3 h ago.",
    "card": null
  },
  "releasing": {
    "line": "The Orchestrator is releasing to production and checking its health. Last event 3 h ago.",
    "card": null
  },
  "live": {
    "line": "Live in production. Last event 3 h ago.",
    "card": null
  },
  "rolledBack": {
    "line": "Rolled back: this release was taken out of production. Last event 3 h ago.",
    "card": null
  },
  "parked deployNotReady": {
    "line": "Paused: The deploy is not ready: a deploy setting or a deploy key is missing. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The deploy is not ready: a deploy setting or a deploy key is missing.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "The change is in main. Production is not touched, and nothing is released until a person decides.",
      "attempts": "A deploy step is never retried on its own; the project Admin runs it again once the cause is fixed.",
      "next": "The project Admin decides: run the deploy step again, or close the run."
    }
  },
  "parked deployNotReady escalated full": {
    "line": "Paused: The deploy is not ready: a deploy setting or a deploy key is missing. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The deploy is not ready: a deploy setting or a deploy key is missing.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "The change is in main. Production is not touched, and nothing is released until a person decides.",
      "attempts": "A deploy step is never retried on its own; the project Admin runs it again once the cause is fixed.",
      "next": "The project Admin decides (or, once escalated, the project Admin): run the deploy step again, or close the run."
    }
  },
  "parked stagingUnhealthy": {
    "line": "Paused: The test server did not pass its health check. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The test server did not pass its health check.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "The change is in main. Production is not touched, and nothing is released until a person decides.",
      "attempts": "A deploy step is never retried on its own; the project Admin runs it again once the cause is fixed.",
      "next": "The project Admin decides: run the deploy step again, or close the run."
    }
  },
  "parked stagingUnhealthy escalated full": {
    "line": "Paused: The test server did not pass its health check. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The test server did not pass its health check.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "The change is in main. Production is not touched, and nothing is released until a person decides.",
      "attempts": "A deploy step is never retried on its own; the project Admin runs it again once the cause is fixed.",
      "next": "The project Admin decides (or, once escalated, the project Admin): run the deploy step again, or close the run."
    }
  },
  "parked rollbackFailed": {
    "line": "Paused: The rollback did not finish. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The rollback did not finish.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Production may still run the new version. Check it now; nothing else happens until a person decides.",
      "attempts": "A deploy step is never retried on its own; the project Admin runs it again once the cause is fixed.",
      "next": "The project Admin decides: run the deploy step again, or close the run."
    }
  },
  "parked rollbackFailed escalated full": {
    "line": "Paused: The rollback did not finish. Waiting on the Admin. Last event 3 h ago.",
    "card": {
      "what": "The rollback did not finish.",
      "cause": "The reason the engine gave.",
      "causedBy": "system",
      "impact": "Production may still run the new version. Check it now; nothing else happens until a person decides.",
      "attempts": "A deploy step is never retried on its own; the project Admin runs it again once the cause is fixed.",
      "next": "The project Admin decides (or, once escalated, the project Admin): run the deploy step again, or close the run."
    }
  }
};

describe("L1 line and failure card sentences, byte for byte", () => {
  const cases = lineCases();
  it("covers every case once", () => expect(cases.map(([n]) => n).sort()).toEqual(Object.keys(GOLDEN).sort()));
  it.each(cases)("%s", (name, r) => {
    expect(statusLine(r, T + 3 * 3_600_000)).toBe(GOLDEN[name]!.line);
    expect(r.stage === "parked" ? failureCard(r, "The reason the engine gave.", POLICY) : null).toEqual(GOLDEN[name]!.card);
  });
});
