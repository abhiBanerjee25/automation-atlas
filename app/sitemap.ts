import type { MetadataRoute } from 'next';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = '[https://automation.aiatlasindia.com](https://automation.aiatlasindia.com)';
  let answerUrls: MetadataRoute.Sitemap = [];

  try {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from('answers')
      .select('slug, published_at')
      .in('status', ['approved', 'edited']);

    answerUrls = (data ?? []).map((row) => ({
      url: `${base}/answers/${row.slug}`,
      lastModified: row.published_at ?? new Date().toISOString(),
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