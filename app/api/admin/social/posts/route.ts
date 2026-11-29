import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { callGeminiJSON } from '@/lib/gemini';
import { getSupabaseAdmin } from '@/lib/supabase';

type PublishedAnswer = {
  id: string;
  question: string;
  slug: string;
  final_version: { summary?: string; body_markdown?: string } | null;
  ai_draft: { summary?: string; body_markdown?: string };
};

function isValidBlueskyText(text: string): boolean {
  return text.trim().length > 0 && [...text].length <= 280;
}

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('atlas_social_posts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return NextResponse.json({ posts: data ?? [] });
  } catch (error) {
    console.error('[social-posts] Load failed:', error);
    return NextResponse.json({ error: 'Could not load social posts.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: 'draft' | 'schedule';
      answer_id?: string;
      post_id?: string;
      post_text?: string;
      scheduled_at?: string;
    };
    const supabase = getSupabaseAdmin();

    if (body.action === 'draft') {
      if (!body.answer_id) {
        return NextResponse.json({ error: 'Missing answer_id.' }, { status: 400 });
      }

      const { data: answer, error: answerError } = await supabase
        .from('answers')
        .select('id, question, slug, status, ai_draft, final_version')
        .eq('id', body.answer_id)
        .in('status', ['approved', 'edited'])
        .single();
      if (answerError || !answer) {
        return NextResponse.json(
          { error: 'Only expert-approved answers can be shared.' },
          { status: 404 }
        );
      }

      const published = answer as PublishedAnswer;
      const content = published.final_version ?? published.ai_draft;
      const url = `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://automation.aiatlasindia.com').replace(/\/+$/, '')}/answers/${published.slug}`;
      const maxTextBeforeUrl = Math.max(80, 260 - url.length);
      const generated = await callGeminiJSON<{ post_text?: string }>(`
Write one useful, factual Bluesky post announcing this expert-approved AI Atlas India answer.
Use only the supplied summary. Do not invent claims, imply endorsement, or add hashtags.
Total length INCLUDING the full URL MUST be 275 characters or fewer (keep text before the URL under ${maxTextBeforeUrl} characters), include the exact URL below, and state that the answer was reviewed by an expert.
Question: ${published.question}
Summary: ${content.summary ?? ''}
URL: ${url}
Return JSON only: {"post_text":"..."}
`);

      if (
        !generated.post_text ||
        !isValidBlueskyText(generated.post_text) ||
        !generated.post_text.includes(url)
      ) {
        return NextResponse.json(
          { error: 'Generated post was empty, exceeded 280 characters, or omitted the exact answer URL. Please retry.' },
          { status: 502 }
        );
      }

      const { data: saved, error: saveError } = await supabase
        .from('atlas_social_posts')
        .insert({ answer_id: published.id, body: generated.post_text.trim(), status: 'draft' })
        .select()
        .single();
      if (saveError) {
        if (saveError.code === '23505') {
          return NextResponse.json(
            { error: 'A social post already exists for this answer.' },
            { status: 409 }
          );
        }
        throw saveError;
      }
      return NextResponse.json({ post: saved });
    }

    if (body.action === 'schedule') {
      if (!body.post_id || !body.scheduled_at || !body.post_text) {
        return NextResponse.json(
          { error: 'Provide post_id, post_text and scheduled_at.' },
          { status: 400 }
        );
      }
      if (!isValidBlueskyText(body.post_text)) {
        return NextResponse.json(
          { error: 'Post text must be between 1 and 280 characters.' },
          { status: 400 }
        );
      }

      const scheduledAt = new Date(body.scheduled_at);
      if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        return NextResponse.json({ error: 'Choose a future schedule time.' }, { status: 400 });
      }

      const { data: updated, error: updateError } = await supabase
        .from('atlas_social_posts')
        .update({
          body: body.post_text.trim(),
          scheduled_at: scheduledAt.toISOString(),
          status: 'scheduled',
          error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', body.post_id)
        .in('status', ['draft', 'scheduled', 'failed'])
        .select()
        .maybeSingle();
      if (updateError) throw updateError;
      if (!updated) {
        return NextResponse.json(
          { error: 'Post is no longer editable or was scheduled already.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ post: updated });
    }

    return NextResponse.json({ error: 'Invalid social post action.' }, { status: 400 });
  } catch (error) {
    console.error('[social-posts] Request failed:', error);
    return NextResponse.json({ error: 'Could not process social post.' }, { status: 500 });
  }
}
