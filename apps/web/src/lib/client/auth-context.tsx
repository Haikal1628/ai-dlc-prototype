"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo } from "react";
import { setCsrf } from "@/lib/client/api";
import type { UserDto } from "@starterkit/shared/contracts/users";
import type { PermissionName } from "@starterkit/shared/permissions";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { APP_ADMIN_PAGE, type NavPerm } from "@/lib/shared/nav";

type Auth = {
  user: UserDto;
  /** The permissions, and `appAdmin` for the app's Admins (`isAppAdmin`: Admin or Superadmin), which opens the AI-DLC admin pages. */
  perms: ReadonlySet<NavPerm>;
  grantablePermissions: ReadonlySet<string>;
  can: (p: PermissionName) => boolean;
  showcase: boolean;
  starter: boolean;
};
const Ctx = createContext<Auth | null>(null);

/**
 * Signed-in viewer for the (main) layout: the user, their permissions (for UI hints only; the server enforces), the CSRF
 * token, `showcase`: whether this deployment exposes the design-system catalog (config DESIGN_SYSTEM_PAGES, for navFor),
 * and `starter`: whether it shows the starter kit's modules (config STARTER_MODULES; on when not given).
 */
export function AuthProvider({ user, perms, grantablePermissions, csrf, showcase, starter = true, children }: {
  user: UserDto; perms: readonly PermissionName[]; grantablePermissions: readonly string[]; csrf: string; showcase: boolean; starter?: boolean; children: ReactNode;
}) {
  // During render, not in an effect: children's effects (first queries) run before the provider's. Browser only: the
  // server module is shared by all requests.
  if (typeof window !== "undefined") setCsrf(csrf);
  const admin = isAppAdmin(user.roles);
  const set = useMemo(() => new Set<NavPerm>(admin ? [...perms, APP_ADMIN_PAGE] : perms), [perms, admin]);
  const grantable = useMemo(() => new Set(grantablePermissions), [grantablePermissions]);
  const can = useCallback((p: PermissionName) => set.has(p), [set]);
  const value = useMemo(() => ({ user, perms: set, grantablePermissions: grantable, can, showcase, starter }), [user, set, grantable, can, showcase, starter]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
