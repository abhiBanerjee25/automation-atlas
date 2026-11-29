'use client';

import { useEffect, useState } from 'react';

type Answer = {
  id: string;
  question: string;
  slug: string;
  status: string;
};

type SocialPost = {
  id: string;
  answer_id: string;
  body: string;
  status: string;
  scheduled_at: string | null;
  bluesky_uri: string | null;
  error: string | null;
};

type SocialReply = {
  id: string;
  author_handle: string;
  incoming_text: string;
  draft_text: string | null;
  status: string;
  created_at: string;
  error: string | null;
};

type Snapshot = {
  id: string;
  source: string;
  period_start: string;
  period_end: string;
  metrics: Record<string, unknown>;
  imported_at: string;
};

type Recommendation = {
  id: string;
  body: Array<{ audience_signal: string; next_post: string; rationale: string }>;
  created_at: string;
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < csv.length; i++) {
    const character = csv[i];
    if (character === '"' && quoted && csv[i + 1] === '"') {
      field += '"';
      i++;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && csv[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

function csvHeaderIndex(headers: string[], candidates: string[]): number {
  return headers.findIndex((header) =>
    candidates.includes(header.toLowerCase().replace(/[^a-z0-9]/g, ''))
  );
}

function defaultScheduleTime(): string {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getMinutes() % 5, 0, 0);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function summarizeMetrics(snapshot: Snapshot): string {
  const metrics = snapshot.metrics;
  const number = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';
  if (snapshot.source === 'ga4') {
    return `GA4 active users (visitor proxy): ${number(metrics.humanVisitors)}; AI referral sessions: ${number(metrics.aiReferralSessions)}; sessions: ${number(metrics.sessions)}.`;
  }
  if (snapshot.source === 'gsc') {
    const manual =
      metrics.manualReport && typeof metrics.manualReport === 'object'
        ? (metrics.manualReport as Record<string, unknown>)
        : null;
    const parts = [`Search impressions: ${number(metrics.impressions)}; clicks: ${number(metrics.clicks)}.`];
    if (manual) {
      parts.push(
        `Manual CSV (${String(manual.report ?? 'Search Console')}): ${number(manual.impressions)} impressions, ${number(manual.clicks)} clicks.`
      );
    }
    return parts.join(' ');
  }
  if (snapshot.source === 'crawlers') {
    return `AI crawler hits: ${number(metrics.botHits)} of ${number(metrics.totalRequests)} imported requests.`;
  }
  const totals =
    metrics.totals && typeof metrics.totals === 'object'
      ? (metrics.totals as Record<string, unknown>)
      : {};
  return `Bluesky engagement: ${number(totals.likes)} likes, ${number(totals.reposts)} reposts, ${number(totals.replies)} replies, ${number(totals.quotes)} quotes.`;
}

export default function Level56Dashboard({
  answers,
  onRefreshAnswers,
}: {
  answers: Answer[];
  onRefreshAnswers?: () => Promise<void>;
}) {
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [replies, setReplies] = useState<SocialReply[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [scheduleAt, setScheduleAt] = useState(defaultScheduleTime);
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    const [social, replyData, metrics] = await Promise.all([
      requestJson<{ posts: SocialPost[] }>('/api/admin/social/posts'),
      requestJson<{ replies: SocialReply[] }>('/api/admin/social/replies'),
      requestJson<{ snapshots: Snapshot[]; recommendations: Recommendation[] }>(
        '/api/admin/metrics'
      ),
    ]);
    setPosts(social.posts ?? []);
    setReplies(replyData.replies ?? []);
    setSnapshots(metrics.snapshots ?? []);
    setRecommendations(metrics.recommendations ?? []);
  }

  useEffect(() => {
    void load().catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : 'Could not load Level 5–6 data.');
    });
  }, []);

  async function runAction(action: () => Promise<string>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setMessage(await action());
      await Promise.all([load(), onRefreshAnswers ? onRefreshAnswers() : Promise.resolve()]);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'The action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function createPost(answerId: string) {
    await runAction(async () => {
      await requestJson('/api/admin/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'draft', answer_id: answerId }),
      });
      return 'Social post draft created. Review and schedule it below.';
    });
  }

  async function schedulePost(postId: string, postText: string) {
    await runAction(async () => {
      await requestJson('/api/admin/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'schedule',
          post_id: postId,
          post_text: postText,
          scheduled_at: new Date(scheduleAt).toISOString(),
        }),
      });
      return 'Post scheduled. Automatic publishing stays disabled until ENABLE_SOCIAL_PUBLISHING=true.';
    });
  }

  async function processReplies(action: 'sync' | 'draft') {
    await runAction(async () => {
      const result = await requestJson<{ saved?: number; skipped?: number; drafted?: number }>(
        '/api/admin/social/replies',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        }
      );
      return action === 'sync'
        ? `Fetched replies and mentions: saved ${result.saved ?? 0}, skipped ${result.skipped ?? 0}.`
        : `Created ${result.drafted ?? 0} reply draft(s). None were sent.`;
    });
  }

  async function decideReply(replyId: string, draftText: string, action: 'approve' | 'ignore') {
    await runAction(async () => {
      await requestJson('/api/admin/social/replies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reply_id: replyId, draft_text: draftText }),
      });
      return action === 'approve' ? 'Human-approved reply sent.' : 'Reply marked as ignored.';
    });
  }

  async function refreshMetrics() {
    await runAction(async () => {
      const result = await requestJson<{ updated: string[]; failures: string[] }>(
        '/api/admin/metrics',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'refresh' }),
        }
      );
      const details = [
        result.updated.length ? `Updated: ${result.updated.join(', ')}.` : '',
        result.failures.length ? `Needs setup: ${result.failures.join(' | ')}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return details || 'Metrics updated.';
    });
  }

  async function generateRecommendations() {
    await runAction(async () => {
      await requestJson('/api/admin/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'recommend' }),
      });
      return 'Recommendations generated from the available metric snapshots.';
    });
  }

  async function importCsv(file: File, source: 'gsc' | 'crawlers') {
    if (!periodStart || !periodEnd || periodStart > periodEnd) {
      setError('Choose a valid report start and end date first.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('CSV file exceeds the 25 MB browser import limit. Pre-filter the export first.');
      return;
    }
    const rows = parseCsv(await file.text());
    if (rows.length < 2) {
      setError('The CSV must include a header row and at least one data row.');
      return;
    }
    const headers = rows[0].map((header) => header.trim().replace(/^\uFEFF/, ''));
    let metrics: Record<string, unknown>;

    if (source === 'gsc') {
      const impressionsIndex = csvHeaderIndex(headers, ['impressions']);
      const clicksIndex = csvHeaderIndex(headers, ['clicks']);
      if (impressionsIndex < 0) {
        setError('Could not find an Impressions column in that Search Console CSV.');
        return;
      }
      const dataRows = rows.slice(1);
      metrics = {
        report: 'Search Console manual export',
        impressions: dataRows.reduce(
          (sum, row) => sum + (Number(row[impressionsIndex]?.replace(/,/g, '')) || 0),
          0
        ),
        clicks:
          clicksIndex < 0
            ? null
            : dataRows.reduce(
                (sum, row) => sum + (Number(row[clicksIndex]?.replace(/,/g, '')) || 0),
                0
              ),
        rows: dataRows.length,
      };
    } else {
      const userAgentIndex = csvHeaderIndex(headers, [
        'useragent',
        'csuseragent',
        'httpuseragent',
        'requestuseragent',
        'clientuseragent',
        'agent',
        'ua',
      ]);
      if (userAgentIndex < 0) {
        setError('Could not find a User-Agent column in the server/CDN log CSV.');
        return;
      }
      const botNames = [
        'GPTBot',
        'OAI-SearchBot',
        'ChatGPT-User',
        'ClaudeBot',
        'Claude-User',
        'Claude-SearchBot',
        'PerplexityBot',
        'Perplexity-User',
        'Google-Extended',
      ];
      const counts: Record<string, number> = Object.fromEntries(
        [...botNames, 'Other AI crawler'].map((name) => [name, 0])
      );
      let botHits = 0;
      for (const row of rows.slice(1)) {
        const userAgent = row[userAgentIndex] ?? '';
        const botName = botNames.find((name) => userAgent.toLowerCase().includes(name.toLowerCase()));
        if (botName) {
          counts[botName]++;
          botHits++;
        } else if (/\b(bot|crawler|spider)\b/i.test(userAgent) && /openai|anthropic|perplexity/i.test(userAgent)) {
          counts['Other AI crawler']++;
          botHits++;
        }
      }
      metrics = { totalRequests: rows.length - 1, botHits, byBot: counts };
    }

    await runAction(async () => {
      await requestJson('/api/admin/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import',
          source,
          period_start: periodStart,
          period_end: periodEnd,
          metrics,
        }),
      });
      return `${source === 'gsc' ? 'Search Console' : 'Crawler-log'} report imported.`;
    });
  }

  async function deleteReplyData() {
    if (!window.confirm('Delete stored Bluesky reply text and author handles? This cannot be undone.')) {
      return;
    }
    await runAction(async () => {
      await requestJson('/api/admin/social/replies', { method: 'DELETE' });
      return 'Stored reply and commenter data deleted.';
    });
  }

  return (
    <section className="atlas-container" style={{ display: 'grid', gap: 24 }}>
      <div>
        <p className="label">Private Workflow · Level 5 &amp; 6</p>
        <h2 style={{ font: 'var(--atlas-h2)', margin: 0 }}>Social, measurement &amp; next steps</h2>
        <p style={{ maxWidth: 720 }}>
          Posts are scheduled only after your review. Replies are never sent until you approve them.
          Import Search Console generative-AI exports and hosting logs here.
        </p>
      </div>

      {message && <p className="notice" role="status">{message}</p>}
      {error && <p className="notice" role="alert" style={{ borderLeftColor: '#b91c1c' }}>{error}</p>}

      <section style={{ border: 'var(--atlas-border)', padding: 20 }}>
        <h3>Level 5 — Social publishing</h3>
        <p>AI drafts are not published until you schedule them. The Vercel cron publishes only when explicitly enabled.</p>
        {answers
          .filter((answer) => answer.status === 'approved' || answer.status === 'edited')
          .map((answer) => (
            <div key={answer.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, margin: '10px 0' }}>
              <span>{answer.question}</span>
              {posts.some((post) => post.answer_id === answer.id) ? (
                <span>Post already exists</span>
              ) : (
                <button disabled={busy} onClick={() => void createPost(answer.id)}>Draft Bluesky post</button>
              )}
            </div>
          ))}
        <label style={{ display: 'block', margin: '16px 0' }}>
          Schedule time:{' '}
          <input type="datetime-local" value={scheduleAt} onChange={(event) => setScheduleAt(event.target.value)} />
        </label>
        {posts.map((post) => (
          <SocialPostRow
            key={post.id}
            post={post}
            disabled={busy}
            onSchedule={schedulePost}
          />
        ))}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 16 }}>
          <button disabled={busy} onClick={() => void processReplies('sync')}>Fetch replies &amp; mentions</button>
          <button disabled={busy} onClick={() => void processReplies('draft')}>Draft suggested replies</button>
          <button disabled={busy} onClick={() => void deleteReplyData()}>Delete stored commenter data</button>
        </div>
        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          {replies.map((reply) => (
            <ReplyReview key={reply.id} reply={reply} disabled={busy} onDecision={decideReply} />
          ))}
        </div>
      </section>

      <section style={{ border: 'var(--atlas-border)', padding: 20 }}>
        <h3>Level 6 — Measurement</h3>
        <p>Refresh GA4, standard Search Console and Bluesky metrics for the last 28 days. The date range below applies to manual imports. Generative-AI Search Console reports and AI-crawler logs are imported from permitted exports.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
          <label>Report start <input type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} /></label>
          <label>Report end <input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} /></label>
          <button disabled={busy} onClick={() => void refreshMetrics()}>Refresh connected metrics</button>
          <label>
            Import GSC CSV
            <input type="file" accept=".csv,text/csv" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importCsv(file, 'gsc');
              event.target.value = '';
            }} />
          </label>
          <label>
            Import crawler-log CSV
            <input type="file" accept=".csv,text/csv" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importCsv(file, 'crawlers');
              event.target.value = '';
            }} />
          </label>
          <button disabled={busy || snapshots.length === 0} onClick={() => void generateRecommendations()}>
            Suggest what to post next
          </button>
        </div>
        <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
          {snapshots.map((snapshot) => (
            <details key={snapshot.id}>
              <summary>{snapshot.source.toUpperCase()} · {snapshot.period_start} to {snapshot.period_end} · imported {new Date(snapshot.imported_at).toLocaleString()}</summary>
              <p>{summarizeMetrics(snapshot)}</p>
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(snapshot.metrics, null, 2)}</pre>
            </details>
          ))}
        </div>
        <h4>AI recommendations (human decides)</h4>
        {recommendations.map((recommendation) => (
          <div key={recommendation.id} style={{ borderTop: '1px solid var(--atlas-rule)', padding: 12 }}>
            <small>{new Date(recommendation.created_at).toLocaleString()}</small>
            {(Array.isArray(recommendation.body) ? recommendation.body : []).map((item, index) => (
              <article key={`${recommendation.id}-${index}`}>
                <p><strong>Audience signal:</strong> {item.audience_signal}</p>
                <p><strong>Topic to consider:</strong> {item.next_post}</p>
                <p><strong>Why:</strong> {item.rationale}</p>
              </article>
            ))}
          </div>
        ))}
      </section>
    </section>
  );
}

function SocialPostRow({
  post,
  disabled,
  onSchedule,
}: {
  post: SocialPost;
  disabled: boolean;
  onSchedule: (postId: string, postText: string) => Promise<void>;
}) {
  const [body, setBody] = useState(post.body);

  useEffect(() => {
    setBody(post.body);
  }, [post.body]);

  const canEdit = post.status === 'draft' || post.status === 'scheduled' || post.status === 'failed';

  return (
    <div style={{ borderTop: '1px solid var(--atlas-rule)', padding: '12px 0' }}>
      <textarea
        aria-label="Bluesky post text"
        rows={3}
        maxLength={280}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        style={{ display: 'block', width: '100%', marginBottom: 8 }}
        disabled={!canEdit}
      />
      <span>
        Status: {post.status}
        {post.scheduled_at ? ` · Scheduled for ${new Date(post.scheduled_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : ''}
        {post.error ? ` · ${post.error}` : ''}
      </span>{' '}
      {canEdit && (
        <button disabled={disabled || !body.trim()} onClick={() => void onSchedule(post.id, body)}>
          {post.status === 'draft' ? 'Schedule' : post.status === 'failed' ? 'Retry schedule' : 'Update schedule'}
        </button>
      )}{' '}
      {post.bluesky_uri && (
        <a
          href={`https://bsky.app/profile/${process.env.NEXT_PUBLIC_BSKY_HANDLE || 'aiatlas-automation.bsky.social'}/post/${post.bluesky_uri.split('/').pop()}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open post
        </a>
      )}
    </div>
  );
}

function ReplyReview({
  reply,
  disabled,
  onDecision,
}: {
  reply: SocialReply;
  disabled: boolean;
  onDecision: (id: string, text: string, action: 'approve' | 'ignore') => Promise<void>;
}) {
  const [text, setText] = useState(reply.draft_text ?? '');

  useEffect(() => {
    setText(reply.draft_text ?? '');
  }, [reply.draft_text]);

  const canDecide = reply.status === 'needs_approval' || reply.status === 'failed';

  return (
    <article style={{ border: '1px solid var(--atlas-rule)', padding: 12 }}>
      <p><strong>@{reply.author_handle}</strong> · {reply.status}</p>
      <p>{reply.incoming_text}</p>
      {canDecide && (
        <>
          <textarea rows={3} maxLength={280} value={text} onChange={(event) => setText(event.target.value)} style={{ width: '100%' }} />
          <button disabled={disabled || !text.trim()} onClick={() => void onDecision(reply.id, text, 'approve')}>
            {reply.status === 'failed' ? 'Retry & send' : 'Approve & send'}
          </button>{' '}
          <button disabled={disabled} onClick={() => void onDecision(reply.id, text, 'ignore')}>Ignore</button>
        </>
      )}
      {reply.error && <p role="alert">{reply.error}</p>}
    </article>
  );
}
