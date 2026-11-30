import crypto from 'node:crypto';

type ServiceAccount = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

type GoogleTokenResponse = {
  access_token: string;
  expires_in: number;
};

let cachedToken: { value: string; expiresAt: number } | null = null;

function base64Url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

function getServiceAccount(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('Missing GOOGLE_SERVICE_ACCOUNT_JSON');
  let account: Partial<ServiceAccount>;
  try {
    account = JSON.parse(raw) as ServiceAccount;
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON must be valid service-account JSON.');
  }
  const clientEmail = account.client_email;
  const privateKey = account.private_key;
  if (typeof clientEmail !== 'string' || typeof privateKey !== 'string') {
    throw new Error('Google service-account JSON must include client_email and private_key.');
  }
  return {
    client_email: clientEmail,
    private_key: privateKey.replace(/\\n/g, '\n'),
    token_uri: account.token_uri,
  };
}

async function requestGoogleToken(tokenUrl: string, params: Record<string, string>): Promise<string> {
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error_description?: string;
      error?: string;
    } | null;
    const detail = errBody?.error_description || errBody?.error || '';
    throw new Error(`Google OAuth token request failed (${response.status})${detail ? `: ${detail}` : '.'}`);
  }
  const token = (await response.json()) as GoogleTokenResponse;
  if (!token.access_token || !token.expires_in) {
    throw new Error('Google OAuth returned an invalid token response.');
  }
  cachedToken = {
    value: token.access_token,
    expiresAt: Date.now() + token.expires_in * 1000,
  };
  return token.access_token;
}

async function getGoogleAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const oauthClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const oauthClientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const oauthRefreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim();

  if (oauthClientId || oauthClientSecret || oauthRefreshToken) {
    if (!oauthClientId || !oauthClientSecret || !oauthRefreshToken) {
      throw new Error(
        'Missing GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, or GOOGLE_OAUTH_REFRESH_TOKEN.'
      );
    }
    return requestGoogleToken('https://oauth2.googleapis.com/token', {
      client_id: oauthClientId,
      client_secret: oauthClientSecret,
      refresh_token: oauthRefreshToken,
      grant_type: 'refresh_token',
    });
  }

  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()) {
    throw new Error(
      'Missing Google reporting credentials. Set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and GOOGLE_OAUTH_REFRESH_TOKEN (recommended for Viewer access) or GOOGLE_SERVICE_ACCOUNT_JSON.'
    );
  }

  const account = getServiceAccount();
  const tokenUrl = account.token_uri || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope:
        'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly',
      aud: tokenUrl,
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${payload}`;
  const signature = crypto
    .sign('RSA-SHA256', Buffer.from(unsigned), account.private_key)
    .toString('base64url');
  const assertion = `${unsigned}.${signature}`;
  return requestGoogleToken(tokenUrl, {
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });
}

async function googlePost<T>(url: string, body: unknown): Promise<T> {
  const token = await getGoogleAccessToken();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    const detail = errBody?.error?.message || '';
    throw new Error(`Google reporting request failed (${response.status})${detail ? `: ${detail}` : '.'}`);
  }
  return (await response.json()) as T;
}

function dateDaysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export async function fetchGa4Metrics() {
  const propertyId = process.env.GA4_PROPERTY_ID;
  if (!propertyId || !/^\d+$/.test(propertyId)) {
    throw new Error('GA4_PROPERTY_ID must be the numeric GA4 property ID.');
  }
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`;
  const [totals, sources] = await Promise.all([
    googlePost<{
      rows?: Array<{ metricValues?: Array<{ value?: string }> }>;
    }>(endpoint, {
      dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
      metrics: [{ name: 'activeUsers' }, { name: 'sessions' }],
    }),
    googlePost<{
      rows?: Array<{
        dimensionValues?: Array<{ value?: string }>;
        metricValues?: Array<{ value?: string }>;
      }>;
    }>(endpoint, {
      dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
      dimensions: [{ name: 'sessionSource' }, { name: 'sessionMedium' }],
      metrics: [{ name: 'sessions' }],
      limit: '1000',
    }),
  ]);

  const parseMetric = (value?: string) => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const totalValues = totals.rows?.[0]?.metricValues ?? [];
  const sourceRows = (sources.rows ?? []).map((row) => ({
    source: row.dimensionValues?.[0]?.value ?? '(not set)',
    medium: row.dimensionValues?.[1]?.value ?? '(not set)',
    sessions: parseMetric(row.metricValues?.[0]?.value),
  }));
  const aiSources = /chatgpt|openai|perplexity|gemini|copilot|claude/i;

  return {
    humanVisitors: parseMetric(totalValues[0]?.value),
    sessions: parseMetric(totalValues[1]?.value),
    aiReferralSessions: sourceRows
      .filter((row) => aiSources.test(row.source) || aiSources.test(row.medium))
      .reduce((sum, row) => sum + row.sessions, 0),
    sourceSessions: sourceRows,
  };
}

export async function fetchSearchConsoleMetrics(siteUrl: string) {
  const startDate = dateDaysAgo(28);
  const endDate = dateDaysAgo(1);
  const endpoint = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;

  type SearchRow = {
    keys?: string[];
    clicks?: number;
    impressions?: number;
    ctr?: number;
    position?: number;
  };

  const [totalsReport, queryReport, pageReport] = await Promise.all([
    googlePost<{ rows?: SearchRow[] }>(endpoint, {
      startDate,
      endDate,
      rowLimit: 1,
      type: 'web',
    }),
    googlePost<{ rows?: SearchRow[] }>(endpoint, {
      startDate,
      endDate,
      dimensions: ['query'],
      rowLimit: 1000,
      type: 'web',
    }),
    googlePost<{ rows?: SearchRow[] }>(endpoint, {
      startDate,
      endDate,
      dimensions: ['page'],
      rowLimit: 50,
      type: 'web',
    }),
  ]);

  const queryRows = queryReport.rows ?? [];
  const pageRows = pageReport.rows ?? [];
  const totalRow = totalsReport.rows?.[0];

  return {
    apiPeriod: { startDate, endDate },
    clicks: totalRow?.clicks ?? queryRows.reduce((sum, row) => sum + (row.clicks ?? 0), 0),
    impressions:
      totalRow?.impressions ?? queryRows.reduce((sum, row) => sum + (row.impressions ?? 0), 0),
    queryRows: queryRows.slice(0, 100),
    pageRows: pageRows.slice(0, 50),
    note: 'Generative AI Search Console report data must be imported separately from its manual export.',
  };
}

export function getMetricsPeriod() {
  return { start: dateDaysAgo(28), end: dateDaysAgo(0) };
}
