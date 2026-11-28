# AI Atlas India — Automation Content Engine

This Next.js application implements the assignment workflow through Level 6:

- Levels 1–4: public section, GA4 tag, sitemap, sourcing/ranking, grounded drafts, and expert review before publication.
- Level 5: scheduled Bluesky posts and human-approved replies to mentions/replies.
- Level 6: GA4 and Search Console reporting, manual imports for the Search Console Generative AI report and crawler logs, Bluesky post metrics, and AI recommendations.

## 1. Supabase setup

Keep Row Level Security enabled. The app uses the server-only `SUPABASE_SECRET_KEY`; never expose it with a `NEXT_PUBLIC_` prefix.

1. Apply the existing schema/migration steps for the `questions` and `answers` tables.
2. Run the pre-checks in `supabase-migrations.sql`; apply that file only if its constraints are not already present.
3. Run `supabase-level5-6.sql` in the Supabase SQL Editor. It creates app-prefixed tables so it does not depend on the layout of any existing `social_posts` or analytics tables.
4. Do not add public RLS policies for these internal workflow tables.

## 2. Local secrets

Copy `.env.example` to `.env.local` and fill the values locally. Never paste secrets into chat, commit them, or place them in client-side environment variables.

Required for Levels 1–4:

- `ADMIN_PASSWORD`
- `SUPABASE_URL` and `SUPABASE_SECRET_KEY`
- `GEMINI_API_KEY`
- `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `EXPERT_EMAIL`
- `NEXT_PUBLIC_SITE_URL`

Additional Level 5–6 settings:

- `BSKY_IDENTIFIER` and a Bluesky **app password** (not your account password)
- `CRON_SECRET` (a long random value) and `ENABLE_SOCIAL_PUBLISHING=false` until you are ready
- `GOOGLE_SERVICE_ACCOUNT_JSON`, `GA4_PROPERTY_ID`, and `GSC_SITE_URL`
- `NEXT_PUBLIC_BSKY_HANDLE` for the published-post link in the dashboard

Share the Google service account with the GA4 property and Search Console property as a viewer. The app does not need the Google account password.

## 3. Run locally

```powershell
npm install
npm run dev
```

Open `/admin`, sign in, and verify in order:

1. Collect and inspect questions. Confirm each source URL actually supports its question.
2. Enter checked facts and official provider URLs, generate a draft, then inspect every citation and metadata field.
3. Send the draft to the real, independent expert. Confirm the email arrives; use the reviewer link to approve, edit, or reject.
4. Confirm only approved/edited answers appear publicly and that the AI draft and expert final are both visible in the admin diff.
5. Draft a Bluesky post, inspect it, and schedule a future test. Keep `ENABLE_SOCIAL_PUBLISHING=false` until account, cron, and copy are confirmed.
6. Fetch replies/mentions, generate suggested replies, and approve a test reply manually. No reply is sent during fetch or drafting.
7. Refresh connected metrics. Import the Search Console Generative AI CSV and an allowed hosting/CDN access-log CSV using the date range controls. Then generate recommendations and check each claim against the displayed metrics.

The admin dashboard includes a control to delete stored Bluesky commenter/reply data. Use it when that data is no longer needed, including at the end of the assignment.

## 4. Deploy on Vercel

1. Import the repository into Vercel and add the environment values in Project Settings → Environment Variables. Do not deploy real credentials in this repository.
2. Set `NEXT_PUBLIC_SITE_URL` to the final HTTPS subdomain. Set `GSC_SITE_URL` to the exact Search Console property (URL-prefix or `sc-domain:` form).
3. Add the custom domain and confirm HTTPS. Check `/robots.txt`, `/sitemap.xml`, `/about.html`, the GA4 real-time report, and submit the sitemap in Search Console.
4. Confirm the Vercel Cron is installed from `vercel.json`. Vercel sends the `CRON_SECRET` as a bearer token. Keep `ENABLE_SOCIAL_PUBLISHING=false` until a reviewed post is scheduled and the Bluesky account is configured.
5. Verify the Bluesky profile's automated-account label in Bluesky itself. The application cannot set or independently verify that profile label.

Generative-AI Search Console report data is not available from the standard Search Analytics API; export and import it manually. Crawler counts likewise depend on permitted hosting/CDN logs; the app does not fabricate crawler traffic.

## Operational limitations

- The deployment, DNS, domain ownership, Search Console sitemap submission, GA4 data flow, third-party account permissions, expert consent, and real email/social delivery must be verified by the operator.
- Cron schedules are available on Vercel production deployments according to the hosting plan. Test on a private/staging project first.
- The database secret, Bluesky app password, Google service-account JSON, admin password, and cron secret must remain server-side.