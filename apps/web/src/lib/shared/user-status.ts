import type { StatusTone } from "@starterkit/ui/lib/status";
import type { UserDto } from "@starterkit/shared/contracts/users";
import { statusTone } from "./categories";
import { englishOf, type Say } from "./words/fill";
import { USER_WORDS } from "./words/user-words";

type SignIn = Say<"user.signInMethod" | "user.methodDirectory" | "user.methodPassword">;
const ENGLISH: SignIn = englishOf(USER_WORDS);

/** How a user signs in, as the form, the users list and the detail page name it (`say`: the page's language). */
export const signInMethod = (say: SignIn = ENGLISH) => say("user.signInMethod");
export const signInText = (isLdap: boolean, say: SignIn = ENGLISH) => say(isLdap ? "user.methodDirectory" : "user.methodPassword");

/** One mapping for the status chip on every user screen: inactive = turned off on purpose (stopped). */
export function userStatus(u: UserDto): { health: StatusTone; label: "Active" | "Inactive" } {
  return u.isActive ? { health: statusTone("active"), label: "Active" } : { health: statusTone("inactive"), label: "Inactive" };
}
