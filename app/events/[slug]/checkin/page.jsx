import React from 'react';
import EventCheckinClient from '@/components/EventCheckinClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Door QR Check-In Scanner | Sofe Events',
  description: 'Scan attendee QR passes, approve pending transfers, award +5 XP, and export guest lists.',
  robots: { index: false, follow: false },
};

export default function EventCheckinPage({ params }) {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)' }}>
      <EventCheckinClient slug={params?.slug} />
    </div>
  );
}
