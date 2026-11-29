import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase';

export const maxDuration = 60;

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;

type DraftSection = {
  page_title?: string;
  meta_description?: string;
  image_alt_text?: string;
  summary?: string;
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(`send-review:${ip}`, 5, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Try again in ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const { answer_id, resend } = (await req.json()) as {
      answer_id?: string;
      resend?: boolean;
    };
    if (!answer_id) {
      return NextResponse.json({ error: 'Missing answer_id' }, { status: 400 });
    }

    const gmailUser = process.env.GMAIL_USER;
    const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
    const expertEmail = process.env.EXPERT_EMAIL;
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(
      /\/+$/,
      ''
    );

    if (!gmailUser || !gmailPass || !expertEmail) {
      return NextResponse.json(
        { error: 'Missing GMAIL_USER, GMAIL_APP_PASSWORD, or EXPERT_EMAIL in environment' },
        { status: 500 }
      );
    }

    const supabase = getSupabaseAdmin();

    // Early check against the 20-published-answer cap so experts aren't asked to review beyond cap
    const { count: publishedCount, error: countErr } = await supabase
      .from('answers')
      .select('*', { count: 'exact', head: true })
      .in('status', ['approved', 'edited']);

    if (countErr) throw countErr;
    if ((publishedCount ?? 0) >= 20) {
      return NextResponse.json(
        { error: 'Publishing cap reached (20/20 published). Cannot send new drafts for review.' },
        { status: 400 }
      );
    }

    const { data: answer, error } = await supabase
      .from('answers')
      .select('*')
      .eq('id', answer_id)
      .single();

    if (error || !answer) {
      return NextResponse.json({ error: 'Answer not found' }, { status: 404 });
    }

    if (['approved', 'edited', 'rejected'].includes(answer.status)) {
      return NextResponse.json(
        { error: `Cannot send for review: answer is already ${answer.status}.` },
        { status: 400 }
      );
    }

    if (answer.status === 'sent_for_review') {
      if (!resend) {
        return NextResponse.json(
          {
            error:
              'Review email has already been sent for this draft. Use "Resend to Expert" to issue a fresh single-use link.',
          },
          { status: 409 }
        );
      }

      if (answer.review_token_expires_at) {
        const issuedAtMs = new Date(answer.review_token_expires_at).getTime() - TOKEN_TTL_MS;
        const elapsedMs = Date.now() - issuedAtMs;
        if (elapsedMs >= 0 && elapsedMs < RESEND_COOLDOWN_MS) {
          const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
          return NextResponse.json(
            { error: `A review email was just sent. Wait ${waitSec}s before resending.` },
            { status: 429 }
          );
        }
      }
    }

    // Generate a fresh token and claim the transition atomically BEFORE sending mail
    // so two concurrent requests can never both send emails for the same draft.
    const newToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();

    let claimQuery = supabase
      .from('answers')
      .update({
        review_token: newToken,
        status: 'sent_for_review',
        review_token_expires_at: expiresAt,
        review_token_used_at: null,
      })
      .eq('id', answer.id)
      .eq('status', answer.status);

    if (answer.status === 'sent_for_review') {
      if (answer.review_token) {
        claimQuery = claimQuery.eq('review_token', answer.review_token);
      } else {
        claimQuery = claimQuery.is('review_token', null);
      }
    }

    const { data: claimed, error: updErr } = await claimQuery.select('id').maybeSingle();

    if (updErr) throw updErr;
    if (!claimed) {
      return NextResponse.json(
        { error: 'Concurrent review send detected. Refreshing state without sending duplicate email.' },
        { status: 409 }
      );
    }

    const reviewUrl = `${siteUrl}/review/${newToken}`;
    const draft = (answer.final_version ?? answer.ai_draft ?? {}) as DraftSection;

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    try {
      await transporter.sendMail({
        from: `"AI Atlas India Review" <${gmailUser}>`,
        to: expertEmail,
        subject: `[Review Requested] ${answer.question}`,
        html: `
          <div style="font-family: sans-serif; line-height: 1.5; max-width: 640px;">
            <p>Hi ${escapeHtml(answer.expert_name || 'Mayukh')},</p>
            <p>An AI draft is ready for your independent review on <strong>AI Atlas India · Automation</strong>.</p>
            <p><strong>Question:</strong> ${escapeHtml(answer.question)}</p>
            <p><strong>Summary:</strong> ${escapeHtml(draft.summary || '')}</p>
            <p><strong>Proposed SEO Title:</strong> ${escapeHtml(draft.page_title || '')}<br/>
            <strong>Proposed Meta Description:</strong> ${escapeHtml(draft.meta_description || '')}<br/>
            <strong>Proposed Image Alt Text:</strong> ${escapeHtml(draft.image_alt_text || '')}</p>
            <p style="margin: 20px 0;">
              <a href="${reviewUrl}" style="background:#0F1B2D;color:#FFFFFF;padding:10px 16px;text-decoration:none;font-weight:600;">
                Open Single-Use Review Page
              </a>
            </p>
            <p style="font-size: 13px; color: #555;">
              Link valid until ${new Date(expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST and can only be submitted once.
            </p>
          </div>
        `,
      });
    } catch (mailErr) {
      // Roll back the token/status claim if SMTP delivery failed
      await supabase
        .from('answers')
        .update({
          review_token: answer.review_token,
          status: answer.status,
          review_token_expires_at: answer.review_token_expires_at,
          review_token_used_at: answer.review_token_used_at,
        })
        .eq('id', answer.id)
        .eq('review_token', newToken);
      throw mailErr;
    }

    return NextResponse.json({
      ok: true,
      expiresAt,
      status: 'sent_for_review',
      answerId: answer.id,
    });
  } catch (err) {
    console.error('[send-review] Error:', err);
    return NextResponse.json(
      { error: 'Failed to send review email. Please check server logs.' },
      { status: 500 }
    );
  }
}
