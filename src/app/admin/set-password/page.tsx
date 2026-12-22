import type { Metadata } from "next";
import { SetPasswordForm } from "./form";

export const metadata: Metadata = { title: "Set your password" };

export default function SetPasswordPage() {
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-extrabold">Set your password</h1>
      <SetPasswordForm />
    </main>
  );
}
