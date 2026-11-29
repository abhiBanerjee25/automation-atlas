import { NextResponse } from 'next/server';
import { verifyBearerSecret } from '@/lib/auth';
import { publishBlueskyPost } from '@/lib/bluesky';
import { getSupabaseAdmin } from '@/lib/supabase';

export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !verifyBearerSecret(req, secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (process.env.ENABLE_SOCIAL_PUBLISHING !== 'true') {
    return NextResponse.json({ skipped: true, reason: 'Social publishing is disabled.' });
  }

  try {
    const supabase = getSupabaseAdmin();
    const staleCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { error: recoverError } = await supabase
      .from('atlas_social_posts')
      .update({
        status: 'failed',
        error: 'Previous publishing attempt timed out or did not complete. Check Bluesky before retrying.',
        updated_at: new Date().toISOString(),
      })
      .eq('status', 'publishing')
      .lt('updated_at', staleCutoff);
    if (recoverError) throw recoverError;

    const { data: duePosts, error } = await supabase
      .from('atlas_social_posts')
      .select('id, answer_id, body')
      .eq('status', 'scheduled')
      .lte('scheduled_at', new Date().toISOString())
      .order('scheduled_at', { ascending: true })
      .limit(5);
    if (error) throw error;

    const outcomes: Array<{ id: string; status: string }> = [];
    for (const due of duePosts ?? []) {
      const { data: claim, error: claimError } = await supabase
        .from('atlas_social_posts')
        .update({ status: 'publishing', updated_at: new Date().toISOString() })
        .eq('id', due.id)
        .eq('status', 'scheduled')
        .select('id')
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claim) continue;

      const { data: answer, error: answerError } = await supabase
        .from('answers')
        .select('id')
        .eq('id', due.answer_id)
        .in('status', ['approved', 'edited'])
        .maybeSingle();
      if (answerError) throw answerError;
      if (!answer) {
        const { error: cancelError } = await supabase
          .from('atlas_social_posts')
          .update({
            status: 'cancelled',
            error: 'The linked answer is no longer published.',
            updated_at: new Date().toISOString(),
          })
          .eq('id', due.id)
          .eq('status', 'publishing');
        if (cancelError) throw cancelError;
        outcomes.push({ id: due.id, status: 'cancelled' });
        continue;
      }

      let published: Awaited<ReturnType<typeof publishBlueskyPost>>;
      try {
        published = await publishBlueskyPost(due.body);
      } catch (publishError) {
        console.error(`[publish-social] Post ${due.id} failed:`, publishError);
        const message =
          publishError instanceof Error ? publishError.message.slice(0, 1000) : 'Unknown error';
        const { error: failureError } = await supabase
          .from('atlas_social_posts')
          .update({
            status: 'failed',
            error: message,
            updated_at: new Date().toISOString(),
          })
          .eq('id', due.id)
          .eq('status', 'publishing');
        if (failureError) throw failureError;
        outcomes.push({ id: due.id, status: 'failed' });
        continue;
      }

      const { error: saveError } = await supabase
        .from('atlas_social_posts')
        .update({
          status: 'published',
          bluesky_uri: published.uri,
          bluesky_cid: published.cid,
          error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', due.id)
        .eq('status', 'publishing');
      if (saveError) throw saveError;
      outcomes.push({ id: due.id, status: 'published' });
    }

    return NextResponse.json({ processed: outcomes.length, outcomes });
  } catch (error) {
    console.error('[publish-social] Cron failed:', error);
    return NextResponse.json({ error: 'Scheduled publishing failed.' }, { status: 500 });
  }
}
