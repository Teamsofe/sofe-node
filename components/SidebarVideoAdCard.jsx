'use client';

import React, { useEffect, useRef, useState } from 'react';
import { extractYouTubeId } from '@/lib/sanitizeHtml';

export default function SidebarVideoAdCard({ videoAd }) {
  const containerRef = useRef(null);
  const iframeRef = useRef(null);
  const [activated, setActivated] = useState(false);
  const [mutedAuto, setMutedAuto] = useState(true);

  const videoId = videoAd?.youtube_url ? extractYouTubeId(videoAd.youtube_url) : '';

  useEffect(() => {
    if (!videoId || typeof window === 'undefined' || !containerRef.current) return;
    const node = containerRef.current;

    const sendCmd = (func) => {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func, args: [] }),
          '*'
        );
      } catch (_) {}
    };

    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActivated(true);
            sendCmd('playVideo');
          } else {
            sendCmd('pauseVideo');
          }
        });
      },
      { threshold: 0.4 }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, [videoId]);

  if (!videoAd || !videoAd.youtube_url || !videoId) return null;

  const label = (videoAd.label || 'Sponsored').trim();
  const title = (videoAd.title || '').trim();
  const ctaText = (videoAd.cta_text || '').trim();
  const rawCtaUrl = (videoAd.cta_url || '').trim();
  const isSafeUrl = rawCtaUrl && (/^https?:\/\//i.test(rawCtaUrl) || rawCtaUrl.startsWith('/'));

  return (
    <div
      ref={containerRef}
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
        onClick={() => {
          setMutedAuto(false);
          setActivated(true);
        }}
        role={activated ? undefined : 'button'}
        tabIndex={activated ? undefined : 0}
        onKeyDown={(e) => {
          if (!activated && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setMutedAuto(false);
            setActivated(true);
          }
        }}
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          borderRadius: 9,
          overflow: 'hidden',
          background: '#0a0f1e',
          border: '1px solid var(--border)',
          cursor: activated ? 'default' : 'pointer',
        }}
      >
        {activated ? (
          <iframe
            ref={iframeRef}
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=${mutedAuto ? 1 : 0}&playsinline=1&rel=0&enablejsapi=1`}
            title={title || `${label} video`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
          />
        ) : (
          <>
            <img
              src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
              alt={title || `${label} video`}
              loading="lazy"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 58,
                height: 40,
                borderRadius: 11,
                background: 'rgba(255, 0, 0, 0.9)',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                pointerEvents: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span
                style={{
                  display: 'block',
                  marginLeft: 3,
                  borderStyle: 'solid',
                  borderWidth: '9px 0 9px 16px',
                  borderColor: 'transparent transparent transparent #fff',
                }}
              />
            </span>
          </>
        )}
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
