import { AtpAgent, RichText } from '@atproto/api';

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

async function postWithRichText(agent: AtpAgent, text: string, reply?: ReplyRef) {
  const rt = new RichText({ text });
  await rt.detectFacets(agent);

  return agent.post({
    text: rt.text,
    ...(rt.facets?.length ? { facets: rt.facets } : {}),
    ...(reply ? { reply } : {}),
  });
}

export async function publishBlueskyPost(text: string, reply?: ReplyRef) {
  try {
    const { agent } = await getBlueskyAgent();
    return await postWithRichText(agent, text, reply);
  } catch (error) {
    if (!isBlueskyAuthError(error)) throw error;
    resetBlueskySession();
    const { agent } = await getBlueskyAgent(true);
    return postWithRichText(agent, text, reply);
  }
}
