-- =============================================================
-- Supabase schema migrations for AI Atlas India (Automation)
-- Reference file — review before executing in Supabase SQL Editor.
-- Do NOT run blindly; check for existing duplicates first.
-- =============================================================

-- Finding #23: UNIQUE constraint on questions.normalized_key
-- Required for the upsert onConflict to work correctly.
-- Pre-check: SELECT normalized_key, count(*) FROM questions GROUP BY normalized_key HAVING count(*) > 1;
ALTER TABLE questions
  ADD CONSTRAINT questions_normalized_key_key UNIQUE (normalized_key);

-- Finding #24a: UNIQUE constraint on answers.slug
-- Prevents duplicate URLs from concurrent draft creation.
ALTER TABLE answers
  ADD CONSTRAINT answers_slug_key UNIQUE (slug);

-- Finding #24b: UNIQUE constraint on answers.review_token
-- Ensures token lookups always return at most one row.
ALTER TABLE answers
  ADD CONSTRAINT answers_review_token_key UNIQUE (review_token);

-- Finding #1: Prevent concurrent duplicate active drafts for the same question
CREATE UNIQUE INDEX IF NOT EXISTS answers_one_active_draft_per_question
  ON answers (question_id)
  WHERE question_id IS NOT NULL AND status IN ('draft', 'sent_for_review');

-- Finding #11: Enforce maximum 20 published answers atomically at DB level
CREATE OR REPLACE FUNCTION enforce_max_20_published_answers()
RETURNS TRIGGER AS $$
DECLARE
  published_count INTEGER;
BEGIN
  IF NEW.status IN ('approved', 'edited') AND (TG_OP = 'INSERT' OR OLD.status NOT IN ('approved', 'edited')) THEN
    LOCK TABLE answers IN SHARE ROW EXCLUSIVE MODE;
    SELECT count(*) INTO published_count
    FROM answers
    WHERE status IN ('approved', 'edited') AND id <> NEW.id;
    IF published_count >= 20 THEN
      RAISE EXCEPTION 'Publishing cap reached: maximum 20 published answers allowed.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_max_20_published_answers ON answers;
CREATE TRIGGER trg_enforce_max_20_published_answers
  BEFORE INSERT OR UPDATE ON answers
  FOR EACH ROW
  EXECUTE FUNCTION enforce_max_20_published_answers();

-- Finding #27: Foreign key from answers to questions
ALTER TABLE answers
  ADD CONSTRAINT answers_question_id_fkey
  FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE SET NULL;

-- Finding #28: Foreign key from social_posts to answers
ALTER TABLE social_posts
  ADD CONSTRAINT social_posts_answer_id_fkey
  FOREIGN KEY (answer_id) REFERENCES answers(id) ON DELETE CASCADE;
