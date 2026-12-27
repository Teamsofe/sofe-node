import React, { Suspense } from 'react';
import WrappedExperience from '@/components/WrappedExperience';

export async function generateMetadata({ params }) {
  const username = params?.username ? decodeURIComponent(params.username) : 'Sofian';
  return {
    title: `${username}'s 2026 Sofian Wrapped | Sofe Node`,
    description: `Explore ${username}'s verified 2026 Web3 learning streaks, Sofian Archetype, campus node impact, and challenge them for 2027 on Sofe Node.`,
  };
}

export default function PublicWrappedPage({ params }) {
  const username = params?.username ? decodeURIComponent(params.username) : 'builder';
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: '96px' }}>
          <p style={{ fontSize: '0.92rem', opacity: 0.8 }}>Loading {username}&apos;s 2026 Wrapped...</p>
        </div>
      }
    >
      <WrappedExperience usernameParam={username} isPublicView />
    </Suspense>
  );
}
