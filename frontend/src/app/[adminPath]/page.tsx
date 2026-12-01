import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminLogin } from '@/components/admin/admin-login';
import { isAdminPath } from '@/lib/admin-path';

export const instant = false;

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

interface AdminSecretPageProps {
  params: Promise<{ adminPath: string }>;
}

export default async function AdminSecretPage({
  params,
}: AdminSecretPageProps) {
  const { adminPath } = await params;

  if (!isAdminPath(adminPath)) {
    notFound();
  }

  return <AdminLogin adminPath={adminPath} />;
}
