import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { LogoMark } from "@/components/brand/logo";

export const metadata: Metadata = { title: "Sign in" };

async function Notice({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const query = await searchParams;
  const message =
    query.error === "no_access" ? "This account doesn't have admin access. Ask the owner." :
    query.error === "link" ? "That link has expired or was already used. Ask for a new one." : null;
  return message ? <p role="alert" className="mb-4 rounded-lg bg-white p-3 font-semibold">{message}</p> : null;
}

export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <LogoMark className="mb-3 h-12 w-12 text-action" />
      <h1 className="text-2xl font-extrabold">Lumie admin</h1>
      <p className="mb-6 mt-1 text-muted">Staff sign-in. There is no public sign-up.</p>
      <Suspense fallback={null}>
        <Notice searchParams={searchParams} />
      </Suspense>
      <LoginForm />
      <p className="mt-6 text-center"><Link href="/admin/forgot">Forgot your password?</Link></p>
    </main>
  );
}
