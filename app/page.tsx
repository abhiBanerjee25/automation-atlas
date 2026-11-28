import type { Metadata } from 'next';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AI automation for small businesses | AI Atlas India',
  description:
    'Expert-reviewed answers on AI automation and agent tools for small businesses in India. Every answer is drafted with AI and reviewed by a real expert.',
};

type AnswerRow = {
  id: string;
  slug: string;
  question: string;
  expert_name: string;
  reviewed_at: string | null;
  ai_draft: { summary?: string };
  final_version: { summary?: string } | null;
};

export default async function HomePage() {
  let answers: AnswerRow[] = [];
  try {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from('answers')
      .select('id, slug, question, expert_name, reviewed_at, final_version, ai_draft')
      .in('status', ['approved', 'edited'])
      .order('published_at', { ascending: false });
    answers = (data as AnswerRow[]) ?? [];
  } catch {
    answers = [];
  }

  return (
    <section className="hero">
      <p className="label">AI Atlas India &middot; Automation</p>
      <h1>AI automation and agent tools for small businesses</h1>
      <p className="lead">
        This section answers the questions Indian small-business owners ask before buying AI
        automation: what it costs, whether it works with the tools they already use, and how to
        choose.
      </p>
      <p className="lead">
        Every answer is drafted with AI and checked by a real expert before it is published.
      </p>

      <div className="hero-actions">
        <a className="about-link" href="/about.html">
          About this section: how AI drafts &amp; how our expert reviews answers &rarr;
        </a>
        <a
          className="about-link"
          href="https://bsky.app/profile/aiatlas-automation.bsky.social"
          target="_blank"
          rel="noopener noreferrer"
        >
          Bluesky updates: @aiatlas-automation.bsky.social (automated) &rarr;
        </a>
      </div>

      {answers.length === 0 ? (
        <p className="notice">The first reviewed answers are coming soon.</p>
      ) : (
        <div style={{ marginTop: 40 }}>
          <h2 style={{ font: 'var(--atlas-h3)', marginBottom: 16 }}>
            Expert-Reviewed Answers ({answers.length})
          </h2>
          <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 16 }}>
            {answers.map((a) => {
              const content = a.final_version ?? a.ai_draft;
              return (
                <li
                  key={a.id}
                  style={{
                    border: 'var(--atlas-border)',
                    padding: 18,
                    background: 'var(--atlas-paper)',
                  }}
                >
                  <a
                    href={`/answers/${a.slug}`}
                    style={{ fontWeight: 700, fontSize: 18, color: 'var(--atlas-ink)' }}
                  >
                    {a.question}
                  </a>
                  {content?.summary && <p style={{ margin: '8px 0' }}>{content.summary}</p>}
                  <small style={{ color: 'var(--atlas-muted)' }}>
                    Drafted with AI &middot; Reviewed by {a.expert_name}
                  </small>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}