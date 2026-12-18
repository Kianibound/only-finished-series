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

interface AdminImportPageProps {
  params: Promise<{ adminPath: string }>;
}

export default async function AdminImportPage({
  params,
}: AdminImportPageProps) {
  const { adminPath } = await params;

  if (!isAdminPath(adminPath)) {
    notFound();
  }

  return <AdminPanel adminPath={adminPath} tab="import" />;
}
