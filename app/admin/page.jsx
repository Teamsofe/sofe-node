import AdminRedirect from '@/components/AdminRedirect';

export const metadata = {
  title: 'Admin Console',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminRedirect />;
}
