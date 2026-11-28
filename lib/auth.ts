import crypto from 'crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE_NAME = 'atlas_admin_session';

function getExpectedToken(): string | null {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) return null;
  return crypto
    .createHmac('sha256', secret)
    .update('ai-atlas-india-automation-admin-v1')
    .digest('hex');
}

export function verifyAdminPassword(input: string): boolean {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret || !input) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAdminCookieValue(): string {
  const token = getExpectedToken();
  if (!token) throw new Error('Missing ADMIN_PASSWORD in environment');
  return token;
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const expected = getExpectedToken();
  if (!expected) return false;
  const cookieStore = await cookies();
  const actual = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!actual) return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}