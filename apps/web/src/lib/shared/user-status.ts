import type { StatusTone } from "@starterkit/ui/lib/status";
import type { UserDto } from "@starterkit/shared/contracts/users";
import { statusTone } from "./categories";
import { ENGLISH, type Say } from "./screen-words";

/** How a user signs in, as the form, the users list and the detail page name it (`say`: the page's language). */
export const signInMethod = (say: Say = ENGLISH) => say("user.signInMethod");
export const signInText = (isLdap: boolean, say: Say = ENGLISH) => say(isLdap ? "user.methodDirectory" : "user.methodPassword");

/** One mapping for the status chip on every user screen: inactive = turned off on purpose (stopped). */
export function userStatus(u: UserDto): { health: StatusTone; label: "Active" | "Inactive" } {
  return u.isActive ? { health: statusTone("active"), label: "Active" } : { health: statusTone("inactive"), label: "Inactive" };
}
