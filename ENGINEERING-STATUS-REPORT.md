# Engineering Status Report

**Project:** AI Atlas India — Automation Content Engine  
**Prepared:** 29 November 2026  
**Audience:** Project manager / engineering reviewer  
**Status:** Level 6 implementation baseline prepared; deployment and live integrations are not yet verified

## Executive summary

The application has been extended from its existing Levels 2–4 workflow toward the assignment's Level 6 scope. The code now includes Bluesky post drafting and scheduled publishing, human approval of social replies, GA4 and Search Console reporting, manual imports for the Search Console Generative AI report and crawler logs, Bluesky engagement metrics, and AI-generated editorial recommendations.

The implementation builds successfully, but it is **not yet production-verified**. The Level 5–6 database migration has not been applied, real credentials have not been configured or tested, the project has not been deployed, and live domain/analytics/Search Console/social-account requirements remain unverified. Automatic social publishing is disabled by default.

## Work completed

### Levels 1–4 review and improvements

- Reviewed the full assignment guide and first-party application files.
- Corrected Level 2 question-source attribution: questions with a source URL or source type that does not match an item collected from Hacker News or Stack Exchange are rejected instead of being assigned an unrelated fallback URL.
- Strengthened Level 3 generated-draft checks for required metadata, title/description length, diagram-step count, Article JSON-LD shape, and citations restricted to URLs supplied in the editor's verified-source notes.
- Retained the existing Level 4 email-based expert review workflow, including approve/edit/reject actions, single-use review tokens, unpublished draft gating, and before/after versions in the admin view.
- Added operator instructions for migration, local configuration, deployment, and manual checks.

### Level 5 social workflow

- Added Bluesky post drafting for expert-approved answers.
- Added editable post drafts and future scheduling.
- Added a Vercel Cron route that publishes due posts only when `ENABLE_SOCIAL_PUBLISHING=true`.
- Added ingestion of account mentions and replies, with AI-drafted responses held for human approval before sending.
- Added a control to delete stored commenter/reply data.
- Added explicit guardrails: the workflow does not automate likes, follows, reposts, or direct messages.

### Level 6 measurement and recommendations

- Added server-side Google service-account authentication for GA4 and standard Search Console reporting.
- Added manual CSV imports for Search Console Generative AI report exports and permitted CDN/hosting logs containing AI crawler user agents.
- Added Bluesky post engagement collection.
- Added a dashboard for metric snapshots and AI recommendations based on the stored data.
- Recommendations are editorial suggestions; a person decides what is written or published.

### Database and configuration

- Added `supabase-level5-6.sql`, which creates app-prefixed tables (`atlas_social_posts`, `atlas_social_replies`, `atlas_metric_snapshots`, and `atlas_recommendations`) rather than assuming the structure of existing social/analytics tables.
- Enabled RLS and withheld `anon`/`authenticated` access for those tables; server routes use the server-only Supabase secret key.
- Added Vercel Cron configuration in `vercel.json`.
- Added environment-variable placeholders to `.env.example`; no real credentials were added.
- Migrated the deprecated Next.js `middleware.ts` convention to `proxy.ts`.

## Validation performed

| Check | Result |
|---|---|
| `npm run build` | Passed; Next.js production build and TypeScript validation completed |
| `git diff --check` | Passed |
| `vercel.json` JSON parsing | Passed |
| Supabase migration execution | Not run |
| Google, Bluesky, and Gmail integration tests | Not run; no credentials configured |
| Deployment, domain, GA4 live data, and Search Console verification | Not run |
| End-to-end question-to-publication test | Not run |

No live credentials were requested, exposed, or used. The existing database was not changed by this work.

## Remaining work before launch

### Priority 1 — Database and environment

1. Review and apply `supabase-level5-6.sql` to a Supabase staging project, then confirm the four `atlas_` tables exist, have RLS enabled, and are accessible only to the server role.
2. Add the required values privately to `.env.local` for local testing and to Vercel Project Environment Variables for deployment. Never commit or share the values.
3. Give the Google service account Viewer access to the relevant GA4 and Search Console properties.
4. Configure Gmail and a Bluesky app password; verify the reviewer email and Bluesky account are the intended accounts.

### Priority 2 — End-to-end staging test

1. Collect a question from both permitted sources and manually confirm each source supports its associated question.
2. Generate a draft and fact-check provider claims, source links, checked dates, title, description, alt text, and structured data.
3. Send it to the independent expert; test edit, reject, and approval paths. Confirm rejected and unreviewed content never appears publicly.
4. Draft a Bluesky post; verify the copy and link before scheduling a test post.
5. Fetch replies/mentions, draft a response, and confirm it is not sent until a human approves it.
6. Refresh connected metrics, import a Search Console Generative AI CSV and a permitted crawler-log CSV, and verify the resulting totals.
7. Check recommendations against the source metrics; do not present low-volume observations as statistically significant.

### Priority 3 — Production launch checks

- Deploy to Vercel and verify the custom HTTPS domain, `/about.html`, `/robots.txt`, and `/sitemap.xml`.
- Confirm GA4 receives events and submit the sitemap in Search Console.
- Verify the Bluesky account's automated-account label directly in Bluesky; the app does not set or verify this profile setting.
- Confirm reviewer independence and written permission to use their real name.
- Keep `ENABLE_SOCIAL_PUBLISHING=false` until the account, cron, scheduled content, and approvals are verified. Enable it only after manager/operator sign-off.
- At the end of the assignment, use the data-deletion control for stored commenter/reply content.

## Risks and limitations

- **Operational status is unverified:** a successful build does not prove that Supabase, Google, Gmail, Bluesky, Vercel Cron, DNS, or Search Console are configured correctly.
- **Search Console Generative AI report:** this report must be exported and imported manually; the standard Search Analytics API does not provide it.
- **Crawler metrics:** these depend on allowed server/CDN logs. The app does not fabricate crawler counts and currently expects CSV input.
- **Social publication:** scheduled posts are public actions. Publishing is disabled by default and should be tested on a controlled account first.
- **External publish ambiguity:** if a provider accepts a post but the response is lost, the stored state may require manual reconciliation before retrying to avoid duplicate posts.
- **Expert and editorial claims:** the application can record a decision, but it cannot independently prove reviewer identity, independence, source accuracy, or written consent.
- **Migration validation:** no local PostgreSQL/Supabase CLI validator was available, so the SQL must be tested in staging before production.

## Suggested manager feedback / decisions

1. Approve Bluesky as the Level 5 social platform and confirm which account may publish.
2. Confirm who owns the Google service account and who will verify GA4/Search Console access.
3. Confirm the named expert, their independence, and written permission to be credited.
4. Approve the editorial and source-verification process before any answers are published.
5. Decide whether production publishing should remain disabled until a manager reviews the first scheduled post and first human-approved reply.
6. Assign an owner and date for staging validation, production deployment, sitemap submission, and final demonstration.

## Relevant implementation files

- `app/api/collect-questions/route.ts`
- `app/api/generate-draft/route.ts`
- `app/admin/Level56Dashboard.tsx`
- `app/api/admin/social/posts/route.ts`
- `app/api/admin/social/replies/route.ts`
- `app/api/cron/publish-social/route.ts`
- `app/api/admin/metrics/route.ts`
- `lib/bluesky.ts`
- `lib/google-analytics.ts`
- `supabase-level5-6.sql`
- `vercel.json`
- `README.md`
