import { NextResponse } from "next/server";
import { demoUser } from "@/lib/users";
import { createSession, SESSION_COOKIE, cookieOptions } from "@/lib/session";

export async function POST() {
  const user = demoUser();
  const res = NextResponse.json({ ok: true, name: user.name });
  res.cookies.set(SESSION_COOKIE, await createSession(user), cookieOptions);
  return res;
}
