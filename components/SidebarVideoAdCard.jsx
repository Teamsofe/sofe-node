'use client';

import React from 'react';
import { extractYouTubeId } from '@/lib/sanitizeHtml';

export default function SidebarVideoAdCard({ videoAd }) {
  if (!videoAd || !videoAd.youtube_url) return null;
  const videoId = extractYouTubeId(videoAd.youtube_url);
  if (!videoId) return null;

  const label = (videoAd.label || 'Sponsored').trim();
  const title = (videoAd.title || '').trim();
  const ctaText = (videoAd.cta_text || '').trim();
  const rawCtaUrl = (videoAd.cta_url || '').trim();
  const isSafeUrl = rawCtaUrl && (/^https?:\/\//i.test(rawCtaUrl) || rawCtaUrl.startsWith('/'));

  return (
    <div
      className="editorial-rail-card sidebar-video-ad-card"
      style={{
        padding: '0.95rem',
        marginBottom: '1.15rem',
        border: '1px solid rgba(255,138,0,0.32)',
      }}
      aria-label={`${label} video spotlight`}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.4rem',
          marginBottom: '0.55rem',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.32rem',
            fontSize: '0.62rem',
            fontWeight: 800,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: 'var(--orange)',
            background: 'rgba(255,138,0,0.12)',
            border: '1px solid rgba(255,138,0,0.32)',
            padding: '0.16rem 0.52rem',
            borderRadius: 999,
          }}
        >
          <i className="fa-brands fa-youtube" aria-hidden="true" /> {label}
        </span>
      </div>

      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          borderRadius: 9,
          overflow: 'hidden',
          background: '#000',
          border: '1px solid var(--border)',
        }}
      >
        <iframe
          src={`https://www.youtube.com/embed/${videoId}`}
          title={title || `${label} video`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
        />
      </div>

      {title && (
        <div
          style={{
            fontSize: '0.84rem',
            fontWeight: 700,
            color: 'var(--white)',
            lineHeight: 1.38,
            marginTop: '0.65rem',
          }}
        >
          {title}
        </div>
      )}

      {ctaText && isSafeUrl && (
        <a
          href={rawCtaUrl}
          target={rawCtaUrl.startsWith('http') ? '_blank' : undefined}
          rel={rawCtaUrl.startsWith('http') ? 'sponsored noopener noreferrer' : undefined}
          className="btn-primary"
          style={{
            display: 'block',
            marginTop: '0.7rem',
            textAlign: 'center',
            fontSize: '0.76rem',
            fontWeight: 700,
            padding: '0.52rem 0.85rem',
            textDecoration: 'none',
          }}
        >
          {ctaText} &rarr;
        </a>
      )}
    </div>
  );
}
