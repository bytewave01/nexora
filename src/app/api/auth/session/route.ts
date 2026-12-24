import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getServerSession } from "@/lib/auth/session";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    session,
    supabaseConfigured: isSupabaseServerConfigured(),
  });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
