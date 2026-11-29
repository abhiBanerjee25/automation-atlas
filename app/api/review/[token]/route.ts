import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase';

type SourceItem = {
  label: string;
  url: string;
  checked_date: string;
};

type AnswerContent = {
  slug?: string;
  page_title: string;
  meta_description: string;
  image_alt_text: string;
  diagram_steps?: string[];
  summary: string;
  body_markdown: string;
  sources: SourceItem[];
  json_ld?: Record<string, unknown>;
};

function sanitizeSourceUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`review-submit:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many review requests. Try again in ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const { token } = await context.params;
    const body = (await req.json()) as {
      action?: 'approved' | 'edited' | 'rejected';
      final_version?: AnswerContent;
      expert_notes?: string;
    };

    const action = body.action;
    if (!action || !['approved', 'edited', 'rejected'].includes(action)) {
      return NextResponse.json({ error: 'Invalid review action' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: row, error: fetchErr } = await supabase
      .from('answers')
      .select('*')
      .eq('review_token', token)
      .single();

    if (fetchErr || !row) {
      return NextResponse.json({ error: 'Invalid review token' }, { status: 404 });
    }


    if (row.review_token_used_at) {
      return NextResponse.json(
        { error: 'This single-use review link has already been submitted.' },
        { status: 410 }
      );
    }

    // Only answers currently awaiting expert review can use this token.
    if (row.status !== 'sent_for_review') {
      return NextResponse.json(
        { error: 'This answer is not awaiting review.' },
        { status: 410 }
      );
    }

    // Missing, invalid, or expired expiry dates must not be accepted.
    const expiryTime = row.review_token_expires_at
      ? new Date(row.review_token_expires_at).getTime()
      : NaN;

    if (!Number.isFinite(expiryTime) || expiryTime <= Date.now()) {
      return NextResponse.json(
        { error: 'This review link has expired or is invalid.' },
        { status: 410 }
      );
    }


    if (action === 'rejected') {
      const now = new Date().toISOString();
      const { data: updated, error: rejErr } = await supabase
        .from('answers')
        .update({
          status: 'rejected',
          expert_notes: (body.expert_notes ?? '').trim(),
          reviewed_at: now,
          published_at: null,
          review_token_used_at: now,
        })
        .eq('id', row.id)
        .is('review_token_used_at', null)
        .select('id')
        .maybeSingle();

      if (rejErr) throw rejErr;
      if (!updated) {
        return NextResponse.json(
          { error: 'This single-use review link has already been submitted.' },
          { status: 410 }
        );
      }
      return NextResponse.json({ ok: true, status: 'rejected', slug: row.slug });
    }

    // Enforce hard cap of at most 20 published answers total (excluding current row)
    const { count, error: countErr } = await supabase
      .from('answers')
      .select('*', { count: 'exact', head: true })
      .in('status', ['approved', 'edited'])
      .neq('id', row.id);

    if (countErr) throw countErr;

    if ((count ?? 0) >= 20) {
      return NextResponse.json(
        { error: 'Publishing cap reached: maximum 20 answers allowed in total.' },
        { status: 400 }
      );
    }

    const baseDraft = (row.final_version ?? row.ai_draft ?? {}) as AnswerContent;
    const candidate = (action === 'approved' ? baseDraft : (body.final_version ?? baseDraft)) as AnswerContent;

    const rawSources = Array.isArray(candidate.sources) ? candidate.sources : baseDraft.sources ?? [];
    const safeSources = rawSources
      .map((s) => {
        const safeUrl = sanitizeSourceUrl(s?.url);
        if (!safeUrl) return null;
        return {
          label: String(s.label || safeUrl).trim(),
          url: safeUrl,
          checked_date: String(s.checked_date || '').trim(),
        };
      })
      .filter((s): s is SourceItem => s !== null);

    const finalContent: AnswerContent = {
      slug: row.slug,
      page_title: (candidate.page_title || '').trim(),
      meta_description: (candidate.meta_description || '').trim(),
      image_alt_text: (candidate.image_alt_text || '').trim(),
      diagram_steps: Array.isArray(candidate.diagram_steps)
        ? candidate.diagram_steps.map((s) => String(s).trim()).filter(Boolean)
        : baseDraft.diagram_steps ?? [],
      summary: (candidate.summary || '').trim(),
      body_markdown: (candidate.body_markdown || '').trim(),
      sources: safeSources,
      json_ld:
        candidate.json_ld && typeof candidate.json_ld === 'object' && !Array.isArray(candidate.json_ld)
          ? candidate.json_ld
          : baseDraft.json_ld ?? {
              '@context': 'https://schema.org',
              '@type': 'Article',
              headline: (candidate.page_title || row.question).trim(),
              description: (candidate.meta_description || candidate.summary || '').trim(),
            },
    };

    if (
      !finalContent.page_title ||
      !finalContent.meta_description ||
      !finalContent.image_alt_text ||
      !finalContent.summary ||
      !finalContent.body_markdown
    ) {
      return NextResponse.json(
        { error: 'page_title, meta_description, image_alt_text, summary, and body_markdown are required.' },
        { status: 400 }
      );
    }

    if (action === 'edited') {
      if (finalContent.page_title.length > 60) {
        return NextResponse.json(
          { error: 'SEO Page Title must be 60 characters or fewer.' },
          { status: 400 }
        );
      }
      if (finalContent.meta_description.length > 155) {
        return NextResponse.json(
          { error: 'SEO Meta Description must be 155 characters or fewer.' },
          { status: 400 }
        );
      }
      if (
        finalContent.sources.length === 0 ||
        finalContent.sources.some((s) => !s.checked_date)
      ) {
        return NextResponse.json(
          { error: 'At least one valid source URL with a checked date is required.' },
          { status: 400 }
        );
      }
      if (
        !finalContent.json_ld ||
        finalContent.json_ld['@context'] !== 'https://schema.org' ||
        finalContent.json_ld['@type'] !== 'Article'
      ) {
        return NextResponse.json(
          { error: 'Structured data (JSON-LD) must include "@context": "https://schema.org" and "@type": "Article".' },
          { status: 400 }
        );
      }
    }

    const now = new Date().toISOString();
    const { data: updated, error: pubErr } = await supabase
      .from('answers')
      .update({
        status: action,
        final_version: finalContent,
        expert_notes: (body.expert_notes ?? '').trim(),
        reviewed_at: now,
        published_at: row.published_at ?? now,
        review_token_used_at: now,
      })
      .eq('id', row.id)
      .is('review_token_used_at', null)
      .select('id')
      .maybeSingle();

    if (pubErr) {
      if (pubErr.message?.includes('maximum 20')) {
        return NextResponse.json(
          { error: 'Publishing cap reached: maximum 20 answers allowed in total.' },
          { status: 400 }
        );
      }
      throw pubErr;
    }
    if (!updated) {
      return NextResponse.json(
        { error: 'This single-use review link has already been submitted.' },
        { status: 410 }
      );
    }

    return NextResponse.json({ ok: true, status: action, slug: row.slug });
  } catch (err) {
    console.error('[review] Error:', err);
    return NextResponse.json({ error: 'Unable to process review submission.' }, { status: 500 });
  }
}
