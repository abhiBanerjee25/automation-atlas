-- Level 5–6 tables. These use an app-specific prefix so they do not assume
-- the column layout of pre-existing social_posts or analytics tables.
-- Server routes access them with the server-only Supabase secret key.

CREATE TABLE IF NOT EXISTS atlas_social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'publishing', 'published', 'failed', 'cancelled')),
  scheduled_at timestamptz,
  bluesky_uri text,
  bluesky_cid text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status <> 'scheduled') OR scheduled_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS atlas_social_posts_due_idx
  ON atlas_social_posts (scheduled_at)
  WHERE status = 'scheduled';

CREATE UNIQUE INDEX IF NOT EXISTS atlas_social_posts_answer_uidx
  ON atlas_social_posts (answer_id);

CREATE TABLE IF NOT EXISTS atlas_social_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_uri text NOT NULL UNIQUE,
  author_handle text NOT NULL,
  incoming_text text NOT NULL,
  parent_uri text NOT NULL,
  parent_cid text NOT NULL,
  root_uri text NOT NULL,
  root_cid text NOT NULL,
  draft_text text,
  status text NOT NULL DEFAULT 'needs_draft'
    CHECK (status IN ('needs_draft', 'needs_approval', 'sending', 'sent', 'ignored', 'failed')),
  error text,
  response_uri text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS atlas_social_replies_review_idx
  ON atlas_social_replies (status, created_at DESC);

CREATE TABLE IF NOT EXISTS atlas_metric_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('ga4', 'gsc', 'crawlers', 'social')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  metrics jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start),
  UNIQUE (source, period_start, period_end)
);

CREATE TABLE IF NOT EXISTS atlas_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_start date NOT NULL,
  period_end date NOT NULL,
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE atlas_social_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_social_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_metric_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_recommendations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE atlas_social_posts FROM anon, authenticated;
REVOKE ALL ON TABLE atlas_social_replies FROM anon, authenticated;
REVOKE ALL ON TABLE atlas_metric_snapshots FROM anon, authenticated;
REVOKE ALL ON TABLE atlas_recommendations FROM anon, authenticated;

GRANT ALL ON TABLE atlas_social_posts TO service_role;
GRANT ALL ON TABLE atlas_social_replies TO service_role;
GRANT ALL ON TABLE atlas_metric_snapshots TO service_role;
GRANT ALL ON TABLE atlas_recommendations TO service_role;
