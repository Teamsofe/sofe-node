'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const HOUSE_SPOTLIGHTS = [
  {
    badge: 'Sofe Node Academy',
    title: 'Master Blockchain & Smart Contracts Across Structured Cohorts',
    desc: 'Build job-ready Web3 fluency from foundational wallet hygiene to smart contract architecture with verified certificates.',
    ctaLabel: 'Explore Sofe Node Academy',
    href: '/academy',
  },
  {
    badge: 'Sofe Node Bounties',
    title: 'Turn Verified Web3 Skills Into Protocol Bounties & Portfolio Proof',
    desc: 'Complete foundational training to unlock scoped partner tasks, regional fellowships, and verified contributor history.',
    ctaLabel: 'Browse Open Bounties',
    href: '/bounties',
  },
  {
    badge: 'Sofe Node Ecosystem',
    title: 'Learn With Campus Chapters & African Builders Nationwide',
    desc: 'Connect with peers across FUTO, UNILAG, OAU, ABU, and regional builder meetups powered by Sofe Node.',
    ctaLabel: 'View Campus Network',
    href: '/ecosystem',
  },
  {
    badge: 'Sofe Node Rewards',
    title: 'Daily Streaks, Verified XP & Course Completion Tuition Credits',
    desc: 'Keep your WAT learning streak active, climb the leaderboard, and unlock tuition vouchers when finishing courses on time.',
    ctaLabel: 'Browse All Courses',
    href: '/courses',
  },
];

export default function RewardedAdPlayer({
  durationSec = 30,
  externalAdsEnabled = false,
  adUnitPath = '',
  title = 'Sofe Node & Academy Spotlight',
  onComplete,
  onCancel,
}) {
  const safeDuration = Math.min(60, Math.max(30, Number(durationSec) || 30));
  const [phase, setPhase] = useState('init'); // init | gam | countdown | done
  const [secondsLeft, setSecondsLeft] = useState(safeDuration);
  const [slideIdx, setSlideIdx] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Loading Sofe Node spotlight…');
  const completedRef = useRef(false);

  const startCountdownFallback = (msg) => {
    setPhase('countdown');
    setStatusMsg(msg);
  };

  useEffect(() => {
    setSecondsLeft(safeDuration);
  }, [safeDuration]);

  useEffect(() => {
    const unit = String(adUnitPath || '').trim();
    if (!externalAdsEnabled || !unit || !unit.startsWith('/')) {
      startCountdownFallback(`Sofe Node & Sofe Node Academy Spotlight (${safeDuration}s) — zero third-party ads loaded.`);
      return;
    }

    let cancelled = false;
    let fillTimer;

    function bootGamRewarded() {
      if (cancelled || !window.googletag) return;
      window.googletag.cmd = window.googletag.cmd || [];
      window.googletag.cmd.push(() => {
        if (cancelled) return;
        const slot = window.googletag.defineOutOfPageSlot(
          unit,
          window.googletag.enums.OutOfPageFormat.REWARDED
        );
        if (!slot) {
          startCountdownFallback(`Rewarded slot unavailable — running ${safeDuration}s Sofe Node Spotlight.`);
          return;
        }
        slot.addService(window.googletag.pubads());

        const onReady = (evt) => {
          if (evt.slot !== slot || cancelled) return;
          clearTimeout(fillTimer);
          setPhase('gam');
          setStatusMsg('Sponsored rewarded video ready…');
          try {
            evt.makeRewardedVisible();
          } catch (_) {
            startCountdownFallback(`Running ${safeDuration}s Sofe Node Spotlight.`);
          }
        };

        const onGranted = (evt) => {
          if (evt.slot !== slot || cancelled || completedRef.current) return;
          completedRef.current = true;
          setPhase('done');
          window.googletag.destroySlots([slot]);
          onComplete?.({ rewardAdCompleted: true, rewardProvider: 'gam_rewarded' });
        };

        const onClosed = (evt) => {
          if (evt.slot !== slot || cancelled || completedRef.current) return;
          window.googletag.destroySlots([slot]);
          setStatusMsg('Ad closed early before reward was granted. Complete the full ad to earn XP.');
          onCancel?.();
        };

        window.googletag.pubads().addEventListener('rewardedSlotReady', onReady);
        window.googletag.pubads().addEventListener('rewardedSlotGranted', onGranted);
        window.googletag.pubads().addEventListener('rewardedSlotClosed', onClosed);
        window.googletag.enableServices();
        window.googletag.display(slot);

        fillTimer = setTimeout(() => {
          if (!cancelled && phase === 'init') {
            startCountdownFallback(`Ad inventory unfilled — running ${safeDuration}s Sofe Node Spotlight.`);
          }
        }, 4000);
      });
    }

    if (!window.googletag) {
      const existing = document.getElementById('sofe-gpt-script');
      if (!existing) {
        const s = document.createElement('script');
        s.id = 'sofe-gpt-script';
        s.async = true;
        s.src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
        s.onload = bootGamRewarded;
        s.onerror = () => startCountdownFallback(`Running ${safeDuration}s Sofe Node Spotlight.`);
        document.head.appendChild(s);
      } else {
        fillTimer = setTimeout(
          () => startCountdownFallback(`Running ${safeDuration}s Sofe Node Spotlight.`),
          3000
        );
      }
    } else {
      bootGamRewarded();
    }

    return () => {
      cancelled = true;
      clearTimeout(fillTimer);
    };
  }, [adUnitPath, externalAdsEnabled, safeDuration]);

  useEffect(() => {
    if (phase !== 'countdown') return;
    const iv = setInterval(() => {
      if (document.hidden) return;
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(iv);
          if (!completedRef.current) {
            completedRef.current = true;
            setPhase('done');
            onComplete?.({
              rewardAdCompleted: true,
              rewardProvider:
                externalAdsEnabled && adUnitPath
                  ? 'gam_unfilled_fallback'
                  : `house_spotlight_${safeDuration}s`,
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [phase, adUnitPath, externalAdsEnabled, safeDuration, onComplete]);

  // Rotate house spotlight cards every ~10 seconds during countdown
  useEffect(() => {
    if (phase !== 'countdown') return;
    const rot = setInterval(() => {
      if (!document.hidden) {
        setSlideIdx((i) => (i + 1) % HOUSE_SPOTLIGHTS.length);
      }
    }, 10000);
    return () => clearInterval(rot);
  }, [phase]);

  const pct = Math.min(100, Math.round(((safeDuration - secondsLeft) / safeDuration) * 100));
  const spotlight = HOUSE_SPOTLIGHTS[slideIdx % HOUSE_SPOTLIGHTS.length];

  return (
    <div
      style={{
        marginTop: '1rem',
        padding: '1.15rem 1.25rem',
        borderRadius: 12,
        background: 'var(--deep)',
        border: '1px solid rgba(255,138,0,0.4)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
        <strong style={{ fontSize: '0.88rem', color: 'var(--white)' }}>
          <i className="fa-solid fa-graduation-cap" style={{ color: 'var(--orange)' }} aria-hidden="true" /> {title}
        </strong>
        {onCancel && phase !== 'done' && (
          <button
            type="button"
            onClick={onCancel}
            style={{
              background: 'transparent',
              border: '1px solid var(--border)',
              color: 'var(--muted)',
              borderRadius: 6,
              padding: '0.25rem 0.65rem',
              fontSize: '0.72rem',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        )}
      </div>

      <p style={{ fontSize: '0.78rem', color: 'var(--muted)', marginBottom: '0.75rem' }}>{statusMsg}</p>

      {phase === 'countdown' && (
        <div>
          <div style={{ padding: '1rem', borderRadius: 10, background: 'var(--panel)', border: '1px solid var(--border)', marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--blue)' }}>
                {spotlight.badge}
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--orange)' }}>
                {secondsLeft}s remaining
              </span>
            </div>
            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.35rem', lineHeight: 1.35 }}>
              {spotlight.title}
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--muted)', lineHeight: 1.5, marginBottom: '0.65rem' }}>
              {spotlight.desc}
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <Link
                href={spotlight.href}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--orange)', textDecoration: 'none' }}
              >
                {spotlight.ctaLabel} ↗
              </Link>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                {HOUSE_SPOTLIGHTS.map((s, idx) => (
                  <button
                    key={s.badge}
                    type="button"
                    aria-label={`View ${s.badge}`}
                    onClick={() => setSlideIdx(idx)}
                    style={{
                      width: idx === slideIdx ? 18 : 7,
                      height: 7,
                      borderRadius: 999,
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      background: idx === slideIdx ? 'var(--orange)' : 'var(--border)',
                      transition: 'all 0.2s ease',
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
          <div style={{ height: 8, borderRadius: 999, background: 'var(--panel)', overflow: 'hidden', border: '1px solid var(--border)' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, var(--blue), var(--orange))', transition: 'width 0.4s ease' }} />
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: '0.45rem' }}>
            Keep this tab open — XP unlocks automatically when the spotlight finishes.
          </div>
        </div>
      )}
    </div>
  );
}
