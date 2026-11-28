import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const ADMIN_COOKIE = 'atlas_admin_session';

/**
 * Next.js Edge Middleware:
 * 1. Rejects unauthenticated requests to admin-only routes before invoking
 *    route handlers (saves serverless cold-start cost).
 * 2. Enforces same-origin Origin header checks on state-changing requests
 *    to defend against CSRF alongside SameSite=Lax cookies.
 */
export function proxy(req: NextRequest) {
  const cookie = req.cookies.get(ADMIN_COOKIE)?.value;
  if (!cookie) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.get('origin');
    const host = req.headers.get('host');
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
        }
      } catch {
        return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/api/admin/data',
    '/api/admin/logout',
    '/api/collect-questions',
    '/api/generate-draft',
    '/api/send-review',
    '/api/admin/social/posts',
    '/api/admin/social/replies',
    '/api/admin/metrics',
  ],
};
