import type { Metadata } from 'next';
import { isAdminAuthenticated } from '@/lib/auth';
import AdminDashboard from './AdminDashboard';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin | AI Atlas India',
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const authed = await isAdminAuthenticated();
  return <AdminDashboard initialAuthed={authed} />;
}