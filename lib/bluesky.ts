import { AtpAgent } from '@atproto/api';

type ReplyRef = {
  root: { uri: string; cid: string };
  parent: { uri: string; cid: string };
};

let cachedAgent: AtpAgent | null = null;
let cachedDid: string | null = null;

export async function getBlueskyAgent(): Promise<{ agent: AtpAgent; did: string }> {
  const identifier = process.env.BSKY_IDENTIFIER;
  const password = process.env.BSKY_APP_PASSWORD;
  const service = process.env.BSKY_SERVICE_URL || 'https://bsky.social';

  if (!identifier || !password) {
    throw new Error('Missing BSKY_IDENTIFIER or BSKY_APP_PASSWORD');
  }

  if (!cachedAgent || !cachedDid) {
    const agent = new AtpAgent({ service });
    const session = await agent.login({ identifier, password });
    cachedAgent = agent;
    cachedDid = session.data.did;
  }

  return { agent: cachedAgent, did: cachedDid };
}

export async function publishBlueskyPost(text: string, reply?: ReplyRef) {
  const { agent } = await getBlueskyAgent();
  const facets = [...text.matchAll(/https?:\/\/[^\s]+/g)].map((match) => {
    const url = match[0].replace(/[.,!?;:]+$/, '');
    const start = new TextEncoder().encode(text.slice(0, match.index)).length;
    const end = start + new TextEncoder().encode(url).length;
    return {
      index: { byteStart: start, byteEnd: end },
      features: [{ $type: 'app.bsky.richtext.facet#link' as const, uri: url }],
    };
  });

  return agent.post({
    text,
    ...(facets.length > 0 ? { facets } : {}),
    ...(reply ? { reply } : {}),
  });
}
