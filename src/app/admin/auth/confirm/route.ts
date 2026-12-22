import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Invite and password-reset links land here. The token is verified on the
// server, which signs the person in, then they choose a password.
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type") as EmailOtpType | null;
  const target = new URL("/admin/set-password", request.url);
  if (tokenHash && (type === "invite" || type === "recovery")) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(target);
  }
  return NextResponse.redirect(new URL("/admin/login?error=link", request.url));
}
