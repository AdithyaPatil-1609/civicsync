import { NextResponse } from "next/server";
import { authenticate } from "@/lib/users";
import { createSession, SESSION_COOKIE, cookieOptions } from "@/lib/session";

export async function POST(req) {
  const { email, password } = await req.json().catch(() => ({}));
  const user = email && password ? authenticate(email, password) : null;
  if (!user) return NextResponse.json({ error: "That email and password don't match." }, { status: 401 });
  const res = NextResponse.json({ ok: true, name: user.name });
  res.cookies.set(SESSION_COOKIE, await createSession(user), cookieOptions);
  return res;
}
