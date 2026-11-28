import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getBlueskyAgent } from '@/lib/bluesky';
import { callGeminiJSON } from '@/lib/gemini';
import { fetchGa4Metrics, fetchSearchConsoleMetrics, getMetricsPeriod } from '@/lib/google-analytics';
import { getSupabaseAdmin } from '@/lib/supabase';

type MetricSource = 'ga4' | 'gsc' | 'crawlers' | 'social';

async function saveSnapshot(
  source: MetricSource,
  periodStart: string,
  periodEnd: string,
  metrics: Record<string, unknown>
) {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from('atlas_metric_snapshots').upsert(
    {
      source,
      period_start: periodStart,
      period_end: periodEnd,
      metrics,
      imported_at: new Date().toISOString(),
    },
    { onConflict: 'source,period_start,period_end' }
  );
  if (error) throw error;
}

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const supabase = getSupabaseAdmin();
    const [metricsResult, recommendationsResult] = await Promise.all([
      supabase
        .from('atlas_metric_snapshots')
        .select('*')
        .order('period_end', { ascending: false })
        .limit(20),
      supabase
        .from('atlas_recommendations')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5),
    ]);
    if (metricsResult.error) throw metricsResult.error;
    if (recommendationsResult.error) throw recommendationsResult.error;
    return NextResponse.json({
      snapshots: metricsResult.data ?? [],
      recommendations: recommendationsResult.data ?? [],
    });
  } catch (error) {
    console.error('[metrics] Load failed:', error);
    return NextResponse.json(
      { error: 'Could not load metrics. Apply the Level 5–6 database migration first.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: 'refresh' | 'import' | 'recommend';
      source?: 'gsc' | 'crawlers';
      period_start?: string;
      period_end?: string;
      metrics?: Record<string, unknown>;
    };
    const supabase = getSupabaseAdmin();

    if (body.action === 'import') {
      if (
        (body.source !== 'gsc' && body.source !== 'crawlers') ||
        !body.period_start ||
        !body.period_end ||
        !body.metrics ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.period_start) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.period_end) ||
        body.period_start > body.period_end
      ) {
        return NextResponse.json(
          { error: 'Provide a valid source, date range and parsed report metrics.' },
          { status: 400 }
        );
      }
      await saveSnapshot(body.source, body.period_start, body.period_end, body.metrics);
      return NextResponse.json({ ok: true, source: body.source });
    }

    if (body.action === 'refresh') {
      const period = getMetricsPeriod();
      const failures: string[] = [];
      const updated: string[] = [];

      const tasks: Array<{
        source: MetricSource;
        run: () => Promise<Record<string, unknown>>;
      }> = [
        { source: 'ga4', run: fetchGa4Metrics },
        {
          source: 'gsc',
          run: async () => {
            const siteUrl = process.env.GSC_SITE_URL;
            if (!siteUrl) throw new Error('Missing GSC_SITE_URL');
            return fetchSearchConsoleMetrics(siteUrl);
          },
        },
        {
          source: 'social',
          run: async () => {
            const [supabaseResult, bluesky] = await Promise.all([
              supabase
                .from('atlas_social_posts')
                .select('id, bluesky_uri')
                .eq('status', 'published')
                .not('bluesky_uri', 'is', null)
                .limit(50),
              getBlueskyAgent(),
            ]);
            if (supabaseResult.error) throw supabaseResult.error;
            const uris = (supabaseResult.data ?? [])
              .map((post) => post.bluesky_uri)
              .filter((uri): uri is string => typeof uri === 'string');
            const result = uris.length > 0
              ? await bluesky.agent.app.bsky.feed.getPosts({ uris })
              : { data: { posts: [] } };
            const posts = result.data.posts.map((post) => ({
              uri: post.uri,
              likeCount: post.likeCount ?? 0,
              repostCount: post.repostCount ?? 0,
              replyCount: post.replyCount ?? 0,
              quoteCount: post.quoteCount ?? 0,
            }));
            return {
              posts,
              totals: posts.reduce(
                (totals, post) => ({
                  likes: totals.likes + post.likeCount,
                  reposts: totals.reposts + post.repostCount,
                  replies: totals.replies + post.replyCount,
                  quotes: totals.quotes + post.quoteCount,
                }),
                { likes: 0, reposts: 0, replies: 0, quotes: 0 }
              ),
            };
          },
        },
      ];

      await Promise.all(
        tasks.map(async ({ source, run }) => {
          try {
            const metrics = await run();
            await saveSnapshot(source, period.start, period.end, metrics);
            updated.push(source);
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Unknown error';
            failures.push(`${source}: ${message}`);
          }
        })
      );

      return NextResponse.json(
        { updated, failures, period },
        { status: failures.length > 0 ? 207 : 200 }
      );
    }

    if (body.action === 'recommend') {
      const { data: snapshots, error } = await supabase
        .from('atlas_metric_snapshots')
        .select('source, period_start, period_end, metrics')
        .order('period_end', { ascending: false })
        .limit(12);
      if (error) throw error;
      if (!snapshots?.length) {
        return NextResponse.json(
          { error: 'Import or refresh at least one metrics report before generating recommendations.' },
          { status: 400 }
        );
      }

      const suggestions = await callGeminiJSON<{
        recommendations?: Array<{
          audience_signal: string;
          next_post: string;
          rationale: string;
        }>;
      }>(`
You are an analytics assistant for an AI-provider guide for Indian small businesses.
Use only the supplied measured metrics. Do not invent causes, claim statistical significance, or present correlation as causation. If data is sparse, state that clearly. Recommend only editorial topics; a person decides what gets written and published.
Metrics:
${JSON.stringify(snapshots, null, 2)}
Return JSON only with up to 3 recommendations:
{"recommendations":[{"audience_signal":"What the supplied numbers show","next_post":"A specific topic to consider","rationale":"Why this follows from the data and what uncertainty remains"}]}
`);

      const recommendations = (suggestions.recommendations ?? [])
        .filter(
          (item) =>
            item &&
            typeof item.audience_signal === 'string' &&
            typeof item.next_post === 'string' &&
            typeof item.rationale === 'string'
        )
        .slice(0, 3);
      if (recommendations.length === 0) {
        return NextResponse.json(
          { error: 'AI did not return valid recommendations. Please retry.' },
          { status: 502 }
        );
      }

      const period = getMetricsPeriod();
      const { data: saved, error: saveError } = await supabase
        .from('atlas_recommendations')
        .insert({ period_start: period.start, period_end: period.end, body: recommendations })
        .select()
        .single();
      if (saveError) throw saveError;
      return NextResponse.json({ recommendation: saved });
    }

    return NextResponse.json({ error: 'Invalid metrics action.' }, { status: 400 });
  } catch (error) {
    console.error('[metrics] Request failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Metrics request failed.' },
      { status: 500 }
    );
  }
}
