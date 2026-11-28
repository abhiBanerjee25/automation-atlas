import nodemailer from 'nodemailer';
import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';

export const maxDuration = 60;

type DraftSection = {
  page_title?: string;
  meta_description?: string;
  image_alt_text?: string;
  summary?: string;
};

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { answer_id } = (await req.json()) as { answer_id?: string };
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
    const { data: answer, error } = await supabase
      .from('answers')
      .select('*')
      .eq('id', answer_id)
      .single();

    if (error || !answer) {
      return NextResponse.json({ error: 'Answer not found' }, { status: 404 });
    }

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const reviewUrl = `${siteUrl}/review/${answer.review_token}`;
    const draft = (answer.final_version ?? answer.ai_draft ?? {}) as DraftSection;

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    await transporter.sendMail({
      from: `"AI Atlas India Review" <${gmailUser}>`,
      to: expertEmail,
      subject: `[Review Requested] ${answer.question}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; max-width: 640px;">
          <p>Hi ${answer.expert_name || 'Mayukh'},</p>
          <p>An AI draft is ready for your independent review on <strong>AI Atlas India · Automation</strong>.</p>
          <p><strong>Question:</strong> ${answer.question}</p>
          <p><strong>Summary:</strong> ${draft.summary || ''}</p>
          <p><strong>Proposed SEO Title:</strong> ${draft.page_title || ''}<br/>
          <strong>Proposed Meta Description:</strong> ${draft.meta_description || ''}<br/>
          <strong>Proposed Image Alt Text:</strong> ${draft.image_alt_text || ''}</p>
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

    const { error: updErr } = await supabase
      .from('answers')
      .update({
        status: 'sent_for_review',
        review_token_expires_at: expiresAt,
        review_token_used_at: null,
      })
      .eq('id', answer.id);

    if (updErr) throw updErr;

    return NextResponse.json({
      ok: true,
      reviewUrl,
      expiresAt,
      status: 'sent_for_review',
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}