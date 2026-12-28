'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { auth, onAuthStateChanged } from '@/lib/firebase';

export default function MildSignupPopup({ termWord = '' }) {
  const [authReady, setAuthReady] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [refCode, setRefCode] = useState('');

  useEffect(() => {
    let savedRef = '';
    try {
      const sp = new URLSearchParams(window.location.search);
      const qRef = (sp.get('ref') || '').trim().toUpperCase();
      if (qRef) {
        localStorage.setItem('sofe_referral_code', qRef);
        savedRef = qRef;
      } else {
        savedRef = (localStorage.getItem('sofe_referral_code') || '').trim().toUpperCase();
      }
      if (savedRef) setRefCode(savedRef);
    } catch (_) {}

    let alreadyDismissed = false;
    try {
      alreadyDismissed = sessionStorage.getItem('sofe_mild_signup_dismissed') === '1';
    } catch (_) {}

    const timer = setTimeout(() => {
      if (!alreadyDismissed) {
        setAuthReady(true);
        setIsGuest(true);
        setDismissed(false);
      }
    }, 650);

    const unsub = onAuthStateChanged(auth, (u) => {
      clearTimeout(timer);
      setIsGuest(!u);
      setAuthReady(true);
      if (u) {
        setDismissed(true);
      } else if (!alreadyDismissed) {
        setDismissed(false);
      }
    });

    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('sofe_mild_signup_dismissed', '1');
    } catch (_) {}
  };

  if (!authReady || !isGuest || dismissed) return null;

  const signupHref = refCode ? `/signup?ref=${encodeURIComponent(refCode)}` : '/signup';

  return (
    <aside
      aria-label="Join Sofe Node invitation"
      role="region"
      style={{
        position: 'fixed',
        right: '1rem',
        bottom: '1rem',
        zIndex: 70,
        width: 'min(360px, calc(100vw - 2rem))',
        background: 'var(--panel)',
        color: 'var(--white)',
        border: '1px solid rgba(255, 138, 0, 0.45)',
        borderRadius: 16,
        padding: '1rem 1.05rem',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.28)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem', marginBottom: '0.45rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.66rem',
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--orange)',
              background: 'var(--orange-dim)',
              padding: '0.2rem 0.55rem',
              borderRadius: 999,
            }}
          >
            Sofe Node Academy
          </span>
          {refCode && (
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--blue)' }}>
              Ref: {refCode}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss sign-up prompt"
          style={{
            background: 'transparent',
            border: '1px solid var(--border)',
            color: 'var(--muted)',
            width: 26,
            height: 26,
            borderRadius: 999,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '0.8rem',
            flexShrink: 0,
          }}
        >
          <i className="fa-solid fa-xmark" aria-hidden="true" />
        </button>
      </div>

      <h3 style={{ fontSize: '0.96rem', fontWeight: 800, color: 'var(--white)', margin: '0 0 0.3rem', lineHeight: 1.3 }}>
        {termWord ? `Master "${termWord}" & Earn Daily Web3 XP` : 'Learn Web3 Daily & Earn Verified XP'}
      </h3>
      <p style={{ fontSize: '0.78rem', color: 'var(--muted)', lineHeight: 1.5, margin: '0 0 0.75rem' }}>
        Create your free Sofe Node account to unlock daily crypto briefings, Word of the Day XP rewards, and accredited Web3 training.
      </p>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <Link href={signupHref} className="btn-primary" style={{ fontSize: '0.78rem', padding: '0.5rem 0.95rem' }}>
          Join Free &rarr;
        </Link>
        <Link href="/login" className="btn-outline" style={{ fontSize: '0.76rem', padding: '0.48rem 0.85rem' }}>
          Sign In
        </Link>
      </div>
    </aside>
  );
}
