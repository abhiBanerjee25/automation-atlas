import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';
import { callGeminiJSON } from '@/lib/gemini';

export const maxDuration = 60;

type RawItem = {
  title: string;
  source: 'hacker_news' | 'stack_exchange';
  source_url: string;
};

async function fetchHackerNews(extraKeywords: string[]): Promise<RawItem[]> {
  const queries = [
    'n8n zapier make cost',
    'small business AI automation agent',
    'whatsapp crm automation',
    ...extraKeywords.slice(0, 2),
  ];

  const responses = await Promise.all(
    queries.map(async (q) => {
      try {
        const res = await fetch(
          `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=8`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (!res.ok) return [];
        const data = (await res.json()) as {
          hits?: Array<{ objectID: string; title?: string }>;
        };
        return (data.hits ?? [])
          .map((hit) => ({
            title: hit.title || '',
            source: 'hacker_news' as const,
            source_url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
          }))
          .filter((item) => item.title.length > 10);
      } catch {
        return [];
      }
    })
  );

  return responses.flat();
}

async function fetchStackExchange(): Promise<RawItem[]> {
  const urls = [
    'https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=votes&tagged=zapier&site=webapps&pagesize=12',
    'https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=votes&intitle=automation&site=webapps&pagesize=12',
  ];

  const responses = await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return [];
        const data = (await res.json()) as {
          items?: Array<{ title: string; link: string }>;
        };
        return (data.items ?? []).map((item) => ({
          title: item.title,
          source: 'stack_exchange' as const,
          source_url: item.link,
        }));
      } catch {
        return [];
      }
    })
  );

  return responses.flat();
}

function sanitizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { focus_topics?: string };
    const extraKeywords = (body.focus_topics ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const [hn, se] = await Promise.all([
      fetchHackerNews(extraKeywords),
      fetchStackExchange(),
    ]);

    const combined = [...hn.slice(0, 20), ...se.slice(0, 20)];
    if (combined.length === 0) {
      return NextResponse.json(
        { error: 'No items returned from Hacker News or Stack Exchange APIs' },
        { status: 502 }
      );
    }

    const prompt = `
You are an editorial analyst for AI Atlas India (Automation section: automation.aiatlasindia.com).
Here are real discussions fetched from two official APIs (Hacker News Algolia + Stack Exchange):
${JSON.stringify(combined, null, 2)}

${extraKeywords.length ? `Additional buyer focus areas from our independent expert: ${extraKeywords.join(', ')}` : ''}

Task:
1. Merge near-duplicate discussions so there is ONE canonical buying question per topic (never create multiple questions for rewordings).
2. Produce 8 concrete buying questions that Indian small-business owners ask before buying AI automation or agent tools (monthly INR cost, n8n vs Zapier vs Make, WhatsApp/Tally/Zoho/Google Sheets integration, self-hosted vs cloud, Indian language support, setup effort). Skip generic "What is AI?" questions.
3. Score each question from 1 to 100 and explain in 1 crisp sentence why it was picked (rationale).
4. Keep source as either "hacker_news" or "stack_exchange" and copy an exact matching source_url from the input above.

Return strict JSON:
{
  "questions": [
    {
      "question_text": "string",
      "normalized_key": "short-kebab-topic-key",
      "source": "hacker_news",
      "source_url": "https://...",
      "score": 92,
      "rationale": "Why Indian SMB buyers ask this before purchasing"
    }
  ]
}`;

    const ranked = await callGeminiJSON<{
      questions: Array<{
        question_text: string;
        normalized_key: string;
        source: string;
        source_url: string;
        score: number;
        rationale: string;
      }>;
    }>(prompt);

    const sourceByUrl = new Map(combined.map((item) => [item.source_url, item.source]));
    const rawRows = (ranked.questions ?? []).flatMap((q) => {
      const source = sourceByUrl.get(q.source_url);
      const score = Number(q.score);
      const normalizedKey = sanitizeKey(q.normalized_key ?? '');
      const questionText = q.question_text?.trim();
      const rationale = q.rationale?.trim();

      if (
        !questionText ||
        !normalizedKey ||
        !source ||
        q.source !== source ||
        !Number.isInteger(score) ||
        score < 1 ||
        score > 100 ||
        !rationale
      ) {
        return [];
      }

      return [{
        question_text: questionText,
        normalized_key: normalizedKey,
        source,
        source_url: q.source_url,
        score,
        rationale,
      }];
    });

    // Prevent Postgres upsert crash if Gemini outputs duplicate normalized_key in one batch
    const rows = Array.from(
      new Map(rawRows.map((r) => [r.normalized_key, r])).values()
    );

    if (rows.length === 0) {
      return NextResponse.json(
        { error: 'Gemini returned 0 valid questions. Try clicking Collect Questions again.' },
        { status: 502 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: draftedRows, error: draftedErr } = await supabase
      .from('questions')
      .select('normalized_key')
      .eq('status', 'drafted')
      .in(
        'normalized_key',
        rows.map((r) => r.normalized_key)
      );
    if (draftedErr) {
      throw new Error(`Supabase error (${draftedErr.code ?? 'unknown'}): ${draftedErr.message}`);
    }

    const draftedKeys = new Set((draftedRows ?? []).map((r) => r.normalized_key));
    const upsertRows = rows.filter((r) => !draftedKeys.has(r.normalized_key));

    let data: unknown[] | null = [];
    if (upsertRows.length > 0) {
      const res = await supabase
        .from('questions')
        .upsert(upsertRows, { onConflict: 'normalized_key' })
        .select();
      if (res.error) {
        throw new Error(`Supabase error (${res.error.code ?? 'unknown'}): ${res.error.message}`);
      }
      data = res.data;
    }

    return NextResponse.json({
      fetched_counts: { hacker_news: hn.length, stack_exchange: se.length },
      saved_count: data?.length ?? 0,
      questions: data ?? [],
    });
  } catch (err) {
    console.error('[collect-questions] Error:', err);
    return NextResponse.json(
      { error: 'Failed to collect and rank questions. Please try again.' },
      { status: 500 }
    );
  }
}