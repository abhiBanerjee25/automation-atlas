import crypto from 'crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE_NAME = 'atlas_admin_session';
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function computeHmac(secret: string, data: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

export function verifyAdminPassword(input: string): boolean {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret || !input) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyBearerSecret(req: Request, secret: string): boolean {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(authorization.slice('Bearer '.length));
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

/**
 * Creates a session cookie value that embeds the login timestamp,
 * so each login produces a unique token that expires independently.
 * Format: `<timestamp>.<hmac(secret, "ai-atlas-admin-v2:<timestamp>")>`
 */
export function createAdminCookieValue(): string {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) throw new Error('Missing ADMIN_PASSWORD in environment');
  const ts = Date.now().toString();
  const mac = computeHmac(secret, `ai-atlas-admin-v2:${ts}`);
  return `${ts}.${mac}`;
}

function verifyCookieValue(value: string): boolean {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret || !value) return false;

  const dotIdx = value.indexOf('.');
  if (dotIdx === -1) {
    // Legacy static-HMAC cookie: accept during transition period
    const legacy = computeHmac(secret, 'ai-atlas-india-automation-admin-v1');
    const a = Buffer.from(value);
    const b = Buffer.from(legacy);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const ts = value.slice(0, dotIdx);
  const mac = value.slice(dotIdx + 1);

  // Check server-side expiry (independent of browser cookie maxAge)
  const loginTime = parseInt(ts, 10);
  if (isNaN(loginTime) || Date.now() - loginTime > COOKIE_MAX_AGE_SECONDS * 1000) {
    return false;
  }

  const expected = computeHmac(secret, `ai-atlas-admin-v2:${ts}`);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const actual = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!actual) return false;
  return verifyCookieValue(actual);
}
