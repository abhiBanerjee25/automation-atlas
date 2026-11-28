import { NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  createAdminCookieValue,
  verifyAdminPassword,
} from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const { password } = (await req.json()) as { password?: string };
    if (!verifyAdminPassword(password ?? '')) {
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
    }

    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_COOKIE_NAME, createAdminCookieValue(), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}