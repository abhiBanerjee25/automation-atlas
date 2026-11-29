import crypto from 'crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE_NAME = 'atlas_admin_session';
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function computeHmac(secret: string, data: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

function getSessionSecret(): string | undefined {
  return process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD;
}

export function verifyAdminPassword(input: string): boolean {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret || !input) return false;
  return crypto.timingSafeEqual(sha256Digest(input), sha256Digest(secret));
}

export function verifyBearerSecret(req: Request, secret: string): boolean {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return false;
  const supplied = authorization.slice('Bearer '.length);
  if (!supplied || !secret) return false;
  return crypto.timingSafeEqual(sha256Digest(supplied), sha256Digest(secret));
}

/**
 * Creates a session cookie value that embeds the login timestamp,
 * so each login produces a unique token that expires independently.
 * Format: `<timestamp>.<hmac(secret, "ai-atlas-admin-v2:<timestamp>")>`
 */
export function createAdminCookieValue(): string {
  const secret = getSessionSecret();
  if (!secret) throw new Error('Missing ADMIN_PASSWORD in environment');
  const ts = Date.now().toString();
  const mac = computeHmac(secret, `ai-atlas-admin-v2:${ts}`);
  return `${ts}.${mac}`;
}

function verifyCookieValue(value: string): boolean {
  const secret = getSessionSecret();
  if (!secret || !value) return false;

  const dotIdx = value.indexOf('.');
  if (dotIdx <= 0) {
    return false;
  }

  const ts = value.slice(0, dotIdx);
  const mac = value.slice(dotIdx + 1);
  if (!/^\d+$/.test(ts) || !mac) {
    return false;
  }

  // Check server-side expiry (independent of browser cookie maxAge)
  const loginTime = Number(ts);
  const ageMs = Date.now() - loginTime;
  if (!Number.isFinite(loginTime) || ageMs < 0 || ageMs > COOKIE_MAX_AGE_SECONDS * 1000) {
    return false;
  }

  const expected = computeHmac(secret, `ai-atlas-admin-v2:${ts}`);
  return crypto.timingSafeEqual(sha256Digest(mac), sha256Digest(expected));
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const actual = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!actual) return false;
  return verifyCookieValue(actual);
}
