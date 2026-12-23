import { actionLabel, EVENT_LABEL, METHOD_LABEL } from "@starterkit/shared/audit";
import type { AuthLogDto } from "@starterkit/shared/contracts/audit";
import type { WordOf } from "./words/fill";

/** An activity action's name in the page's language; one this build doesn't know keeps its English label, else the action as recorded. */
export const actionText = (t: WordOf, action: string) => t.word(`action.${action}`) ?? actionLabel(action);
export const eventText = (t: WordOf, event: AuthLogDto["event"]) => t.word(`event.${event}`) ?? EVENT_LABEL[event];
export const methodText = (t: WordOf, method: AuthLogDto["method"]) => t.word(`method.${method}`) ?? METHOD_LABEL[method];
