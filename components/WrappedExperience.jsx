'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { auth, onAuthStateChanged } from '@/lib/firebase';
import { drawWrapped2026Card } from '@/lib/wrappedCanvas';

const TOTAL_SLIDES = 7;

export default function WrappedExperience({ usernameParam = null, isPublicView = false }) {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wrapped, setWrapped] = useState(null);
  const [isOwner, setIsOwner] = useState(false);

  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [slideProgress, setSlideProgress] = useState(0);
  const [maskFinancials, setMaskFinancials] = useState(false);
  const [cardFormat, setCardFormat] = useState('story');
  const [copiedNotice, setCopiedNotice] = useState('');
  const [unboxStatus, setUnboxStatus] = useState({ claimed: false, awarding: false, justAwarded: false });

  const canvasRef = useRef(null);
  const logoImgRef = useRef(null);
  const touchStartX = useRef(null);
  const unboxTriggeredRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = '/images/Nodes/SofeLogoHome.png';
    img.onload = () => {
      logoImgRef.current = img;
    };
  }, []);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user || null);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady) return;

    let cancelled = false;
    async function loadWrapped() {
      setLoading(true);
      setError('');

      if (!currentUser && !usernameParam) {
        setLoading(false);
        return;
      }

      try {
        const headers = {};
        if (currentUser) {
          const token = await currentUser.getIdToken();
          headers.Authorization = `Bearer ${token}`;
        }
        const url = usernameParam
          ? `/api/wrapped/2026?username=${encodeURIComponent(usernameParam)}`
          : '/api/wrapped/2026';

        const res = await fetch(url, { headers, cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok || !data.success) {
          setError(data.error || 'Could not load 2026 Wrapped.');
          setLoading(false);
          return;
        }

        setWrapped(data.wrapped);
        setIsOwner(Boolean(data.isOwner));
        setMaskFinancials(!data.isOwner && data.wrapped?.podium?.earnedNgn === null);
        setUnboxStatus((prev) => ({
          ...prev,
          claimed: Boolean(data.wrapped?.unbox?.unboxed),
        }));
      } catch (err) {
        if (!cancelled) setError(err.message || 'Failed to load 2026 Wrapped.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadWrapped();
    return () => {
      cancelled = true;
    };
  }, [authReady, currentUser, usernameParam]);

  const claimUnboxBonus = useCallback(async () => {
    if (!currentUser || !isOwner || unboxStatus.claimed || unboxTriggeredRef.current) return;
    unboxTriggeredRef.current = true;
    setUnboxStatus((s) => ({ ...s, awarding: true }));
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/wrapped/2026', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUnboxStatus({
          claimed: true,
          awarding: false,
          justAwarded: !data.alreadyClaimed,
        });
        if (!data.alreadyClaimed) {
          setWrapped((prev) =>
            prev
              ? {
                  ...prev,
                  habits: {
                    ...prev.habits,
                    xpTotal: Number(prev.habits?.xpTotal || 0) + (data.bonusXp || 20),
                  },
                  unbox: { ...prev.unbox, unboxed: true },
                }
              : prev
          );
        }
      } else {
        setUnboxStatus((s) => ({ ...s, awarding: false }));
      }
    } catch {
      setUnboxStatus((s) => ({ ...s, awarding: false }));
    }
  }, [currentUser, isOwner, unboxStatus.claimed]);

  // Trigger +20 XP Unbox bonus automatically when owner finishes onto Slide 7
  useEffect(() => {
    if (slideIndex === TOTAL_SLIDES - 1 && isOwner && !unboxStatus.claimed) {
      claimUnboxBonus();
    }
  }, [slideIndex, isOwner, unboxStatus.claimed, claimUnboxBonus]);

  // Auto-advance timer (stops on final slide or when paused)
  useEffect(() => {
    if (!wrapped || paused || slideIndex >= TOTAL_SLIDES - 1) {
      if (slideIndex >= TOTAL_SLIDES - 1) setSlideProgress(100);
      return;
    }

    setSlideProgress(0);
    const durationMs = 7500;
    const stepMs = 100;
    let elapsed = 0;

    const timer = setInterval(() => {
      elapsed += stepMs;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setSlideProgress(pct);
      if (elapsed >= durationMs) {
        clearInterval(timer);
        setSlideIndex((idx) => Math.min(TOTAL_SLIDES - 1, idx + 1));
      }
    }, stepMs);

    return () => clearInterval(timer);
  }, [wrapped, paused, slideIndex]);

  // Draw Canvas whenever slide 7 is visible or format/mask changes
  const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://node.sofegroup.com';
  const refCode = wrapped?.identity?.referralCode || wrapped?.identity?.username || '';
  const challengeInviteUrl = `${baseOrigin}/challenge${refCode ? `?ref=${encodeURIComponent(refCode)}&wrapped=2026` : ''}`;
  const publicWrappedUrl = `${baseOrigin}/wrapped/2026/${encodeURIComponent(wrapped?.identity?.username || refCode || 'builder')}`;

  useEffect(() => {
    if (slideIndex === TOTAL_SLIDES - 1 && wrapped && canvasRef.current) {
      drawWrapped2026Card(canvasRef.current, wrapped, {
        format: cardFormat,
        maskFinancials,
        logoImg: logoImgRef.current,
        inviteUrl: challengeInviteUrl,
      });
    }
  }, [slideIndex, wrapped, cardFormat, maskFinancials, challengeInviteUrl]);

  // Keyboard navigation
  useEffect(() => {
    function onKeyDown(e) {
      if (!wrapped) return;
      if (e.key === 'ArrowRight') setSlideIndex((i) => Math.min(TOTAL_SLIDES - 1, i + 1));
      if (e.key === 'ArrowLeft') setSlideIndex((i) => Math.max(0, i - 1));
      if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wrapped]);

  const handleDownloadPng = () => {
    if (!canvasRef.current || !wrapped) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sofian-Wrapped-2026-${wrapped.identity?.username || 'card'}-${cardFormat}.png`;
    a.click();
  };

  const handleNativeShare = async () => {
    if (!canvasRef.current || !wrapped) return;
    const text = `My 2026 Sofian Wrapped: ${wrapped.archetype?.emoji} ${wrapped.archetype?.title} • ${Number(wrapped.habits?.xpTotal || 0).toLocaleString()} XP & ${wrapped.habits?.longestStreak || 0}-day streak on @SofeNode! Check yours or beat my Web3 IQ score: ${challengeInviteUrl}`;
    try {
      const blob = await new Promise((resolve) => canvasRef.current.toBlob(resolve, 'image/png'));
      if (blob && navigator.share) {
        const file = new File([blob], `sofian-wrapped-2026-${cardFormat}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'My 2026 Sofian Wrapped', text, files: [file] });
          return;
        }
        await navigator.share({ title: 'My 2026 Sofian Wrapped', text, url: publicWrappedUrl });
        return;
      }
    } catch {
      // Fall back to copying share text + link
    }
    handleCopyText(publicWrappedUrl, 'Public Wrapped link copied!');
  };

  const handleCopyText = async (txt, message) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedNotice(message);
      setTimeout(() => setCopiedNotice(''), 2500);
    } catch {
      setCopiedNotice('Unable to copy automatically.');
    }
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches?.[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches?.[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (delta < -45) setSlideIndex((i) => Math.min(TOTAL_SLIDES - 1, i + 1));
    if (delta > 45) setSlideIndex((i) => Math.max(0, i - 1));
  };

  if (loading || !authReady) {
    return (
      <div className="wrapped-shell">
        <div className="wrapped-stage" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '420px' }}>
          <div style={{ fontSize: '2rem', color: '#FF8A00' }}><i className="fa-solid fa-bolt" aria-hidden="true" /></div>
          <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Unboxing Your 2026 Sofian Wrapped...</h2>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem' }}>
            Syncing XP logs, quiz accuracy, campus node stats & podium history.
          </p>
        </div>
      </div>
    );
  }

  if (!currentUser && !usernameParam) {
    return (
      <div className="wrapped-shell">
        <div className="wrapped-stage" style={{ textAlign: 'center', padding: '42px 26px' }}>
          <div style={{ fontSize: '3rem', color: '#FF8A00' }}><i className="fa-solid fa-gift" aria-hidden="true" /></div>
          <h1 style={{ margin: 0, fontSize: '1.85rem', fontWeight: 800 }}>2026 Sofian Wrapped</h1>
          <p style={{ color: 'var(--muted)', maxWidth: '480px', margin: '0 auto', lineHeight: 1.6 }}>
            See your 2026 Web3 archetype, peak check-in hour, XP streak momentum, quiz sniper accuracy, and downloadable story flex cards.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', marginTop: '12px' }}>
            <Link href="/login?redirect=/wrapped" className="wrapped-nav-btn primary" style={{ textDecoration: 'none' }}>
              Sign In to Unbox Yours →
            </Link>
            <Link href="/academy" className="wrapped-nav-btn" style={{ textDecoration: 'none' }}>
              Explore Academy
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !wrapped) {
    return (
      <div className="wrapped-shell">
        <div className="wrapped-stage" style={{ textAlign: 'center', padding: '40px 24px' }}>
          <div style={{ fontSize: '2.4rem', color: '#f59e0b' }}><i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /></div>
          <h2 style={{ margin: 0 }}>Could Not Load 2026 Wrapped</h2>
          <p style={{ color: 'var(--muted)', margin: 0 }}>{error || 'Profile not found.'}</p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '12px' }}>
            <Link href="/dashboard" className="wrapped-nav-btn primary" style={{ textDecoration: 'none' }}>
              Return to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const maxMonthlyXp = Math.max(10, ...(wrapped.habits?.monthlySeries || []).map((m) => m.xp || 0));
  const joinedLabel = wrapped.identity?.joinedAt
    ? new Date(wrapped.identity.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '2026 Cohort';

  const earnedDisplay =
    maskFinancials || wrapped.podium?.earnedNgn === null
      ? wrapped.podium?.hasFinancials
        ? '₦ ••••••'
        : 'Unlocked via Podium / Referrals'
      : `₦${Number(wrapped.podium?.earnedNgn || 0).toLocaleString('en-NG')}`;

  const renderSlide = () => {
    switch (slideIndex) {
      case 0:
        return (
          <div key="slide-0" className="wrapped-slide-card">
            <div>
              <span className="wrapped-slide-eyebrow" style={{ color: 'var(--orange)' }}>
                01 / 07 • Genesis Block
              </span>
              <h1 className="wrapped-slide-title">
                Hey {wrapped.identity.firstName}, look back at your 2026 Node.
              </h1>
              <p className="wrapped-slide-desc">
                Out of <strong>{wrapped.identity.totalSofians} verified Sofians</strong> building across Africa’s Web3 network in 2026, here is where your block began.
              </p>
            </div>

            <div className="wrapped-stat-grid">
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Verified Sofian ID</div>
                <div className="wrapped-stat-val" style={{ color: 'var(--orange)' }}>{wrapped.identity.sofianId}</div>
                <div className="wrapped-stat-sub">Joined {joinedLabel}</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">2026 Pioneer Order</div>
                <div className="wrapped-stat-val" style={{ color: '#5B8CFF' }}>
                  #{wrapped.identity.joinRank}
                </div>
                <div className="wrapped-stat-sub">of {wrapped.identity.totalSofians} Sofians on Sofe Node</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">XP Rank Tier</div>
                <div className="wrapped-stat-val">
                  {wrapped.identity.xpTierIcon} {wrapped.identity.xpTier}
                </div>
                <div className="wrapped-stat-sub">Standing heading into 2027</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Node Chapter</div>
                <div className="wrapped-stat-val">{wrapped.chapter.nodeName}</div>
                <div className="wrapped-stat-sub">{wrapped.identity.isPremium ? '⭐ Premium Sofian' : 'Sofe Node Member'}</div>
              </div>
            </div>

            <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
              Swipe or tap <strong>Next →</strong> to inspect your streaks, peak hours &amp; quiz accuracy
            </div>
          </div>
        );

      case 1:
        return (
          <div key="slide-1" className="wrapped-slide-card">
            <div>
              <span className="wrapped-slide-eyebrow" style={{ color: 'var(--orange)' }}>
                02 / 07 • Streaks & Peak Hour Habit
              </span>
              <h2 className="wrapped-slide-title">
                {wrapped.habits.timePersona.badge}
              </h2>
              <p className="wrapped-slide-desc">
                {wrapped.habits.timePersona.description}
              </p>
            </div>

            <div className="wrapped-stat-grid">
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Total XP Earned</div>
                <div className="wrapped-stat-val" style={{ color: '#5B8CFF' }}>
                  {Number(wrapped.habits.xpTotal).toLocaleString()} XP
                </div>
                <div className="wrapped-stat-sub">Top {wrapped.habits.topPercentile}% across network</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Peak Streak</div>
                <div className="wrapped-stat-val" style={{ color: 'var(--orange)' }}>
                  <i className="fa-solid fa-fire" aria-hidden="true" /> {wrapped.habits.longestStreak} Days
                </div>
                <div className="wrapped-stat-sub">
                  {wrapped.habits.dailyClaimCount} check-ins • +{wrapped.habits.milestoneBonusXp} bonus XP
                </div>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', fontSize: '0.72rem' }}>
                <span style={{ fontWeight: 700, color: 'var(--white)' }}>2026 Monthly XP Rhythm</span>
                <span style={{ fontWeight: 700, color: 'var(--orange)' }}>
                  Best: {wrapped.habits.bestMonthLabel} (+{wrapped.habits.bestMonthXp} XP)
                </span>
              </div>
              <div className="wrapped-month-bars">
                {wrapped.habits.monthlySeries.map((m) => {
                  const pct = Math.max(8, Math.round(((m.xp || 0) / maxMonthlyXp) * 100));
                  const isPeak = m.xp === wrapped.habits.bestMonthXp && m.xp > 0;
                  return (
                    <div key={m.key} className="wrapped-month-col" title={`${m.full}: ${m.xp} XP`}>
                      <div
                        className="wrapped-month-bar"
                        style={{
                          height: `${pct}%`,
                          background: isPeak
                            ? 'linear-gradient(180deg, #FF8A00, #FF5E00)'
                            : m.xp > 0
                              ? 'linear-gradient(180deg, #5B8CFF, #1428FF)'
                              : 'rgba(148,163,184,0.22)',
                        }}
                      />
                      <span style={{ fontSize: '0.56rem', color: 'var(--muted)', fontWeight: 600 }}>{m.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div key="slide-2" className="wrapped-slide-card">
            <div>
              <span className="wrapped-slide-eyebrow" style={{ color: '#00E5FF' }}>
                03 / 07 • Academy & Quiz Sniper
              </span>
              <h2 className="wrapped-slide-title">
                {wrapped.learning.foundationCompleted
                  ? <><i className="fa-solid fa-graduation-cap" style={{ color: '#10B981' }} aria-hidden="true" /> Foundational Course Graduate</>
                  : wrapped.learning.quizzesCount > 0
                    ? `${wrapped.learning.avgQuizScore}% Average Quiz Accuracy`
                    : 'Your Web3 Curriculum Track'}
              </h2>
              <p className="wrapped-slide-desc">
                {wrapped.learning.foundationCompleted
                  ? 'You unlocked Verified Builder eligibility and cleared core Blockchain Foundations.'
                  : 'Every completed module sharpens your proof of skill heading into 2027 cohorts.'}
              </p>
            </div>

            <div className="wrapped-stat-grid">
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Lessons & Modules</div>
                <div className="wrapped-stat-val" style={{ color: '#00E5FF' }}>
                  {wrapped.learning.lessonsCompletedCount} Lessons
                </div>
                <div className="wrapped-stat-sub">{wrapped.learning.modulesCompletedCount} modules done</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Quiz Accuracy</div>
                <div className="wrapped-stat-val" style={{ color: '#10B981' }}>
                  {wrapped.learning.quizzesCount > 0 ? `${wrapped.learning.avgQuizScore}%` : 'Ready'}
                </div>
                <div className="wrapped-stat-sub">
                  {wrapped.learning.firstTryPasses} 1st-try passes • Peak {wrapped.learning.highestQuizScore}%
                </div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Courses Enrolled</div>
                <div className="wrapped-stat-val">{wrapped.learning.coursesCount}</div>
                <div className="wrapped-stat-sub">
                  {wrapped.learning.activeCourses.map((c) => c.title).slice(0, 1).join(', ') || 'Blockchain Foundation'}
                </div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Foundation Gate</div>
                <div className="wrapped-stat-val" style={{ color: wrapped.learning.foundationCompleted ? '#10B981' : 'var(--orange)' }}>
                  {wrapped.learning.foundationCompleted
                    ? <><i className="fa-solid fa-circle-check" aria-hidden="true" /> Verified</>
                    : <><i className="fa-solid fa-rocket" aria-hidden="true" /> In Progress</>}
                </div>
                <div className="wrapped-stat-sub">Unlocks direct reward withdrawals</div>
              </div>
            </div>
          </div>
        );

      case 3:
        return (
          <div key="slide-3" className="wrapped-slide-card">
            <div>
              <span className="wrapped-slide-eyebrow" style={{ color: '#10B981' }}>
                04 / 07 • Podiums, Referrals & Earnings
              </span>
              <h2 className="wrapped-slide-title">
                {wrapped.podium.multiplierIcon} {wrapped.podium.multiplierLabel}
              </h2>
              <p className="wrapped-slide-desc">
                Your verified podium finishes, protocol bounty wins, and peer distribution across Sofe Node in 2026.
              </p>
            </div>

            <div className="wrapped-stat-grid">
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">2026 Verified Earnings</div>
                <div className="wrapped-stat-val" style={{ color: '#10B981' }}>{earnedDisplay}</div>
                <div className="wrapped-stat-sub">
                  {isOwner ? 'Toggle Hide ₦ above to mask' : 'Exact payouts stay private'}
                </div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Peers Onboarded</div>
                <div className="wrapped-stat-val" style={{ color: '#5B8CFF' }}>{wrapped.podium.referralCount}</div>
                <div className="wrapped-stat-sub">Code: {wrapped.identity.referralCode || wrapped.identity.username}</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Leaderboard Podiums</div>
                <div className="wrapped-stat-val" style={{ color: 'var(--orange)' }}>
                  {wrapped.podium.leaderboardWinsCount}X Top 3
                </div>
                <div className="wrapped-stat-sub">
                  {wrapped.podium.bestArchiveRank
                    ? `Best monthly rank: #${wrapped.podium.bestArchiveRank}`
                    : `${wrapped.podium.archiveMonthsParticipated} monthly seasons`}
                </div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Protocol Bounties</div>
                <div className="wrapped-stat-val">{wrapped.podium.bountyWinsCount} Wins</div>
                <div className="wrapped-stat-sub">Proof-of-work deliverables</div>
              </div>
            </div>
          </div>
        );

      case 4:
        return (
          <div key="slide-4" className="wrapped-slide-card">
            <div>
              <span className="wrapped-slide-eyebrow" style={{ color: '#5B8CFF' }}>
                05 / 07 • Campus Node & Ecosystem Pride
              </span>
              <h2 className="wrapped-slide-title">
                Representing {wrapped.chapter.nodeName}
              </h2>
              <p className="wrapped-slide-desc">
                {wrapped.identity.totalSofians} Sofians logged <strong>{wrapped.chapter.ecosystemDailyClaims.toLocaleString()} check-ins</strong>, <strong>{wrapped.chapter.ecosystemReferrals} referrals</strong> &amp; <strong>{wrapped.chapter.ecosystemTotalXp.toLocaleString()} XP</strong> in 2026.
              </p>
            </div>

            <div className="wrapped-stat-grid">
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Your Node Members</div>
                <div className="wrapped-stat-val">{wrapped.chapter.nodeMembers} Sofians</div>
                <div className="wrapped-stat-sub">{wrapped.chapter.nodeName}</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Your Node Share</div>
                <div className="wrapped-stat-val" style={{ color: 'var(--orange)' }}>{wrapped.chapter.nodeSharePct}%</div>
                <div className="wrapped-stat-sub">
                  of {Number(wrapped.chapter.nodeTotalXp).toLocaleString()} chapter XP
                </div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Ecosystem Standing</div>
                <div className="wrapped-stat-val" style={{ color: '#5B8CFF' }}>
                  Top {wrapped.habits.topPercentile}%
                </div>
                <div className="wrapped-stat-sub">Rank #{wrapped.habits.xpRank} of {wrapped.identity.totalSofians}</div>
              </div>
              <div className="wrapped-stat-box">
                <div className="wrapped-stat-label">Top 2026 Chapter</div>
                <div className="wrapped-stat-val">{wrapped.chapter.ecosystemTopNode}</div>
                <div className="wrapped-stat-sub">Leading campus node by XP</div>
              </div>
            </div>
          </div>
        );

      case 5:
        return (
          <div key="slide-5" className="wrapped-slide-card">
            <div>
              <span className="wrapped-slide-eyebrow" style={{ color: 'var(--orange)' }}>
                06 / 07 • Your 2026 Sofian Archetype
              </span>
            </div>

            <div
              style={{
                borderRadius: '18px',
                padding: '20px 18px',
                background: wrapped.archetype.gradient,
                color: '#FFFFFF',
                textAlign: 'center',
                boxShadow: '0 14px 36px rgba(0,0,0,0.28)',
              }}
            >
              <div style={{ fontSize: '2.7rem', lineHeight: 1 }}>{wrapped.archetype.emoji}</div>
              <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', marginTop: '8px', opacity: 0.92 }}>
                {wrapped.archetype.rarity}
              </div>
              <h2 style={{ margin: '4px 0 8px', fontSize: 'clamp(1.4rem, 3.5vw, 1.85rem)', fontWeight: 800, color: '#FFFFFF' }}>
                {wrapped.archetype.title}
              </h2>
              <p style={{ margin: '0 auto', maxWidth: '440px', fontSize: '0.82rem', lineHeight: 1.45, color: 'rgba(255,255,255,0.92)' }}>
                {wrapped.archetype.tagline}
              </p>
            </div>

            <div style={{ textAlign: 'center', fontSize: '0.74rem', color: 'var(--muted)' }}>
              Next: download your <strong>9:16 Story</strong> or <strong>1:1 Square</strong> Flex Card + 2027 QR Invite!
            </div>
          </div>
        );

      case 6:
      default:
        return (
          <div key="slide-6" className="wrapped-slide-card">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="wrapped-slide-eyebrow" style={{ color: 'var(--orange)' }}>
                  07 / 07 • Share Card &amp; 2027 Mission
                </span>
                {isOwner && (
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#10B981' }}>
                    {unboxStatus.justAwarded
                      ? <><i className="fa-solid fa-sparkles fa-wand-magic-sparkles" aria-hidden="true" /> +{wrapped.unbox.bonusXp} XP Credited!</>
                      : unboxStatus.claimed
                        ? <><i className="fa-solid fa-circle-check" aria-hidden="true" /> +{wrapped.unbox.bonusXp} XP Unboxed</>
                        : <><i className="fa-solid fa-bolt" aria-hidden="true" /> Crediting +20 XP...</>}
                  </span>
                )}
              </div>
              <h2 className="wrapped-slide-title" style={{ marginTop: '2px', marginBottom: '2px' }}>
                Your 2026 Wrapped Flex Card
              </h2>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className={`wrapped-pill-btn ${cardFormat === 'story' ? 'active' : ''}`}
                  onClick={() => setCardFormat('story')}
                >
                  <i className="fa-solid fa-mobile-screen-button" aria-hidden="true" /> 9:16 Story
                </button>
                <button
                  type="button"
                  className={`wrapped-pill-btn ${cardFormat === 'square' ? 'active' : ''}`}
                  onClick={() => setCardFormat('square')}
                >
                  <i className="fa-regular fa-square" aria-hidden="true" /> 1:1 Post
                </button>
              </div>
              {isOwner && (
                <button
                  type="button"
                  className={`wrapped-pill-btn ${maskFinancials ? 'active' : ''}`}
                  onClick={() => setMaskFinancials((m) => !m)}
                >
                  {maskFinancials ? <><i className="fa-solid fa-eye" aria-hidden="true" /> Show ₦</> : <><i className="fa-solid fa-eye-slash" aria-hidden="true" /> Mask ₦</>}
                </button>
              )}
            </div>

            <canvas ref={canvasRef} className="wrapped-canvas-preview" />

            {copiedNotice && (
              <div style={{ textAlign: 'center', color: '#10B981', fontSize: '0.74rem', fontWeight: 700 }}>
                {copiedNotice}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center' }}>
              <button type="button" className="wrapped-nav-btn primary" onClick={handleDownloadPng}>
                <i className="fa-solid fa-download" aria-hidden="true" /> Save PNG
              </button>
              <button type="button" className="wrapped-nav-btn" onClick={handleNativeShare}>
                <i className="fa-solid fa-share-nodes" aria-hidden="true" /> Share
              </button>
              <button
                type="button"
                className="wrapped-nav-btn"
                onClick={() => handleCopyText(publicWrappedUrl, 'Public Wrapped URL copied!')}
              >
                <i className="fa-solid fa-link" aria-hidden="true" /> Copy Link
              </button>
              {isPublicView && (
                <Link href="/wrapped" className="wrapped-nav-btn primary" style={{ textDecoration: 'none' }}>
                  <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true" /> Get Yours
                </Link>
              )}
              <Link
                href={`/challenge${refCode ? `?ref=${encodeURIComponent(refCode)}&wrapped=2026` : ''}`}
                className="wrapped-nav-btn"
                style={{ textDecoration: 'none' }}
              >
                <i className="fa-solid fa-bolt" aria-hidden="true" /> Beat Score
              </Link>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="wrapped-shell">
      <div
        className="wrapped-stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Top segmented progress bars */}
        <div className="wrapped-progress-track" role="tablist" aria-label="2026 Wrapped Slides">
          {Array.from({ length: TOTAL_SLIDES }).map((_, idx) => {
            const fillWidth = idx < slideIndex ? '100%' : idx === slideIndex ? `${slideProgress}%` : '0%';
            return (
              <button
                key={idx}
                type="button"
                className="wrapped-progress-seg"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setSlideIndex(idx)}
              >
                <div className="wrapped-progress-fill" style={{ width: fillWidth }} />
              </button>
            );
          })}
        </div>

        {/* Control bar */}
        <div className="wrapped-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
            <span style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--white)', whiteSpace: 'nowrap' }}>
              <i className="fa-solid fa-bolt" style={{ color: '#FF8A00' }} aria-hidden="true" /> Wrapped 2026
            </span>
            <span style={{ fontSize: '0.7rem', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              @{wrapped.identity.username}
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'nowrap', gap: '5px', flexShrink: 0 }}>
            <button type="button" className="wrapped-pill-btn" onClick={() => setPaused((p) => !p)}>
              {paused ? <><i className="fa-solid fa-play" aria-hidden="true" /> Play</> : <><i className="fa-solid fa-pause" aria-hidden="true" /> Pause</>}
            </button>
            {isOwner && slideIndex < TOTAL_SLIDES - 1 && (
              <button
                type="button"
                className={`wrapped-pill-btn ${maskFinancials ? 'active' : ''}`}
                onClick={() => setMaskFinancials((m) => !m)}
              >
                {maskFinancials ? <><i className="fa-solid fa-eye" aria-hidden="true" /> ₦</> : <><i className="fa-solid fa-eye-slash" aria-hidden="true" /> ₦</>}
              </button>
            )}
            <Link href={currentUser ? '/dashboard' : `/u/${encodeURIComponent(wrapped.identity.username)}`} className="wrapped-pill-btn">
              <i className="fa-solid fa-xmark" aria-hidden="true" /> Close
            </Link>
          </div>
        </div>

        {/* Active slide */}
        {renderSlide()}

        {/* Bottom Prev / Dots / Next controls */}
        <div className="wrapped-nav-row">
          <button
            type="button"
            className="wrapped-nav-btn"
            disabled={slideIndex === 0}
            onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
          >
            ← Back
          </button>
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--muted)' }}>
            {slideIndex + 1} / {TOTAL_SLIDES}
          </span>
          {slideIndex < TOTAL_SLIDES - 1 ? (
            <button
              type="button"
              className="wrapped-nav-btn primary"
              onClick={() => setSlideIndex((i) => Math.min(TOTAL_SLIDES - 1, i + 1))}
            >
              Next →
            </button>
          ) : (
            <Link
              href={currentUser ? '/dashboard' : '/signup'}
              className="wrapped-nav-btn primary"
              style={{ textDecoration: 'none' }}
            >
              {currentUser ? 'Back to Portal →' : 'Join 2027 Cohort →'}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
