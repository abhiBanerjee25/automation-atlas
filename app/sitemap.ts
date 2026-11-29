import type { MetadataRoute } from 'next';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://automation.aiatlasindia.com').replace(/\/+$/, '');
  let answerUrls: MetadataRoute.Sitemap = [];

  try {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from('answers')
      .select('slug, published_at')
      .in('status', ['approved', 'edited']);

    answerUrls = (data ?? []).map((row) => ({
      url: `${base}/answers/${row.slug}`,
      ...(row.published_at ? { lastModified: row.published_at } : {}),
    }));
  } catch {
    answerUrls = [];
  }

  return [
    { url: `${base}/` },
    { url: `${base}/about.html` },
    ...answerUrls,
  ];
}