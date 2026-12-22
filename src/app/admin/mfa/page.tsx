import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getAdminState } from "@/lib/admin/session";
import { signOut } from "../login/actions";
import { MfaClient } from "./mfa-client";

export const metadata: Metadata = { title: "Two-factor" };

async function Gate() {
  const state = await getAdminState();
  if (state.state === "signed_out" || state.state === "no_access") redirect("/admin/login");
  if (state.state === "ok") redirect("/admin");
  return (
    <>
      <p className="mb-6 mt-1 text-muted">
        {state.enrolled ? "Enter the code from your authenticator app." : "The owner account needs two-factor sign-in. Set it up once; it takes a minute."}
      </p>
      <MfaClient enrolled={state.enrolled} />
    </>
  );
}

export default function MfaPage() {
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="text-2xl font-extrabold">Two-factor sign-in</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Gate />
      </Suspense>
      <form action={signOut} className="mt-8 text-center">
        <button type="submit" className="underline">Sign out</button>
      </form>
    </main>
  );
}
