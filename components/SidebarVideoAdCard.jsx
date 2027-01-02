'use client';

import React, { useEffect, useRef, useState } from 'react';
import { extractYouTubeId } from '@/lib/sanitizeHtml';

export default function SidebarVideoAdCard({ videoAd }) {
  const containerRef = useRef(null);
  const iframeRef = useRef(null);
  const userMutedRef = useRef(false);
  const isPlayingRef = useRef(false);
  const fallbackTimerRef = useRef(null);
  const [activated, setActivated] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  const videoId = videoAd?.youtube_url ? extractYouTubeId(videoAd.youtube_url) : '';

  const sendCmd = (func, args = []) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch (_) {}
  };

  useEffect(() => {
    if (!videoId || typeof window === 'undefined' || !containerRef.current) return;
    const node = containerRef.current;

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

  // Listen for YouTube player state + handle browser autoplay-with-sound fallback
  useEffect(() => {
    if (!activated || typeof window === 'undefined') return;

    const onMessage = (e) => {
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (!data || !iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
        const playerState =
          data.event === 'onStateChange' ? data.info :
          data.event === 'infoDelivery' ? data.info?.playerState :
          undefined;
        if (playerState === 1) {
          isPlayingRef.current = true;
          if (fallbackTimerRef.current) {
            clearTimeout(fallbackTimerRef.current);
            fallbackTimerRef.current = null;
          }
        }
        if (data.event === 'infoDelivery' && typeof data.info?.muted === 'boolean') {
          setIsMuted(data.info.muted);
        }
      } catch (_) {}
    };

    const onFirstGesture = () => {
      if (!userMutedRef.current) {
        sendCmd('unMute');
        sendCmd('setVolume', [100]);
        sendCmd('playVideo');
        setIsMuted(false);
      }
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    window.addEventListener('touchstart', onFirstGesture, { passive: true });

    // If unmuted autoplay is blocked on cold load, fall back to muted autoplay so video still plays
    fallbackTimerRef.current = setTimeout(() => {
      if (!isPlayingRef.current && !userMutedRef.current) {
        sendCmd('mute');
        sendCmd('playVideo');
        setIsMuted(true);
      }
    }, 1100);

    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };
  }, [activated]);

  const handleToggleMute = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const nextMuted = !isMuted;
    userMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (nextMuted) {
      sendCmd('mute');
    } else {
      sendCmd('unMute');
      sendCmd('setVolume', [100]);
      sendCmd('playVideo');
    }
  };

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
          userMutedRef.current = false;
          setIsMuted(false);
          setActivated(true);
        }}
        role={activated ? undefined : 'button'}
        tabIndex={activated ? undefined : 0}
        onKeyDown={(e) => {
          if (!activated && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            userMutedRef.current = false;
            setIsMuted(false);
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
          <>
            <iframe
              ref={iframeRef}
              onLoad={() => {
                try {
                  iframeRef.current?.contentWindow?.postMessage(
                    JSON.stringify({ event: 'listening' }),
                    '*'
                  );
                } catch (_) {}
              }}
              src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=0&playsinline=1&rel=0&enablejsapi=1`}
              title={title || `${label} video`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
            />
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              title={isMuted ? 'Unmute video' : 'Mute video'}
              style={{
                position: 'absolute',
                bottom: 10,
                right: 10,
                zIndex: 12,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.32rem 0.68rem',
                borderRadius: 999,
                background: 'rgba(4, 8, 15, 0.84)',
                border: '1px solid rgba(255, 255, 255, 0.28)',
                color: '#fff',
                fontSize: '0.68rem',
                fontWeight: 700,
                cursor: 'pointer',
                backdropFilter: 'blur(8px)',
                boxShadow: '0 4px 14px rgba(0, 0, 0, 0.4)',
              }}
            >
              <i className={`fa-solid ${isMuted ? 'fa-volume-xmark' : 'fa-volume-high'}`} aria-hidden="true" />
              <span>{isMuted ? 'Unmute' : 'Mute'}</span>
            </button>
          </>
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
