'use client';

import { useEffect, useState } from 'react';
import { ensurePostHogInitialized, posthog } from '@/lib/posthog';

export const LEVEL7_EXPERIMENT_SLUG =
  process.env.NEXT_PUBLIC_LEVEL7_SLUG?.trim() ||
  'integrate-whatsapp-instagram-facebook-unified-crm';
export const LEVEL7_FLAG_KEY = 'answer-layout-test';

type Variant = 'control' | 'test';

function resolveOverrideVariant(): Variant | null {
  if (typeof window === 'undefined') return null;
  const param = new URLSearchParams(window.location.search).get('variant');
  if (param === 'test' || param === 'b') return 'test';
  if (param === 'control' || param === 'a') return 'control';
  return null;
}

/**
 * Presentation-only A/B wrapper for the Level 7 experiment.
 * Keeps identical expert-approved text and HTML for crawlers and visitors,
 * reordering only visual layout via CSS flex order.
 */
export default function AnswerExperimentLayout({
  slug,
  diagram,
  body,
}: {
  slug: string;
  diagram: React.ReactNode;
  body: React.ReactNode;
}) {
  const isTargetPage = slug === LEVEL7_EXPERIMENT_SLUG;
  const [variant, setVariant] = useState<Variant | null>(null);

  useEffect(() => {
    if (!isTargetPage) return;

    const override = resolveOverrideVariant();
    if (override) {
      setVariant(override);
      return;
    }

    if (!ensurePostHogInitialized()) {
      setVariant('control');
      return;
    }

    const applyFlag = () => {
      const flagValue = posthog.getFeatureFlag(LEVEL7_FLAG_KEY);
      setVariant(flagValue === 'test' ? 'test' : 'control');
    };

    const unsubscribe = posthog.onFeatureFlags(applyFlag);
    // Evaluate immediately if flags are already cached in memory/storage.
    if (posthog.getFeatureFlag(LEVEL7_FLAG_KEY) !== undefined) {
      applyFlag();
    }

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [isTargetPage]);

  useEffect(() => {
    if (!isTargetPage || variant === null || !ensurePostHogInitialized()) return;

    let firedScroll75 = false;
    let firedEngagedRead = false;
    let reachedHalf = false;
    let elapsed15s = false;

    const checkEngaged = () => {
      if (!firedEngagedRead && reachedHalf && elapsed15s) {
        firedEngagedRead = true;
        posthog.capture('answer_engaged_read', { slug, variant });
      }
    };

    const onScroll = () => {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - window.innerHeight;
      const ratio = scrollable > 0 ? window.scrollY / scrollable : 1;

      if (ratio >= 0.5) {
        reachedHalf = true;
        checkEngaged();
      }
      if (!firedScroll75 && ratio >= 0.75) {
        firedScroll75 = true;
        posthog.capture('answer_scroll_75', { slug, variant });
      }
    };

    const timer = window.setTimeout(() => {
      elapsed15s = true;
      checkEngaged();
    }, 15_000);

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [isTargetPage, slug, variant]);

  const showBodyFirst = isTargetPage && variant === 'test';

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ order: showBodyFirst ? 2 : 1 }}>{diagram}</div>
      <div style={{ order: showBodyFirst ? 1 : 2 }}>{body}</div>
    </div>
  );
}
