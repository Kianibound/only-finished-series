import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminPanel } from '@/components/admin/admin-panel';
import { isAdminPath } from '@/lib/admin-path';

export const instant = false;

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

interface AdminSuggestionsPageProps {
  params: Promise<{ adminPath: string }>;
}

export default async function AdminSuggestionsPage({
  params,
}: AdminSuggestionsPageProps) {
  const { adminPath } = await params;

  if (!isAdminPath(adminPath)) {
    notFound();
  }

  return <AdminPanel adminPath={adminPath} tab="suggestions" />;
}
