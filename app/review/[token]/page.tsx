import type { Metadata } from 'next';
import { getSupabaseAdmin } from '@/lib/supabase';
import ReviewForm, { type EditableDraft } from './ReviewForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Expert Draft Review | AI Atlas India',
  robots: { index: false, follow: false },
};

export default async function ReviewTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = getSupabaseAdmin();

  const { data: row, error } = await supabase
    .from('answers')
    .select('*')
    .eq('review_token', token)
    .single();

  if (error || !row) {
    return (
      <section className="atlas-container">
        <p className="label">Review Link</p>
        <h1 style={{ font: 'var(--atlas-h2)' }}>Invalid Review Link</h1>
        <p>This review link does not exist or is no longer active.</p>
      </section>
    );
  }

  if (row.review_token_used_at) {
    return (
      <section className="atlas-container">
        <p className="label">Review Link</p>
        <h1 style={{ font: 'var(--atlas-h2)' }}>Review Already Submitted</h1>
        <p>
          This single-use review link was already used on{' '}
          {new Date(row.review_token_used_at).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
          })}{' '}
          IST (status: <strong>{row.status}</strong>).
        </p>
      </section>
    );
  }

  if (row.review_token_expires_at && new Date(row.review_token_expires_at).getTime() < Date.now()) {
    return (
      <section className="atlas-container">
        <p className="label">Review Link</p>
        <h1 style={{ font: 'var(--atlas-h2)' }}>Review Link Expired</h1>
        <p>Ask the admin dashboard to issue a fresh review link for this draft.</p>
      </section>
    );
  }

  const initialDraft = (row.final_version ?? row.ai_draft ?? {}) as EditableDraft;

  return (
    <section className="atlas-container" style={{ maxWidth: 820 }}>
      <p className="label">Expert Review Gate · AI Atlas India</p>
      <ReviewForm
        token={token}
        question={row.question}
        expertName={row.expert_name || 'Mr. Mayukh Chatterjee'}
        initialDraft={initialDraft}
      />
    </section>
  );
}