import { NextResponse } from "next/server";
import { register } from "@/lib/users";
import { createSession, SESSION_COOKIE, cookieOptions } from "@/lib/session";

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  try {
    const user = register(body);
    const res = NextResponse.json({ ok: true, name: user.name });
    res.cookies.set(SESSION_COOKIE, await createSession(user), cookieOptions);
    return res;
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
