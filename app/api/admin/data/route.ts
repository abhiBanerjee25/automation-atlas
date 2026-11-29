import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const [qRes, aRes] = await Promise.all([
      supabase
        .from('questions')
        .select('*')
        .order('score', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(40),
      // Finding #13: Explicit column list — excludes review_token from admin payload
      supabase
        .from('answers')
        .select(
          'id, question_id, question, slug, status, ai_draft, final_version, expert_name, expert_notes, reviewed_at, published_at, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(40),
    ]);

    if (qRes.error) throw qRes.error;
    if (aRes.error) throw aRes.error;

    return NextResponse.json({
      questions: qRes.data ?? [],
      answers: aRes.data ?? [],
    });
  } catch (err) {
    console.error('[admin/data] Load failed:', err);
    return NextResponse.json({ error: 'Could not load admin data.' }, { status: 500 });
  }
}
