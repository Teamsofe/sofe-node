'use client';

import { useEffect } from 'react';

export default function AdminRedirect() {
  useEffect(() => {
    window.location.replace('/admin-dashboard-v2.html');
  }, []);

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--black, #04080F)',
      color: 'var(--white, #EEF4FF)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '1rem',
      fontFamily: 'Poppins, system-ui, -apple-system, sans-serif',
    }}>
      <div style={{ fontSize: '2rem', color: '#FF8A00' }}>
        <i className="fa-solid fa-bolt" aria-hidden="true" />
      </div>
      <div style={{ fontSize: '0.9rem', color: 'var(--muted, rgba(200, 215, 240, 0.7))' }}>
        Loading Sofe Node Admin Console…
      </div>
    </div>
  );
}
