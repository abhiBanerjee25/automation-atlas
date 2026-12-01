'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { ensurePostHogInitialized, posthog } from '@/lib/posthog';

function isPrivateRoute(pathname: string | null): boolean {
  return Boolean(pathname?.startsWith('/admin') || pathname?.startsWith('/review'));
}

/**
 * Tracks public pageviews in PostHog while skipping admin and expert-review
 * routes so private workflow tokens and emails never leave the site.
 */
export default function PostHogClient() {
  const pathname = usePathname();
  const lastTrackedPath = useRef<string | null>(null);

  useEffect(() => {
    if (isPrivateRoute(pathname) || !ensurePostHogInitialized()) return;

    if (pathname && lastTrackedPath.current !== pathname) {
      lastTrackedPath.current = pathname;
      posthog.capture('$pageview');
    }
  }, [pathname]);

  return null;
}
