import React from 'react';
import EventManageClient from '@/components/EventManageClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Event Manage Studio | Sofe Events',
  description: 'Manage guests, custom registration questions, event QR codes, blasts, and insights.',
  robots: { index: false, follow: false },
};

export default function EventManagePage({ params }) {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)' }}>
      <EventManageClient slug={params?.slug} />
    </div>
  );
}
