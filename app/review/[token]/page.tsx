import type { Metadata } from 'next';
import { getSupabaseAdmin } from '@/lib/supabase';
import ReviewForm, { type EditableDraft } from './ReviewForm';
function isEditableDraft(value: unknown): value is EditableDraft {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return false;
  }

  const draft = value as Record<string, unknown>;

  const requiredStrings = [
    'page_title',
    'meta_description',
    'image_alt_text',
    'summary',
    'body_markdown',
  ];

  if (
    !requiredStrings.every(
      (field) => typeof draft[field] === 'string'
    )
  ) {
    return false;
  }

  if (
    !Array.isArray(draft.sources) ||
    !draft.sources.every((source: unknown) => {
      if (
        source === null ||
        typeof source !== 'object' ||
        Array.isArray(source)
      ) {
        return false;
      }

      const item = source as Record<string, unknown>;

      return (
        typeof item.label === 'string' &&
        typeof item.url === 'string' &&
        typeof item.checked_date === 'string'
      );
    })
  ) {
    return false;
  }

  if (
    draft.diagram_steps !== undefined &&
    (!Array.isArray(draft.diagram_steps) ||
      !draft.diagram_steps.every(
        (step: unknown) => typeof step === 'string'
      ))
  ) {
    return false;
  }

  if (
    draft.json_ld !== undefined &&
    (
      draft.json_ld === null ||
      typeof draft.json_ld !== 'object' ||
      Array.isArray(draft.json_ld)
    )
  ) {
    return false;
  }

  return true;
}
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
  if (row.status !== 'sent_for_review') {
  return (
    <section className="atlas-container">
      <p className="label">Review Link</p>
      <h1 style={{ font: 'var(--atlas-h2)' }}>
        Review Not Available
      </h1>
      <p>This answer is not currently awaiting expert review.</p>
    </section>
  );
}

  const expiryTime = row.review_token_expires_at
    ? new Date(row.review_token_expires_at).getTime()
    : NaN;

  if (!Number.isFinite(expiryTime) || expiryTime <= Date.now()) {
    return (
      <section className="atlas-container">
        <p className="label">Review Link</p>
        <h1 style={{ font: 'var(--atlas-h2)' }}>
          Review Link Expired or Invalid
        </h1>
        <p>Ask the admin dashboard to issue a fresh review link for this draft.</p>
      </section>
    );
  }
  if (!row.expert_name?.trim()) {
    return (
      <section className="atlas-container">
        <p className="label">Review Link</p>
        <h1 style={{ font: 'var(--atlas-h2)' }}>
          Reviewer Information Missing
        </h1>
        <p>
          Please contact the administrator. Reviewer information is
          required before this draft can be reviewed.
        </p>
      </section>
    );
  }
  const draftData = row.final_version ?? row.ai_draft;

if (!isEditableDraft(draftData)) {
  return (
    <section className="atlas-container">
      <p className="label">Review Link</p>
      <h1 style={{ font: 'var(--atlas-h2)' }}>
        Draft Data Invalid
      </h1>
      <p>
        This draft is incomplete or contains invalid data.
        Please contact the administrator to regenerate it.
      </p>
    </section>
  );
}

const initialDraft: EditableDraft = draftData;

  return (
    <section className="atlas-container" style={{ maxWidth: 820 }}>
      <p className="label">Expert Review Gate · AI Atlas India</p>
      <ReviewForm
        token={token}
        question={row.question}
        expertName={row.expert_name}
        initialDraft={initialDraft}
      />
    </section>
  );
}