import posthog from 'posthog-js';

let initialized = false;

/**
 * Ensures the PostHog browser client is initialized at most once using the
 * public project key configured for the US Cloud region.
 */
export function ensurePostHogInitialized(): boolean {
  if (typeof window === 'undefined') return false;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!key) return false;

  if (!initialized) {
    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
      person_profiles: 'identified_only',
      capture_pageview: false,
      capture_pageleave: true,
      disable_session_recording: true,
    });
    initialized = true;
  }

  return true;
}

export { posthog };
