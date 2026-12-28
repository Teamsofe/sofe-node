import AdminRedirect from '@/components/AdminRedirect';

export const metadata = {
  title: 'Admin Dashboard',
  robots: { index: false, follow: false },
};

export default function AdminDashboardPage() {
  return <AdminRedirect />;
}
