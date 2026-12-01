import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import AnswerExperimentLayout from '@/components/AnswerExperimentLayout';
import WorkflowDiagram from '@/components/WorkflowDiagram';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

type SourceItem = {
  label: string;
  url: string;
  checked_date: string;
};

type AnswerContent = {
  page_title?: string;
  meta_description?: string;
  image_alt_text?: string;
  diagram_steps?: string[];
  summary?: string;
  body_markdown?: string;
  sources?: SourceItem[];
  json_ld?: Record<string, unknown>;
};

const getPublishedAnswer = cache(async (slug: string) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('answers')
      .select('*')
      .eq('slug', slug)
      .in('status', ['approved', 'edited'])
      .maybeSingle();
    if (error) {
      console.error('[answers/[slug]] Query failed:', error);
      return null;
    }
    return data;
  } catch (err) {
    console.error('[answers/[slug]] Unexpected error:', err);
    return null;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const row = await getPublishedAnswer(slug);
  if (!row) {
    return { title: 'Answer Not Found | AI Atlas India' };
  }
  const content = (row.final_version ?? row.ai_draft ?? {}) as AnswerContent;
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://automation.aiatlasindia.com').replace(/\/+$/, '');
  return {
    title: content.page_title || `${row.question} | AI Atlas India`,
    description: content.meta_description || content.summary || '',
    alternates: {
      canonical: `${base}/answers/${slug}`,
    },
  };
}

export default async function AnswerPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const row = await getPublishedAnswer(slug);

  if (!row) {
    notFound();
  }

  const content = (row.final_version ?? row.ai_draft ?? {}) as AnswerContent;
  const altText =
    content.image_alt_text || `Workflow diagram for ${row.question}`;
  const safeJsonLd = JSON.stringify(
    content.json_ld ?? {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: content.page_title || row.question,
      description: content.meta_description || content.summary || '',
    }
  ).replace(/</g, '\\u003c');

  return (
    <article className="atlas-container" style={{ maxWidth: 820 }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />

      <p className="label">AI Atlas India · Automation · Expert-Reviewed Answer</p>
      <h1 style={{ font: 'var(--atlas-h2)', marginTop: 0 }}>{row.question}</h1>

      <p
        style={{
          font: 'var(--atlas-small)',
          color: 'var(--atlas-muted)',
          borderBottom: '1px solid var(--atlas-rule)',
          paddingBottom: 12,
        }}
      >
        Drafted with AI · Reviewed by <strong>{row.expert_name || 'Independent Reviewer'}</strong>
        {row.reviewed_at
          ? ` on ${new Date(row.reviewed_at).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })}`
          : ''}
      </p>

      {content.summary && (
        <p style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.5 }}>{content.summary}</p>
      )}

      <AnswerExperimentLayout
        slug={slug}
        diagram={<WorkflowDiagram altText={altText} steps={content.diagram_steps} />}
        body={
          <div style={{ lineHeight: 1.65 }}>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {content.body_markdown || ''}
            </ReactMarkdown>
          </div>
        }
      />

      {row.expert_notes && (
        <div
          style={{
            marginTop: 24,
            border: 'var(--atlas-border)',
            borderLeft: '6px solid var(--atlas-section)',
            padding: 16,
            background: 'var(--atlas-sea)',
          }}
        >
          <strong>Reviewer Note ({row.expert_name || 'Independent Reviewer'}):</strong>
          <p style={{ margin: '6px 0 0' }}>{row.expert_notes}</p>
        </div>
      )}

      {Array.isArray(content.sources) && content.sources.length > 0 && (
        <section style={{ marginTop: 28 }}>
          <h2 style={{ font: 'var(--atlas-h3)', marginBottom: 8 }}>Sources &amp; Dates Checked</h2>
          <ul style={{ paddingLeft: 20 }}>
            {content.sources.map((src, idx) => {
              const isSafeHref = typeof src.url === 'string' && /^https?:\/\//i.test(src.url);
              return (
                <li key={`${src.url}-${idx}`} style={{ marginBottom: 6 }}>
                  {isSafeHref ? (
                    <a href={src.url} target="_blank" rel="noopener noreferrer">
                      {src.label || src.url}
                    </a>
                  ) : (
                    <span>{src.label || src.url}</span>
                  )}{' '}
                  <small style={{ color: 'var(--atlas-muted)' }}>
                    (Checked: {src.checked_date})
                  </small>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </article>
  );
}