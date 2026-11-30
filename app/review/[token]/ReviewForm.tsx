'use client';

import { useRef, useState } from 'react';

type SourceItem = {
  label: string;
  url: string;
  checked_date: string;
};

export type EditableDraft = {
  page_title: string;
  meta_description: string;
  image_alt_text: string;
  diagram_steps?: string[];
  summary: string;
  body_markdown: string;
  sources: SourceItem[];
  json_ld?: Record<string, unknown>;
};

export default function ReviewForm({
  token,
  question,
  expertName,
  initialDraft,
}: {
  token: string;
  question: string;
  expertName: string;
  initialDraft: EditableDraft;
}) {
  const [pageTitle, setPageTitle] = useState(initialDraft.page_title ?? '');
  const [metaDesc, setMetaDesc] = useState(initialDraft.meta_description ?? '');
  const [altText, setAltText] = useState(initialDraft.image_alt_text ?? '');
  const [summary, setSummary] = useState(initialDraft.summary ?? '');
  const [bodyMarkdown, setBodyMarkdown] = useState(initialDraft.body_markdown ?? '');
  const [jsonLdText, setJsonLdText] = useState(
    JSON.stringify(initialDraft.json_ld ?? {}, null, 2)
  );
  const [expertNotes, setExpertNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const submitLockRef = useRef(false);

  async function submitDecision(action: 'approved' | 'edited' | 'rejected') {
    if (submitLockRef.current || submitted) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setErrorMsg('');
    setResultMsg('');

    
    let parsedJsonLd: Record<string, unknown> | undefined;

    if (action === 'edited') {
      if (
        !summary.trim() ||
        !pageTitle.trim() ||
        !metaDesc.trim() ||
        !altText.trim() ||
        !bodyMarkdown.trim()
      ) {
        setErrorMsg('Summary, body, SEO title, meta description, and alt text are all required.');
        setSubmitting(false);
        submitLockRef.current = false;
        return;
      }
      if (pageTitle.trim().length > 60) {
        setErrorMsg('SEO Page Title must be 60 characters or fewer.');
        setSubmitting(false);
        submitLockRef.current = false;
        return;
      }
      if (metaDesc.trim().length > 155) {
        setErrorMsg('SEO Meta Description must be 155 characters or fewer.');
        setSubmitting(false);
        submitLockRef.current = false;
        return;
      }
      try {
        const parsed: unknown = JSON.parse(jsonLdText);

        if (
          !parsed ||
          typeof parsed !== 'object' ||
          Array.isArray(parsed) ||
          (parsed as Record<string, unknown>)['@context'] !== 'https://schema.org' ||
          (parsed as Record<string, unknown>)['@type'] !== 'Article'
        ) {
          throw new Error('JSON-LD must be an Article object.');
        }

        parsedJsonLd = parsed as Record<string, unknown>;
      } catch {
        setErrorMsg(
          'Structured data (JSON-LD) must be a valid JSON object with "@context": "https://schema.org" and "@type": "Article".'
        );
        setSubmitting(false);
        submitLockRef.current = false;
        return;
      }
    }


    try {
      const res = await fetch(`/api/review/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          expert_notes: expertNotes,
          final_version:
            action === 'approved'
              ? initialDraft
              : action === 'rejected'
                ? undefined
                : {
                    ...initialDraft,
                    page_title: pageTitle,
                    meta_description: metaDesc,
                    image_alt_text: altText,
                    summary,
                    body_markdown: bodyMarkdown,
                    json_ld: parsedJsonLd ?? initialDraft.json_ld,
                  },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to submit review');
      } else {
        setSubmitted(true);
        if (action === 'rejected') {
          setResultMsg('Recorded as rejected. This draft will not be published.');
        } else {
          setResultMsg(
            `Published (${data.status}). Live at /answers/${data.slug} (single-use link now locked).`
          );
        }
      }
    } catch {
      setErrorMsg('Network error while submitting review. Please try again.');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16, marginTop: 20 }}>
      <p style={{ margin: 0, font: 'var(--atlas-small)', color: 'var(--atlas-muted)' }}>
        Drafted with AI · Independent Reviewer: <strong>{expertName}</strong> · Single-use review link
      </p>

      <h1 style={{ font: 'var(--atlas-h2)', margin: 0 }}>{question}</h1>

      {resultMsg && (
        <p className="notice" style={{ display: 'block', borderLeftColor: '#15803d' }}>
          {resultMsg}
        </p>
      )}
      {errorMsg && (
        <p className="notice" style={{ display: 'block', borderLeftColor: '#b91c1c' }}>
          {errorMsg}
        </p>
      )}

      {!submitted && (
        <>
          <label style={{ display: 'grid', gap: 6 }}>
            <strong>Direct Summary (1–2 sentences)</strong>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              style={{ padding: 10, border: 'var(--atlas-border)', fontFamily: 'inherit' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6 }}>
            <strong>Answer Body (Markdown — tables, pricing, workflow, source links)</strong>
            <textarea
              rows={12}
              value={bodyMarkdown}
              onChange={(e) => setBodyMarkdown(e.target.value)}
              style={{ padding: 10, border: 'var(--atlas-border)', fontFamily: 'inherit' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6 }}>
            <strong>SEO Page Title</strong>
            <input
              type="text"
              value={pageTitle}
              onChange={(e) => setPageTitle(e.target.value)}
              style={{ padding: 10, border: 'var(--atlas-border)' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6 }}>
            <strong>SEO Meta Description</strong>
            <textarea
              rows={2}
              value={metaDesc}
              onChange={(e) => setMetaDesc(e.target.value)}
              style={{ padding: 10, border: 'var(--atlas-border)', fontFamily: 'inherit' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6 }}>
            <strong>Workflow Diagram Alt Text (image_alt_text)</strong>
            <input
              type="text"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              style={{ padding: 10, border: 'var(--atlas-border)' }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6 }}>
            <strong>Structured Data (JSON-LD)</strong>
            <textarea
              rows={5}
              value={jsonLdText}
              onChange={(e) => setJsonLdText(e.target.value)}
              style={{
                padding: 10,
                border: 'var(--atlas-border)',
                fontFamily: 'var(--atlas-font-mono)',
                fontSize: 12,
              }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6 }}>
            <strong>Expert Practical Notes / First-Hand Advice</strong>
            <textarea
              rows={3}
              value={expertNotes}
              onChange={(e) => setExpertNotes(e.target.value)}
              placeholder="Optional: add practical Indian SMB advice or note what you changed..."
              style={{ padding: 10, border: 'var(--atlas-border)', fontFamily: 'inherit' }}
            />
          </label>

          <div
            style={{
              border: 'var(--atlas-border)',
              padding: 14,
              background: 'var(--atlas-sea)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div>
              <strong>Workflow Diagram Steps (shown on published page):</strong>
              {Array.isArray(initialDraft.diagram_steps) && initialDraft.diagram_steps.length > 0 ? (
                <p style={{ margin: '6px 0 0', font: 'var(--atlas-small)' }}>
                  {initialDraft.diagram_steps.join(' → ')}
                </p>
              ) : (
                <p style={{ margin: '6px 0 0', font: 'var(--atlas-small)', color: 'var(--atlas-muted)' }}>
                  Default workflow steps will be displayed.
                </p>
              )}
            </div>
            <div>
              <strong>Verified Sources &amp; Checked Dates (shown on published page):</strong>
              {Array.isArray(initialDraft.sources) && initialDraft.sources.length > 0 ? (
                <ul style={{ margin: '6px 0 0', paddingLeft: 20, font: 'var(--atlas-small)' }}>
                  {initialDraft.sources.map((src, idx) => {
                    const isSafeHref = typeof src.url === 'string' && /^https?:\/\//i.test(src.url);
                    return (
                      <li key={`${src.url}-${idx}`} style={{ marginBottom: 4 }}>
                        {isSafeHref ? (
                          <a href={src.url} target="_blank" rel="noopener noreferrer">
                            {src.label || src.url}
                          </a>
                        ) : (
                          <span>{src.label || src.url}</span>
                        )}{' '}
                        <span style={{ color: 'var(--atlas-muted)' }}>(Checked: {src.checked_date})</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p style={{ margin: '6px 0 0', font: 'var(--atlas-small)', color: '#b91c1c' }}>
                  No sources attached to this draft.
                </p>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitDecision('approved')}
              style={{
                padding: '12px 18px',
                background: 'var(--atlas-ink)',
                color: 'var(--atlas-paper)',
                border: 'none',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Approve As-Is &amp; Publish
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitDecision('edited')}
              style={{
                padding: '12px 18px',
                background: 'var(--atlas-section)',
                color: 'var(--atlas-paper)',
                border: 'none',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Save Edits &amp; Publish
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitDecision('rejected')}
              style={{
                padding: '12px 18px',
                background: 'var(--atlas-paper)',
                color: '#b91c1c',
                border: '1.5px solid #b91c1c',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reject Draft
            </button>
          </div>
        </>
      )}
    </div>
  );
}