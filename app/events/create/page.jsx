import React, { Suspense } from 'react';
import EventCreatorClient from '@/components/EventCreatorClient';

export const metadata = {
  title: 'Host an Event & Manage Tickets | Sofe Events',
  description: 'Create free or paid Web3 & tech events with QR door check-in, low ticketing fees, and instant +5 XP attendee rewards.',
};

export default function EventCreatePage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)' }}>
      <Suspense fallback={<div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>Loading Events Studio...</div>}>
        <EventCreatorClient />
      </Suspense>
    </div>
  );
}
