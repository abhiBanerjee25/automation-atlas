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
      supabase
        .from('answers')
        .select('*')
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
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}