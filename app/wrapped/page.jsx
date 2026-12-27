import React, { Suspense } from 'react';
import WrappedExperience from '@/components/WrappedExperience';

export const metadata = {
  title: '2026 Sofian Wrapped | Sofe Node',
  description:
    'Unbox your 2026 Sofe Node year in review — XP streaks, peak builder hours, quiz accuracy, campus node rank, and shareable story flex cards.',
};

export default function WrappedPage() {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: '96px' }}>
          <p style={{ fontSize: '0.92rem', opacity: 0.8 }}>Loading 2026 Sofian Wrapped...</p>
        </div>
      }
    >
      <WrappedExperience isPublicView={false} />
    </Suspense>
  );
}
