import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, inputClass, OwnerOnly, PageTitle, smallButton, formatWhen } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { inviteStaff, updateStaff } from "./actions";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const owner = await requireOwnerPage();
  if (!owner) return <OwnerOnly />;
  const admin = supabaseAdmin();
  const [{ data: profiles }, { data: users }] = await Promise.all([
    admin.from("profiles").select("id, full_name, role, is_active, created_at").order("created_at"),
    admin.auth.admin.listUsers({ perPage: 200 }),
  ]);
  const byId = new Map((users?.users ?? []).map((u) => [u.id, u]));
  return (
    <div className="space-y-4">
      <PageTitle>Staff</PageTitle>
      <p className="text-muted">Owner: everything. Staff: orders, confirmations, dispatch and stock counts — no prices, fees or settings.</p>
      <ul className="space-y-3">
        {(profiles ?? []).map((p) => {
          const user = byId.get(p.id);
          const pending = user && !user.last_sign_in_at;
          const twoFactor = (user?.factors ?? []).some((f) => f.status === "verified");
          return (
            <li key={p.id}>
              <Card>
                <p className="font-bold">{p.full_name || user?.email}{p.id === owner.userId ? " (you)" : ""}</p>
                <p className="text-sm text-muted">
                  {user?.email} · {p.is_active ? (pending ? "Invite not accepted yet" : `Last sign-in ${formatWhen(user?.last_sign_in_at)}`) : "Deactivated"} · Two-factor {twoFactor ? "on" : "off"}
                </p>
                <ActionForm action={updateStaff} submitLabel="Save" submitClassName={smallButton} className="mt-3 grid gap-3 sm:grid-cols-[1fr_10rem_10rem_auto] sm:items-end"
                  confirm={p.id === owner.userId ? "Change your own account?" : undefined}>
                  <input type="hidden" name="user_id" value={p.id} />
                  <Field scope={p.id} label="Name" name="full_name" defaultValue={p.full_name} />
                  <label className="font-semibold">Role
                    <select name="role" defaultValue={p.role} className={inputClass}><option value="staff">Staff</option><option value="owner">Owner</option></select>
                  </label>
                  <label className="font-semibold">Access
                    <select name="is_active" defaultValue={String(p.is_active)} className={inputClass}><option value="true">Active</option><option value="false">Deactivated</option></select>
                  </label>
                </ActionForm>
              </Card>
            </li>
          );
        })}
      </ul>
      <Card title="Invite someone">
        <ActionForm action={inviteStaff} submitLabel="Send invite" confirm="Send an admin invitation to this email?">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Email" name="email" type="email" required />
            <Field label="Name" name="full_name" />
            <label className="font-semibold">Role
              <select name="role" defaultValue="staff" className={inputClass}><option value="staff">Staff</option><option value="owner">Owner</option></select>
            </label>
          </div>
          <p className="text-sm text-muted">They get an email link to set a password. Owners must also set up two-factor at first sign-in.</p>
        </ActionForm>
      </Card>
    </div>
  );
}
