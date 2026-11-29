'use client';

import { useEffect, useRef, useState } from 'react';
import Level56Dashboard from './Level56Dashboard';

type QuestionRow = {
  id: string;
  question_text: string;
  normalized_key: string;
  source: string;
  source_url: string | null;
  score: number;
  rationale: string;
  status: string;
};

type AnswerSnapshot = {
  page_title?: string;
  meta_description?: string;
  image_alt_text?: string;
  summary?: string;
  body_markdown?: string;
  sources?: Array<{ label: string; url: string; checked_date: string }>;
};

type AnswerRow = {
  id: string;
  question: string;
  slug: string;
  status: string;
  ai_draft: AnswerSnapshot;
  final_version: AnswerSnapshot | null;
  expert_name: string;
  expert_notes?: string;
  reviewed_at?: string | null;
  created_at: string;
};

export default function AdminDashboard({ initialAuthed }: { initialAuthed: boolean }) {
  const [authed, setAuthed] = useState(initialAuthed);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [focusTopics, setFocusTopics] = useState('');
  const [selectedQuestionId, setSelectedQuestionId] = useState('');
  const [verifiedNotes, setVerifiedNotes] = useState('');
  const [expertContext, setExpertContext] = useState('');
  const [diffAnswerId, setDiffAnswerId] = useState<string | null>(null);

  // Finding #1: Synchronous ref guard prevents concurrent operations
  // within the same React render cycle (setBusy alone is async and defeatable).
  const operationLockRef = useRef(false);

  async function loadData() {
    try {
      const res = await fetch('/api/admin/data');
      if (res.status === 401) {
        setAuthed(false);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setQuestions(data.questions ?? []);
        setAnswers(data.answers ?? []);
      } else if (data.error) {
        setStatusMsg(`Error loading data: ${data.error}`);
      }
    } catch {
      setStatusMsg('Network error while loading dashboard data.');
    }
  }

  useEffect(() => {
    if (authed) {
      void loadData();
    }
  }, [authed]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setLoginError(data.error || 'Wrong password');
        return;
      }
      setPassword('');
      setAuthed(true);
    } catch {
      setLoginError('Network error while signing in.');
    }
  }

  async function handleLogout() {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } finally {
      setAuthed(false);
    }
  }

  async function handleCollect() {
    if (operationLockRef.current) return;
    operationLockRef.current = true;
    setBusy(true);
    setStatusMsg('Collecting from Hacker News + Stack Exchange and ranking with Gemini...');
    try {
      const res = await fetch('/api/collect-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focus_topics: focusTopics }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(`Error: ${data.error || `Request failed (${res.status})`}`);
      } else {
        setStatusMsg(
          `Collected (HN: ${data.fetched_counts.hacker_news}, Stack Exchange: ${data.fetched_counts.stack_exchange}) -> Saved ${data.saved_count} ranked questions.`
        );
        await loadData();
      }
    } catch {
      setStatusMsg('Network error while collecting questions.');
    } finally {
      setBusy(false);
      operationLockRef.current = false;
    }
  }

  async function handleGenerateDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedQuestionId) {
      setStatusMsg('Select a question from the list first.');
      return;
    }
    if (operationLockRef.current) return;
    operationLockRef.current = true;
    setBusy(true);
    setStatusMsg('Verifying source URLs (HTTP 200) and drafting grounded answer with Gemini...');
    try {
      const res = await fetch('/api/generate-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question_id: selectedQuestionId,
          verified_sources_notes: verifiedNotes,
          expert_context: expertContext,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(`Error: ${data.error || `Request failed (${res.status})`}`);
      } else {
        setStatusMsg(
          `Saved draft: /answers/${data.answer.slug} (status: draft — not public until expert approves).`
        );
        setVerifiedNotes('');
        setExpertContext('');
        await loadData();
      }
    } catch {
      setStatusMsg('Network error while generating draft.');
    } finally {
      setBusy(false);
      operationLockRef.current = false;
    }
  }

  async function handleSendToExpert(answerId: string, resend = false) {
    if (operationLockRef.current) return;
    operationLockRef.current = true;
    setBusy(true);
    setStatusMsg('Sending new single-use review link via Gmail SMTP...');
    try {
      const res = await fetch('/api/send-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer_id: answerId, resend }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(`Email Error: ${data.error || `Request failed (${res.status})`}`);
      } else {
        setStatusMsg('Review email sent to expert (new single-use link issued).');
        await loadData();
      }
    } catch {
      setStatusMsg('Network error while sending review email.');
    } finally {
      setBusy(false);
      operationLockRef.current = false;
    }
  }

  if (!authed) {
    return (
      <section className="atlas-container" style={{ maxWidth: 460 }}>
        <p className="label">Private Workflow · AI Atlas India</p>
        <h1 style={{ font: 'var(--atlas-h2)', marginTop: 0 }}>Admin Sign In</h1>
        <form onSubmit={handleLogin} style={{ display: 'grid', gap: 12 }}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            required
            style={{ padding: 12, fontSize: 16, border: 'var(--atlas-border)' }}
          />
          <button
            type="submit"
            style={{
              padding: '12px 16px',
              background: 'var(--atlas-ink)',
              color: 'var(--atlas-paper)',
              border: 'none',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Sign In
          </button>
          {loginError && <p style={{ color: '#b91c1c', margin: 0 }}>{loginError}</p>}
        </form>
      </section>
    );
  }

  const selectedQ = questions.find((q) => q.id === selectedQuestionId);
  const activeDiff = answers.find((a) => a.id === diffAnswerId) ?? null;
  const publishedCount = answers.filter(
    (a) => a.status === 'approved' || a.status === 'edited'
  ).length;

  return (
    <section className="atlas-container">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
        }}
      >
        <div>
          <p className="label">Private Content Engine · Levels 2–6</p>
          <h1 style={{ font: 'var(--atlas-h2)', margin: 0 }}>Automation Admin</h1>
        </div>
        <button
          onClick={handleLogout}
          style={{
            padding: '8px 14px',
            border: 'var(--atlas-border)',
            background: 'var(--atlas-paper)',
            cursor: 'pointer',
          }}
        >
          Sign Out
        </button>
      </div>

      {statusMsg && (
        <p className="notice" style={{ display: 'block', marginTop: 20 }}>
          {statusMsg}
        </p>
      )}

      {/* Level 2: Collect Questions */}
      <div style={{ border: 'var(--atlas-border)', padding: 20, marginTop: 24 }}>
        <h2 style={{ marginTop: 0 }}>1. Level 2 — Collect &amp; Rank Questions</h2>
        <p style={{ font: 'var(--atlas-small)', color: 'var(--atlas-muted)' }}>
          Pulls concurrently from Hacker News Algolia + Stack Exchange APIs, merges near-duplicates,
          and ranks Indian SMB buying questions.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <input
            type="text"
            value={focusTopics}
            onChange={(e) => setFocusTopics(e.target.value)}
            placeholder="Optional keywords from Mayukh (comma-separated, e.g. tally whatsapp, n8n pricing)"
            style={{ flex: '1 1 320px', padding: 10, border: 'var(--atlas-border)' }}
          />
          <button
            onClick={handleCollect}
            disabled={busy}
            style={{
              padding: '10px 18px',
              background: 'var(--atlas-ink)',
              color: 'var(--atlas-paper)',
              border: 'none',
              fontWeight: 600,
              cursor: busy ? 'not-allowed' : 'pointer',
            }}
          >
            {busy ? 'Working...' : 'Collect Questions'}
          </button>
        </div>

        <div style={{ marginTop: 20, display: 'grid', gap: 10 }}>
          {questions.map((q) => (
            <div
              key={q.id}
              style={{
                border: '1px solid var(--atlas-rule)',
                padding: 12,
                background:
                  selectedQuestionId === q.id ? 'var(--atlas-sea)' : 'var(--atlas-paper)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  alignItems: 'center',
                }}
              >
                <strong>
                  [{q.score}] {q.question_text}
                </strong>
                <button
                  type="button"
                  onClick={() => setSelectedQuestionId(q.id)}
                  style={{
                    padding: '6px 12px',
                    border: 'var(--atlas-border)',
                    background: 'var(--atlas-paper)',
                    cursor: 'pointer',
                  }}
                >
                  {selectedQuestionId === q.id ? 'Selected' : 'Select to Draft'}
                </button>
              </div>
              <p style={{ margin: '6px 0', font: 'var(--atlas-small)' }}>{q.rationale}</p>
              <small style={{ color: 'var(--atlas-muted)' }}>
                Source: {q.source} · Status: {q.status}{' '}
                {q.source_url && /^https?:\/\//i.test(q.source_url) && (
                  <>
                    ·{' '}
                    <a href={q.source_url} target="_blank" rel="noopener noreferrer">
                      Original thread
                    </a>
                  </>
                )}
              </small>
            </div>
          ))}
        </div>
      </div>

      {/* Level 3: Grounded Draft Generator */}
      <form
        onSubmit={handleGenerateDraft}
        style={{
          border: 'var(--atlas-border)',
          padding: 20,
          marginTop: 28,
          display: 'grid',
          gap: 14,
        }}
      >
        <h2 style={{ margin: 0 }}>2. Level 3 — Generate Grounded Draft</h2>
        <p style={{ margin: 0, font: 'var(--atlas-small)' }}>
          <strong>Selected Question:</strong>{' '}
          {selectedQ ? selectedQ.question_text : 'None selected yet (click "Select to Draft" above)'}
        </p>
        <label style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontWeight: 600 }}>
            Verified Official Source Facts &amp; URLs (required — checked for HTTP 200):
          </span>
          <textarea
            rows={5}
            value={verifiedNotes}
            onChange={(e) => setVerifiedNotes(e.target.value)}
            placeholder={`Example:\n- Zapier Starter plan pricing: https://zapier.com/pricing (paste exact checked price & limits)\n- Make Core plan pricing: https://www.make.com/en/pricing\n- n8n Cloud & self-hosted pricing: https://n8n.io/pricing/`}
            required
            style={{ padding: 10, border: 'var(--atlas-border)', fontFamily: 'inherit' }}
          />
        </label>
        <label style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontWeight: 600 }}>
            First-hand Practical Notes from Mr. Mayukh Chatterjee (optional):
          </span>
          <textarea
            rows={3}
            value={expertContext}
            onChange={(e) => setExpertContext(e.target.value)}
            placeholder="Paste any real-world setup advice or gotchas from your meeting with Mayukh..."
            style={{ padding: 10, border: 'var(--atlas-border)', fontFamily: 'inherit' }}
          />
        </label>
        <button
          type="submit"
          disabled={busy || !selectedQuestionId}
          style={{
            justifySelf: 'start',
            padding: '10px 18px',
            background: 'var(--atlas-ink)',
            color: 'var(--atlas-paper)',
            border: 'none',
            fontWeight: 600,
            cursor: busy || !selectedQuestionId ? 'not-allowed' : 'pointer',
          }}
        >
          {busy ? 'Drafting...' : 'Generate Grounded Draft'}
        </button>
      </form>

      {/* Level 4: Drafts, Expert Dispatch & Before/After Diff */}
      <div style={{ border: 'var(--atlas-border)', padding: 20, marginTop: 28 }}>
        <h2 style={{ marginTop: 0 }}>
          3. Level 4 — Drafts, Expert Gate &amp; Diff ({answers.length}) · Published: {publishedCount}/20
        </h2>
        {answers.length === 0 ? (
          <p style={{ color: 'var(--atlas-muted)' }}>No drafts generated yet.</p>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {answers.map((a) => {
              const isPublished = a.status === 'approved' || a.status === 'edited';
              return (
                <div key={a.id} style={{ border: '1px solid var(--atlas-rule)', padding: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <strong>{a.question}</strong>
                    <span
                      style={{
                        fontFamily: 'var(--atlas-font-mono)',
                        fontSize: 12,
                        textTransform: 'uppercase',
                      }}
                    >
                      {a.status}
                    </span>
                  </div>
                  <p style={{ margin: '6px 0', font: 'var(--atlas-small)' }}>
                    <strong>SEO Title:</strong> {a.ai_draft?.page_title} · <strong>Slug:</strong>{' '}
                    {isPublished ? (
                      <a href={`/answers/${a.slug}`}>/answers/{a.slug}</a>
                    ) : (
                      <span>/answers/{a.slug} (gated until approved)</span>
                    )}
                  </p>
                  <p
                    style={{
                      margin: '6px 0',
                      font: 'var(--atlas-small)',
                      color: 'var(--atlas-muted)',
                    }}
                  >
                    {a.ai_draft?.summary}
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                    <button
                      type="button"
                      disabled={busy || isPublished || a.status === 'rejected'}
                      onClick={() => handleSendToExpert(a.id, a.status === 'sent_for_review')}
                      style={{
                        padding: '6px 12px',
                        background:
                          isPublished || a.status === 'rejected'
                            ? 'var(--atlas-muted)'
                            : 'var(--atlas-ink)',
                        color: 'var(--atlas-paper)',
                        border: 'none',
                        fontSize: 13,
                        fontWeight: 600,
                        cursor:
                          busy || isPublished || a.status === 'rejected'
                            ? 'not-allowed'
                            : 'pointer',
                      }}
                    >
                      {isPublished
                        ? 'Published ✓'
                        : a.status === 'rejected'
                          ? 'Rejected'
                          : a.status === 'sent_for_review'
                            ? 'Resend to Expert'
                            : 'Send to Expert'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiffAnswerId(diffAnswerId === a.id ? null : a.id)}
                      style={{
                        padding: '6px 12px',
                        background: 'var(--atlas-paper)',
                        color: 'var(--atlas-ink)',
                        border: 'var(--atlas-border)',
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {diffAnswerId === a.id ? 'Hide Before/After Diff' : 'Before / After Diff'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeDiff && (
          <div
            style={{
              marginTop: 20,
              border: 'var(--atlas-border)',
              padding: 16,
              background: 'var(--atlas-sea)',
            }}
          >
            <h3 style={{ marginTop: 0 }}>Before (AI Draft) vs. After (Expert Final)</h3>
            <p style={{ margin: '4px 0 12px', font: 'var(--atlas-small)' }}>
              <strong>Question:</strong> {activeDiff.question} · <strong>Status:</strong>{' '}
              {activeDiff.status}
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: 16,
              }}
            >
              <div style={{ background: 'var(--atlas-paper)', padding: 12, border: '1px solid var(--atlas-rule)' }}>
                <strong>Before (Original AI Draft)</strong>
                <p style={{ font: 'var(--atlas-small)' }}>
                  <strong>Title:</strong> {activeDiff.ai_draft?.page_title}
                  <br />
                  <strong>Alt:</strong> {activeDiff.ai_draft?.image_alt_text}
                </p>
                <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: 0 }}>
                  {activeDiff.ai_draft?.body_markdown}
                </pre>
              </div>
              <div style={{ background: 'var(--atlas-paper)', padding: 12, border: '1px solid var(--atlas-rule)' }}>
                <strong>After (Expert Final Version)</strong>
                {activeDiff.final_version ? (
                  <>
                    <p style={{ font: 'var(--atlas-small)' }}>
                      <strong>Title:</strong> {activeDiff.final_version.page_title}
                      <br />
                      <strong>Alt:</strong> {activeDiff.final_version.image_alt_text}
                    </p>
                    <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: 0 }}>
                      {activeDiff.final_version.body_markdown}
                    </pre>
                  </>
                ) : (
                  <p style={{ font: 'var(--atlas-small)', color: 'var(--atlas-muted)' }}>
                    Not reviewed yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      <Level56Dashboard answers={answers} onRefreshAnswers={loadData} />
    </section>
  );
}
