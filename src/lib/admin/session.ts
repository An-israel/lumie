import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

export type AdminRole = "owner" | "staff";
export type AdminSession = {
  userId: string;
  email: string;
  name: string;
  role: AdminRole;
  /** Two-factor verified in this session. */
  aal2: boolean;
};

type SessionState =
  | { state: "signed_out" }
  | { state: "no_access" }
  | { state: "needs_mfa"; session: AdminSession; enrolled: boolean }
  | { state: "ok"; session: AdminSession };

/**
 * Who is signed in to the admin, checked on the server for every page and
 * action (React cache dedupes it within one request). The owner must have
 * verified two-factor in this session; staff must too once they enrol.
 */
export const getAdminState = cache(async (): Promise<SessionState> => {
  const supabase = await supabaseServer();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { state: "signed_out" };

  const { data: profile } = await supabaseAdmin().from("profiles").select("full_name, role, is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return { state: "no_access" };

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const session: AdminSession = {
    userId: user.id,
    email: user.email ?? "",
    name: profile.full_name || user.email || "",
    role: profile.role as AdminRole,
    aal2: aal?.currentLevel === "aal2",
  };
  const enrolled = aal?.nextLevel === "aal2";
  if (!session.aal2 && (session.role === "owner" || enrolled)) return { state: "needs_mfa", session, enrolled };
  return { state: "ok", session };
});

/** For pages: send anyone not allowed to the right place. */
export async function requireStaff(): Promise<AdminSession> {
  const state = await getAdminState();
  if (state.state === "signed_out") redirect("/admin/login");
  if (state.state === "no_access") redirect("/admin/login?error=no_access");
  if (state.state === "needs_mfa") redirect("/admin/mfa");
  return state.session;
}

export async function requireOwnerPage(): Promise<AdminSession | null> {
  const session = await requireStaff();
  return session.role === "owner" ? session : null;
}
