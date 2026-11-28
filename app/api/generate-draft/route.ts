import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';
import { callGeminiJSON } from '@/lib/gemini';

export const maxDuration = 60;

type DraftPayload = {
  slug: string;
  page_title: string;
  meta_description: string;
  image_alt_text: string;
  diagram_steps: string[];
  summary: string;
  body_markdown: string;
  sources: Array<{ label: string; url: string; checked_date: string }>;
  json_ld: Record<string, unknown>;
};

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return cleaned || `answer-${Date.now()}`;
}

function isAllowedExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '[::1]'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)>,\]"']+/g) ?? [];
  return Array.from(
    new Set(
      matches
        .map((u) => u.replace(/[.,;]+$/, ''))
        .filter(isAllowedExternalUrl)
    )
  );
}

async function checkUrlReachable(url: string): Promise<boolean> {
  try {
    let res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
      headers: { 'User-Agent': 'AIAtlasIndiaLinkChecker/1.0' },
    });
    if (res.status === 405 || res.status === 403) {
      res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'AIAtlasIndiaLinkChecker/1.0' },
      });
    }
    return res.status >= 200 && res.status < 400;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { question_id, verified_sources_notes, expert_context } = (await req.json()) as {
      question_id?: string;
      verified_sources_notes?: string;
      expert_context?: string;
    };

    if (!question_id || !verified_sources_notes?.trim()) {
      return NextResponse.json(
        { error: 'Provide both question_id and verified_sources_notes (with official URLs).' },
        { status: 400 }
      );
    }

    const inputUrls = extractUrls(verified_sources_notes);
    if (inputUrls.length === 0) {
      return NextResponse.json(
        { error: 'Include at least one official https:// source URL in verified_sources_notes.' },
        { status: 400 }
      );
    }

    const urlChecks = await Promise.all(
      inputUrls.map(async (url) => ({ url, ok: await checkUrlReachable(url) }))
    );
    const brokenUrls = urlChecks.filter((c) => !c.ok).map((c) => c.url);
    if (brokenUrls.length > 0) {
      return NextResponse.json(
        { error: `These source URLs did not return HTTP 200: ${brokenUrls.join(', ')}` },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: q, error: qErr } = await supabase
      .from('questions')
      .select('*')
      .eq('id', question_id)
      .single();

    if (qErr || !q) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 });
    }

    // --- Finding #1: Prevent duplicate drafts for the same question ---
    const { data: existingDraft } = await supabase
      .from('answers')
      .select('id, slug, status')
      .eq('question_id', q.id)
      .in('status', ['draft', 'sent_for_review'])
      .maybeSingle();

    if (existingDraft) {
      return NextResponse.json(
        {
          error: `A draft already exists for this question (status: ${existingDraft.status}, slug: ${existingDraft.slug}). Use the existing draft or ask the expert to reject it first.`,
          existingAnswer: existingDraft,
        },
        { status: 409 }
      );
    }
    // --- End Finding #1 ---

    const today = new Date().toISOString().slice(0, 10);
    const prompt = `
You are drafting a buying-guide answer for AI Atlas India (Automation section: automation.aiatlasindia.com).
Question: "${q.question_text}"
Date checked: ${today}

VERIFIED SOURCE FACTS PROVIDED BY EDITOR (use ONLY these facts and URLs for prices, features, languages, and data residency — NEVER invent unverified claims or URLs):
${verified_sources_notes}

${expert_context?.trim() ? `FIRST-HAND NOTES FROM INDEPENDENT EXPERT (Mr. Mayukh Chatterjee):\n${expert_context.trim()}` : ''}

Strict Ground Rules:
1. Every provider fact must cite an exact URL from the verified notes above with check date (${today}). If a fact is not in the notes, leave it out.
2. If Vyohm, wotbot.ai, or shotbot.ai is relevant, label it "Owned by Vyohm, the company that runs this site" and evaluate it by the exact same neutral criteria.
3. Add concrete non-generic value for an Indian small business: an INR cost comparison table or a step-by-step worked example.
4. Generate SEO metadata to be reviewed by the expert: page_title (<=60 chars), meta_description (<=155 chars), image_alt_text (describing the workflow diagram), diagram_steps (3 to 5 short step labels for an SVG workflow diagram), and valid Article JSON-LD.

Return strict JSON:
{
  "slug": "kebab-case-slug",
  "page_title": "string",
  "meta_description": "string",
  "image_alt_text": "string",
  "diagram_steps": ["Step 1", "Step 2", "Step 3", "Step 4"],
  "summary": "2-sentence direct answer for Indian SMB buyers",
  "body_markdown": "Structured Markdown with headings, INR table or worked example, and inline source links with check date",
  "sources": [{ "label": "Official Pricing / Docs", "url": "https://...", "checked_date": "${today}" }],
  "json_ld": { "@context": "https://schema.org", "@type": "Article", "headline": "string", "description": "string" }
}`;

    const draft = await callGeminiJSON<DraftPayload>(prompt);

    // --- Finding #8: Validate required draft fields from Gemini ---
    if (
      !draft.page_title?.trim() ||
      draft.page_title.trim().length > 60 ||
      !draft.meta_description?.trim() ||
      draft.meta_description.trim().length > 155 ||
      !draft.image_alt_text?.trim() ||
      !draft.body_markdown?.trim() ||
      !draft.summary?.trim() ||
      !Array.isArray(draft.diagram_steps) ||
      draft.diagram_steps.length < 3 ||
      draft.diagram_steps.length > 5 ||
      !draft.diagram_steps.every((step) => typeof step === 'string' && step.trim()) ||
      !draft.json_ld ||
      draft.json_ld['@context'] !== 'https://schema.org' ||
      draft.json_ld['@type'] !== 'Article'
    ) {
      return NextResponse.json(
        {
          error:
            'Gemini returned invalid content or metadata. Required: title (max 60 chars), description (max 155 chars), alt text, summary, body, 3–5 diagram steps, and Article JSON-LD.',
        },
        { status: 502 }
      );
    }
    // --- End Finding #8 ---

    const allowedSet = new Set(inputUrls);
    const bodyUrls = draft.body_markdown.match(/https?:\/\/[^\s)>,\]"']+/g) ?? [];
    const unverifiedBodyUrls = bodyUrls
      .map((url) => url.replace(/[.,;]+$/, ''))
      .filter((url) => !allowedSet.has(url));
    const verifiedSources = Array.isArray(draft.sources)
      ? draft.sources.filter(
          (source) =>
            source &&
            typeof source.label === 'string' &&
            allowedSet.has(source.url) &&
            source.checked_date === today
        )
      : [];

    if (unverifiedBodyUrls.length > 0 || verifiedSources.length === 0) {
      return NextResponse.json(
        {
          error:
            'Gemini cited an unverified URL or did not return a source from the verified notes. No draft was saved; retry or correct the source notes.',
        },
        { status: 502 }
      );
    }

    draft.sources = verifiedSources.map((source) => ({
      label: source.label.trim() || source.url,
      url: source.url,
      checked_date: today,
    }));

    // Sanitize and deduplicate slug in TypeScript
    const baseSlug = sanitizeSlug(draft.slug || q.normalized_key || q.question_text);
    const { data: existingSlug } = await supabase
      .from('answers')
      .select('slug')
      .eq('slug', baseSlug)
      .maybeSingle();

    const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;
    draft.slug = finalSlug;

    const reviewToken = crypto.randomBytes(24).toString('hex');

    const { data: saved, error: saveErr } = await supabase
      .from('answers')
      .insert({
        question_id: q.id,
        question: q.question_text,
        slug: finalSlug,
        status: 'draft',
        ai_draft: draft,
        expert_name: 'Mr. Mayukh Chatterjee',
        review_token: reviewToken,
      })
      .select()
      .single();

    if (saveErr) {
      if (saveErr.code === '23505') {
        return NextResponse.json(
          { error: 'A draft or slug conflict occurred due to a concurrent request. Refresh and try again.' },
          { status: 409 }
        );
      }
      throw saveErr;
    }

    await supabase.from('questions').update({ status: 'drafted' }).eq('id', q.id);

    return NextResponse.json({ answer: saved });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
