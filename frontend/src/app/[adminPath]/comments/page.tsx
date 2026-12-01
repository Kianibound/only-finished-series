import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminDashboard } from '@/components/admin/admin-dashboard';
import { isAdminPath } from '@/lib/admin-path';

export const instant = false;

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

interface AdminDashboardPageProps {
  params: Promise<{ adminPath: string }>;
}

export default async function AdminDashboardPage({
  params,
}: AdminDashboardPageProps) {
  const { adminPath } = await params;

  if (!isAdminPath(adminPath)) {
    notFound();
  }

  return <AdminDashboard adminPath={adminPath} />;
}
