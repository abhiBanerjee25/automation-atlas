import { AtpAgent } from '@atproto/api';

type ReplyRef = {
  root: { uri: string; cid: string };
  parent: { uri: string; cid: string };
};

let cachedAgent: AtpAgent | null = null;
let cachedDid: string | null = null;
let cachedAt = 0;
const SESSION_TTL_MS = 30 * 60 * 1000;

export function resetBlueskySession() {
  cachedAgent = null;
  cachedDid = null;
  cachedAt = 0;
}

export function isBlueskyAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { status?: unknown; error?: unknown; message?: unknown };
  if (err.status === 401) return true;
  const text = `${String(err.error ?? '')} ${String(err.message ?? '')}`;
  return /ExpiredToken|InvalidToken|AuthenticationRequired|AuthMissing/i.test(text);
}

export async function getBlueskyAgent(forceRefresh = false): Promise<{ agent: AtpAgent; did: string }> {
  const identifier = process.env.BSKY_IDENTIFIER;
  const password = process.env.BSKY_APP_PASSWORD;
  const service = process.env.BSKY_SERVICE_URL || 'https://bsky.social';

  if (!identifier || !password) {
    throw new Error('Missing BSKY_IDENTIFIER or BSKY_APP_PASSWORD');
  }

  const isExpired = Date.now() - cachedAt > SESSION_TTL_MS;
  if (forceRefresh || !cachedAgent || !cachedDid || !cachedAgent.hasSession || isExpired) {
    const agent = new AtpAgent({ service });
    const session = await agent.login({ identifier, password });
    cachedAgent = agent;
    cachedDid = session.data.did;
    cachedAt = Date.now();
  }

  return { agent: cachedAgent, did: cachedDid };
}

export async function publishBlueskyPost(text: string, reply?: ReplyRef) {
  const facets = [...text.matchAll(/https?:\/\/[^\s]+/g)].flatMap((match) => {
    const url = match[0].replace(/[.,!?;:)\]]+$/, '');
    if (!url || !/^https?:\/\/[^/\s]+/i.test(url)) return [];
    const start = new TextEncoder().encode(text.slice(0, match.index)).length;
    const end = start + new TextEncoder().encode(url).length;
    return [{
      index: { byteStart: start, byteEnd: end },
      features: [{ $type: 'app.bsky.richtext.facet#link' as const, uri: url }],
    }];
  });

  const payload = {
    text,
    ...(facets.length > 0 ? { facets } : {}),
    ...(reply ? { reply } : {}),
  };

  try {
    const { agent } = await getBlueskyAgent();
    return await agent.post(payload);
  } catch (error) {
    if (!isBlueskyAuthError(error)) throw error;
    resetBlueskySession();
    const { agent } = await getBlueskyAgent(true);
    return agent.post(payload);
  }
}
