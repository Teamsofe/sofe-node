'use client';

import { useEffect, useRef } from 'react';

export default function AdSlot({
  enabled = false,
  clientId = '',
  slotId = '',
  minHeight = 90,
  label = 'Advertisement',
}) {
  const pushedRef = useRef(false);

  const isConfigured = Boolean(
    enabled &&
    /^ca-pub-\d{10,}$/.test(String(clientId || '').trim()) &&
    /^\d{6,}$/.test(String(slotId || '').trim())
  );

  useEffect(() => {
    if (!isConfigured || pushedRef.current) return;
    try {
      pushedRef.current = true;
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (_) {}
  }, [isConfigured]);

  if (!isConfigured) return null;

  return (
    <aside
      aria-label={label}
      style={{
        margin: '1.75rem auto',
        padding: '0.75rem',
        background: 'var(--panel)',
        border: '1px solid var(--border)',
        borderRadius: '10px',
        minBlockSize: `${minHeight}px`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        contain: 'layout style',
      }}
    >
      <div
        style={{
          fontSize: '0.625rem',
          fontWeight: 700,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
          marginBottom: '0.4rem',
        }}
      >
        {label}
      </div>
      <ins
        className="adsbygoogle"
        style={{ display: 'block', width: '100%', minHeight: `${minHeight}px` }}
        data-ad-client={clientId.trim()}
        data-ad-slot={slotId.trim()}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
