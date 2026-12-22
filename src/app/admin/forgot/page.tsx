import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "./form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPage() {
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-extrabold">Reset your password</h1>
      <ForgotForm />
      <p className="mt-6 text-center"><Link href="/admin/login">Back to sign in</Link></p>
    </main>
  );
}
