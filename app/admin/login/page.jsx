import AdminLoginClient from '@/components/AdminLoginClient';

export const metadata = {
  title: 'Admin Console Login',
  description: 'Staff and executive login console for Sofe Node platform.',
  robots: { index: false, follow: false },
};

export default function AdminLoginPage() {
  return <AdminLoginClient />;
}
