'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { auth, db, callFunction, onAuthStateChanged, doc, getDoc } from '@/lib/firebase';
import { ARTICLE_FORMATS, DEFAULT_AUTHORS, getCategoryLabel } from '@/lib/editorialData';
import { getWatTodayDate } from '@/lib/sprint2Data';
import { buildArticleShareCaption } from '@/lib/unicodeFormatter';
import { canonicalUrl } from '@/lib/siteUrl';
import AdSlot from '@/components/AdSlot';
import RewardedAdPlayer from '@/components/RewardedAdPlayer';
import NewsletterBox from '@/components/NewsletterBox';
import BlogNavHeader from '@/components/BlogNavHeader';
import MarketTickerBar from '@/components/MarketTickerBar';
import SidebarVideoAdCard from '@/components/SidebarVideoAdCard';

function formatShortDate(iso) {
  if (!iso) return 'Recent';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}

function getRecommendedAcademyModule(post = {}) {
  const cat = String(post.category || '').toLowerCase();
  const fmt = String(post.format || '').toLowerCase();
  const tags = Array.isArray(post.tags) ? post.tags.join(' ').toLowerCase() : '';
  if (cat === 'education' || fmt === 'beginner_primer' || tags.includes('beginner')) {
    return {
      title: 'Blockchain & Cryptocurrency Foundation',
      desc: 'Turn this briefing into structured, hands-on Web3 mastery and earn a verified certificate.',
      href: '/course-detail?id=foundation',
      cta: 'Open Foundation Track',
    };
  }
  if (cat === 'career' || tags.includes('job') || tags.includes('career')) {
    return {
      title: 'Web3 Career Tracks & CBIE Certification',
      desc: 'Build employer-verified proof of work, complete bounties, and unlock paid fellowships.',
      href: '/academy',
      cta: 'Explore Career Tracks',
    };
  }
  if (cat === 'research' || cat === 'defi' || tags.includes('smart contract') || tags.includes('solidity')) {
    return {
      title: 'Smart Contract & Data Security Tracks',
      desc: 'Go deeper with practical protocol architecture, auditing, and on-chain analysis.',
      href: '/academy?track=development',
      cta: 'View Development Track',
    };
  }
  return {
    title: 'Sofe Node Academy — Learn by Building',
    desc: 'Move beyond news into structured Web3 tracks, XP rewards, and vetted protocol bounties.',
    href: '/academy',
    cta: 'Explore Sofe Academy',
  };
}

function formatReadableDate(iso) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return null;
  }
}

export default function BlogArticleClient({
  post,
  sanitizedHtml,
  authorProfile,
  relatedPosts = [],
  featuredPosts = [],
  latestPosts = [],
  monetization = {},
  quizQuestions = [],
  quizPoolCount = 3,
  isDailyFeatured = false,
}) {
  const fmt = ARTICLE_FORMATS[post.format] || ARTICLE_FORMATS.deep_dive;
  const author = authorProfile || DEFAULT_AUTHORS[post.author_id] || DEFAULT_AUTHORS['sofe-research'];
  const pubDate = formatReadableDate(post.published_at);
  const updDate = formatReadableDate(post.updated_at);
  const adsEnabled = Boolean(
    !post.is_sponsored &&
    monetization?.global_enabled &&
    monetization?.templates?.blog_article
  );
  const externalRewardedEnabled = Boolean(
    monetization?.global_enabled &&
    monetization?.slots?.gam_rewarded_unit
  );
  const spotlightDuration = Math.min(60, Math.max(30, Number(monetization?.house_spotlight_duration) || 30));

  // Non-blocking 90s active reading timer (pauses cleanly when tab is hidden)
  const DWELL_TARGET = 90;
  const [secondsRead, setSecondsRead] = useState(0);
  const [currentUser, setCurrentUser] = useState(null);
  const [alreadyClaimedToday, setAlreadyClaimedToday] = useState(false);

  // Server-authoritative 3-question slice (never includes correctIndex or explanations)
  const [activeQuestions, setActiveQuestions] = useState(
    quizQuestions.map((q, idx) => ({
      id: q.id || `inline_${idx + 1}`,
      questionText: q.questionText || q.question || '',
      options: q.options || [],
      difficulty: q.difficulty || 'medium',
    }))
  );
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [poolSize, setPoolSize] = useState(Number(quizPoolCount || quizQuestions.length || 3));
  const [answers, setAnswers] = useState({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState(null); // { passed, score, total, explanations }
  const [showRewardAd, setShowRewardAd] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimOutcome, setClaimOutcome] = useState(null);
  const [shareMsg, setShareMsg] = useState('');
  const proseRef = useRef(null);
  const leftRailRef = useRef(null);
  const rightRailRef = useRef(null);

  // Lazy YouTube autoplay-on-scroll (sound ON until muted) + visible bottom-right Mute/Unmute button
  useEffect(() => {
    const root = proseRef.current;
    if (!root || typeof window === 'undefined') return;
    const embeds = Array.from(root.querySelectorAll('.sofe-yt-lazy[data-yt-id]'));
    if (embeds.length === 0) return;

    const sendYtCmd = (el, func, args = []) => {
      try {
        const frame = el.querySelector('iframe');
        frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
      } catch (_) {}
    };

    const setMuteUi = (btn, muted) => {
      if (!btn) return;
      btn.setAttribute('aria-label', muted ? 'Unmute video' : 'Mute video');
      btn.setAttribute('title', muted ? 'Unmute video' : 'Mute video');
      btn.innerHTML = `<i class="fa-solid ${muted ? 'fa-volume-xmark' : 'fa-volume-high'}" aria-hidden="true"></i><span>${muted ? 'Unmute' : 'Mute'}</span>`;
    };

    const timers = [];
    const activeEntries = [];

    const mountIframe = (el) => {
      const ytId = el.getAttribute('data-yt-id') || '';
      const ytTitle = el.getAttribute('data-yt-title') || 'Embedded YouTube video';
      if (!ytId || el.dataset.ytLoaded === '1') return;
      el.dataset.ytLoaded = '1';
      el.dataset.ytUserMuted = '0';
      el.dataset.ytMuted = '0';
      el.dataset.ytPlaying = '0';
      el.innerHTML = '';

      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?autoplay=1&mute=0&playsinline=1&rel=0&enablejsapi=1`;
      iframe.title = ytTitle;
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.addEventListener('load', () => {
        try {
          iframe.contentWindow?.postMessage(JSON.stringify({ event: 'listening' }), '*');
        } catch (_) {}
      });
      el.appendChild(iframe);

      const muteBtn = document.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = 'sofe-yt-mute-btn';
      setMuteUi(muteBtn, false);
      muteBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        const nextMuted = el.dataset.ytMuted !== '1';
        el.dataset.ytUserMuted = nextMuted ? '1' : '0';
        el.dataset.ytMuted = nextMuted ? '1' : '0';
        setMuteUi(muteBtn, nextMuted);
        if (nextMuted) {
          sendYtCmd(el, 'mute');
        } else {
          sendYtCmd(el, 'unMute');
          sendYtCmd(el, 'setVolume', [100]);
          sendYtCmd(el, 'playVideo');
        }
      });
      el.appendChild(muteBtn);

      activeEntries.push({ el, iframe, muteBtn });

      const t = setTimeout(() => {
        if (el.dataset.ytPlaying !== '1' && el.dataset.ytUserMuted !== '1') {
          sendYtCmd(el, 'mute');
          sendYtCmd(el, 'playVideo');
          el.dataset.ytMuted = '1';
          setMuteUi(muteBtn, true);
        }
      }, 1100);
      timers.push(t);
    };

    const onMessage = (e) => {
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (!data) return;
        const entry = activeEntries.find((x) => e.source === x.iframe.contentWindow);
        if (!entry) return;
        const playerState =
          data.event === 'onStateChange' ? data.info :
          data.event === 'infoDelivery' ? data.info?.playerState :
          undefined;
        if (playerState === 1) entry.el.dataset.ytPlaying = '1';
        if (data.event === 'infoDelivery' && typeof data.info?.muted === 'boolean') {
          entry.el.dataset.ytMuted = data.info.muted ? '1' : '0';
          setMuteUi(entry.muteBtn, data.info.muted);
        }
      } catch (_) {}
    };

    const onFirstGesture = () => {
      activeEntries.forEach(({ el, muteBtn }) => {
        if (el.dataset.ytUserMuted !== '1') {
          sendYtCmd(el, 'unMute');
          sendYtCmd(el, 'setVolume', [100]);
          sendYtCmd(el, 'playVideo');
          el.dataset.ytMuted = '0';
          setMuteUi(muteBtn, false);
        }
      });
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    window.addEventListener('touchstart', onFirstGesture, { passive: true });

    const clickHandlers = [];
    embeds.forEach((el) => {
      const onClick = () => mountIframe(el);
      el.addEventListener('click', onClick);
      clickHandlers.push([el, onClick]);
    });

    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const el = entry.target;
          if (entry.isIntersecting) {
            if (el.dataset.ytLoaded !== '1') {
              mountIframe(el);
            } else {
              sendYtCmd(el, 'playVideo');
            }
          } else if (el.dataset.ytLoaded === '1') {
            sendYtCmd(el, 'pauseVideo');
          }
        });
      },
      { threshold: 0.45 }
    );
    embeds.forEach((el) => obs.observe(el));

    return () => {
      obs.disconnect();
      timers.forEach(clearTimeout);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
      clickHandlers.forEach(([el, fn]) => el.removeEventListener('click', fn));
    };
  }, [sanitizedHtml]);

  // Dual-scroll sticky sidebars: scroll tall rails with content, pause when bottom reaches viewport bottom
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncStickyOffsets = () => {
      const vh = window.innerHeight || 800;
      const vw = window.innerWidth || 1280;
      if (leftRailRef.current) {
        if (vw >= 1180) {
          const h = leftRailRef.current.offsetHeight;
          leftRailRef.current.style.top = h > vh - 108 ? `${Math.round(vh - h - 24)}px` : '84px';
        } else {
          leftRailRef.current.style.top = '';
        }
      }
      if (rightRailRef.current) {
        if (vw >= 960) {
          const h = rightRailRef.current.offsetHeight;
          rightRailRef.current.style.top = h > vh - 108 ? `${Math.round(vh - h - 24)}px` : '84px';
        } else {
          rightRailRef.current.style.top = '';
        }
      }
    };

    syncStickyOffsets();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncStickyOffsets) : null;
    if (ro && leftRailRef.current) ro.observe(leftRailRef.current);
    if (ro && rightRailRef.current) ro.observe(rightRailRef.current);
    window.addEventListener('resize', syncStickyOffsets);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncStickyOffsets);
    };
  }, [post.slug, featuredPosts.length, latestPosts.length, monetization]);

  const loadServerQuizQuestions = async (u) => {
    if (!u || !post?.slug) return;
    setLoadingQuiz(true);
    try {
      const token = await u.getIdToken();
      const res = await fetch(`/api/blog/${encodeURIComponent(post.slug)}/quiz`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.passed) {
        setQuizResult({ passed: true, score: data.score || 3, total: 3, explanations: [] });
        return;
      }
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        setActiveQuestions(data.questions);
        setPoolSize(data.poolSize || data.questions.length);
        setAnswers({});
        setQuizResult(null);
      }
    } catch (_) {
    } finally {
      setLoadingQuiz(false);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setCurrentUser(u || null);
      if (!u) return;
      try {
        const uSnap = await getDoc(doc(db, 'users', u.uid));
        if (uSnap.exists()) {
          const lc = uSnap.data()?.last_daily_claim;
          if (lc?.toDate) {
            const watMs = lc.toDate().getTime() + 60 * 60 * 1000;
            const lastDay = new Date(watMs).toISOString().slice(0, 10);
            if (lastDay === getWatTodayDate()) setAlreadyClaimedToday(true);
          }
        }
      } catch (_) {}
      loadServerQuizQuestions(u);
    });
    return () => unsub();
  }, [post.slug]);

  useEffect(() => {
    document.body.classList.add('blog-page-has-bottom-nav');
    return () => document.body.classList.remove('blog-page-has-bottom-nav');
  }, []);

  useEffect(() => {
    const iv = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setSecondsRead((prev) => {
        if (prev >= DWELL_TARGET) {
          clearInterval(iv);
          return DWELL_TARGET;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, []);

  const dwellComplete = secondsRead >= DWELL_TARGET;
  const dwellPct = Math.min(100, Math.round((secondsRead / DWELL_TARGET) * 100));

  const handleGradeQuiz = async () => {
    const unanswered = activeQuestions.some((q, i) => answers[i] === undefined);
    if (unanswered) {
      alert('Please answer all quiz questions first.');
      return;
    }

    setSubmittingQuiz(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (currentUser) {
        const token = await currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const payload = {
        answers: activeQuestions.map((q, i) => ({
          questionId: q.id,
          selectedIndex: Number(answers[i]),
        })),
      };
      const res = await fetch(`/api/blog/${encodeURIComponent(post.slug)}/quiz/submit`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data?.error || 'Could not grade quiz.');
        return;
      }
      setQuizResult({
        passed: Boolean(data.passed),
        score: Number(data.score || 0),
        total: Number(data.total || 3),
        explanations: Array.isArray(data.explanations) ? data.explanations : [],
      });
    } catch (err) {
      alert('Network error grading quiz: ' + (err?.message || 'Try again'));
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleRewardedAdComplete = async ({ rewardAdCompleted, rewardProvider }) => {
    setShowRewardAd(false);
    if (!currentUser) return;
    setClaiming(true);
    try {
      const orderedFallback = activeQuestions.map((_, i) => (answers[i] !== undefined ? answers[i] : -1));
      const res = await callFunction('claimDailyXp', {
        slug: post.slug,
        answers: orderedFallback,
        dwellSeconds: secondsRead,
        rewardAdCompleted,
        rewardProvider,
      });
      const data = res?.data || {};
      if (!data.success) {
        setClaimOutcome({ ok: false, message: data.message || 'Claim could not be completed.' });
        return;
      }
      setAlreadyClaimedToday(true);
      setClaimOutcome({
        ok: true,
        message: `Claimed +${data.xpEarned || 2} XP! (${data.bonusLabel || 'Daily Featured Learn'}) · Current Streak: ${data.newStreak || 1} day(s)`,
      });
    } catch (err) {
      const msg = err?.message || 'Could not record Daily XP claim.';
      if (msg.toLowerCase().includes('already claimed')) setAlreadyClaimedToday(true);
      setClaimOutcome({ ok: false, message: msg });
    } finally {
      setClaiming(false);
    }
  };

  const articleShareUrl = canonicalUrl(`/blog/${encodeURIComponent(post.slug)}`);

  const handleShareArticle = async (platform) => {
    const utmSource = ['x', 'linkedin', 'facebook', 'whatsapp'].includes(platform) ? platform : 'copy';
    const trackedShareUrl = `${articleShareUrl}${articleShareUrl.includes('?') ? '&' : '?'}utm_source=${utmSource}&utm_medium=${platform === 'copy' ? 'share' : 'social'}`;
    const caption = buildArticleShareCaption(post, platform, trackedShareUrl);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(caption);
      }
    } catch (_) {}

    if (platform === 'x') {
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(caption)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('Formatted X post ready (<=280 chars) + tracked link attached.');
      return;
    }
    if (platform === 'linkedin') {
      window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(trackedShareUrl)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('LinkedIn insight copied to clipboard! Paste into your LinkedIn post.');
      return;
    }
    if (platform === 'facebook') {
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(trackedShareUrl)}&quote=${encodeURIComponent(caption)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('Facebook share opened & summary copied.');
      return;
    }
    if (platform === 'whatsapp') {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(caption)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('WhatsApp brief opened.');
      return;
    }
    setShareMsg('Formatted article caption & tracked cover link copied to clipboard!');
  };

  const renderShareCard = (position = 'top') => (
    <div
      key={`share-card-${position}`}
      aria-label={position === 'bottom' ? 'Share this article at end of post' : 'Share this briefing'}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.6rem',
        padding: position === 'bottom' ? '0.85rem 1rem' : '0.6rem 0.9rem',
        borderRadius: 10,
        background: 'var(--deep)',
        border: '1px solid var(--border)',
        marginBottom: position === 'bottom' ? '0.5rem' : '1.25rem',
        marginTop: position === 'bottom' ? '2rem' : 0,
      }}
    >
      <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--muted)' }}>
        {position === 'bottom' ? 'Enjoyed this briefing? Share (with cover card):' : 'Share Brief (with cover card):'}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
        {[
          { id: 'x', label: 'X / Twitter', icon: 'fa-brands fa-x-twitter' },
          { id: 'linkedin', label: 'LinkedIn', icon: 'fa-brands fa-linkedin' },
          { id: 'facebook', label: 'Facebook', icon: 'fa-brands fa-facebook' },
          { id: 'whatsapp', label: 'WhatsApp', icon: 'fa-brands fa-whatsapp' },
          { id: 'copy', label: 'Copy Post', icon: 'fa-regular fa-copy' },
        ].map((btn) => (
          <button
            key={`${position}-${btn.id}`}
            type="button"
            onClick={() => handleShareArticle(btn.id)}
            style={{
              minBlockSize: 30,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.3rem 0.65rem',
              borderRadius: 7,
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              color: 'var(--white)',
              fontSize: '0.73rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <i className={btn.icon} aria-hidden="true" />
            <span>{btn.label}</span>
          </button>
        ))}
      </div>
      {shareMsg && (
        <div role="status" aria-live="polite" style={{ width: '100%', fontSize: '0.74rem', color: '#10b981', fontWeight: 600 }}>
          {shareMsg}
        </div>
      )}
    </div>
  );

  const leftFeatured = featuredPosts.length ? featuredPosts : relatedPosts.slice(0, 3);
  const rightLatest = latestPosts.length ? latestPosts : relatedPosts;
  const leadFeatured = leftFeatured[0] || null;
  const restFeatured = leftFeatured.slice(1, 4);

  return (
    <div className="editorial-page-wrap">
      <link rel="stylesheet" href="/css/blog.css" />
      <link rel="stylesheet" href="/css/editorial.css" />

      <BlogNavHeader
        mode="article"
        activeCat={post.category}
        activeFormat={post.format}
        wide
      />

      <div className="editorial-shell-3col">
        <MarketTickerBar />

        <div className="editorial-grid-3col">
          {/* LEFT RAIL (CoinDesk-style Featured Posts) */}
          <aside ref={leftRailRef} className="editorial-left-rail" aria-label="Featured Posts">
            <div className="editorial-rail-card">
              <div className="rail-section-head">
                <div className="rail-section-title">
                  <i className="fa-solid fa-star" aria-hidden="true" style={{ color: 'var(--orange)' }} />
                  Featured Posts
                </div>
                <Link href="/blog?category=featured" className="rail-section-link">
                  All &rsaquo;
                </Link>
              </div>

              {leadFeatured && (
                <Link
                  href={`/blog/${encodeURIComponent(leadFeatured.slug)}`}
                  className="rail-feat-lead"
                >
                  <div className="rail-feat-thumb">
                    {leadFeatured.cover_image_url ? (
                      <img
                        src={leadFeatured.cover_image_url}
                        alt={leadFeatured.cover_alt || leadFeatured.title}
                        loading="lazy"
                      />
                    ) : (
                      <i className="fa-solid fa-earth-africa" aria-hidden="true" style={{ fontSize: '2rem', color: '#6b8cff' }} />
                    )}
                  </div>
                  <div className="rail-item-kicker">{getCategoryLabel(leadFeatured.category)}</div>
                  <div className="rail-feat-lead-title">{leadFeatured.title}</div>
                  {leadFeatured.excerpt && (
                    <p className="rail-feat-lead-excerpt">{leadFeatured.excerpt}</p>
                  )}
                </Link>
              )}

              {restFeatured.map((feat) => (
                <Link
                  key={`lfeat-${feat.slug}`}
                  href={`/blog/${encodeURIComponent(feat.slug)}`}
                  className="rail-item-link"
                >
                  <div className="rail-item-kicker">{getCategoryLabel(feat.category)}</div>
                  <div className="rail-item-title">{feat.title}</div>
                  <div className="rail-item-meta">
                    {formatShortDate(feat.published_at)} &middot; {feat.read_time}
                  </div>
                </Link>
              ))}
            </div>
          </aside>

          {/* CENTER: Main Open Article */}
          <article className="editorial-article">
            <div className="editorial-breadcrumb" role="navigation" aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              <span aria-hidden="true">/</span>
              <Link href="/blog">Blog</Link>
              <span aria-hidden="true">/</span>
              <Link href={`/blog?category=${encodeURIComponent(post.category)}`} style={{ color: 'var(--white)', fontWeight: 600 }}>
                {getCategoryLabel(post.category)}
              </Link>
            </div>

            <div className="editorial-meta-row">
              <span
                className="editorial-pill"
                style={{ background: fmt.bg, color: fmt.color, border: `1px solid ${fmt.border}` }}
              >
                {fmt.label}
              </span>
              <span
                className="editorial-pill"
                style={{ background: 'var(--blue-dim)', color: 'var(--blue)', border: '1px solid var(--border)' }}
              >
                {getCategoryLabel(post.category)}
              </span>
            {isDailyFeatured && (
              <span
                className="editorial-pill"
                style={{ background: 'rgba(255,138,0,0.14)', color: 'var(--orange)', border: '1px solid rgba(255,138,0,0.35)' }}
              >
                <i className="fa-solid fa-bolt" aria-hidden="true" /> Daily XP Featured Brief (+2 XP)
              </span>
            )}
          </div>

          <h1 className="editorial-h1">{post.title}</h1>
          <p className="editorial-excerpt">{post.excerpt}</p>

          <div className="editorial-byline">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: 'var(--blue-dim)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  color: 'var(--blue)',
                }}
              >
                {(post.author || author.name || 'S')[0]}
              </div>
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--white)' }}>
                  {post.author || author.name}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{author.role}</div>
              </div>
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--muted)', textAlign: 'right' }}>
              {pubDate && <div>Published {pubDate}</div>}
              {updDate && updDate !== pubDate && <div>Updated {updDate}</div>}
              <div>
                {post.read_time} &middot; {post.word_count || 600} words
              </div>
            </div>
          </div>

          {renderShareCard('top')}

          {post.is_sponsored && (
            <div className="editorial-sponsor-banner">
              <strong>
                <i className="fa-solid fa-circle-info" aria-hidden="true" /> Sponsored Partner Disclosure:
              </strong>{' '}
              This spotlight is supported by {post.sponsor_name || 'an ecosystem partner'}. Outbound partner links carry{' '}
              <code>rel=&quot;sponsored&quot;</code> per our{' '}
              <Link href="/editorial-guidelines" style={{ color: 'var(--orange)', fontWeight: 700 }}>
                Editorial Guidelines
              </Link>
              . Educational primers remain editorially independent.
            </div>
          )}

          {post.cover_image_url && (
            <figure className="editorial-cover">
              <img
                src={post.cover_image_url}
                alt={post.cover_alt || post.title}
                loading="eager"
                fetchPriority="high"
              />
              {post.cover_alt && <figcaption>{post.cover_alt}</figcaption>}
            </figure>
          )}

          <AdSlot
            enabled={adsEnabled}
            clientId={monetization?.adsense_client_id}
            slotId={monetization?.slots?.article_top}
            minHeight={90}
          />

          {post.sofe_perspective && (
            <div className="editorial-perspective">
              <div className="editorial-perspective-title">
                <i className="fa-solid fa-compass" aria-hidden="true" /> The Sofe Node Perspective
              </div>
              <p style={{ margin: 0, fontSize: '0.94rem', lineHeight: 1.68, color: 'var(--white)', textWrap: 'pretty' }}>
                {post.sofe_perspective}
              </p>
            </div>
          )}

          <div
            ref={proseRef}
            className="editorial-prose"
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
          />

          {/* ── NON-BLOCKING READ-TO-LEARN TIMER + QUIZ POOL + SPOTLIGHT CLAIM ── */}
          {activeQuestions.length > 0 && (
            <section
              id="daily-learn-quiz"
              style={{
                marginTop: '2.25rem',
                padding: '1.4rem',
                borderRadius: 14,
                background: 'var(--deep)',
                border: '1px solid rgba(20,40,255,0.28)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.75rem' }}>
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--orange)' }}>
                    <i className="fa-solid fa-graduation-cap" aria-hidden="true" /> Read-to-Learn Verification ({poolSize}-Question Pool · Pass 2/3)
                  </div>
                  <h2 style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--white)', margin: '0.2rem 0 0' }}>
                    {isDailyFeatured
                      ? (externalRewardedEnabled ? 'Daily Check-In Quiz + 30s Rewarded Claim (+2 XP)' : `Daily Check-In Quiz + ${spotlightDuration}s Spotlight Claim (+2 XP)`)
                      : 'Comprehension Check'}
                  </h2>
                </div>
                <span
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    padding: '0.3rem 0.7rem',
                    borderRadius: 999,
                    background: dwellComplete ? 'rgba(16,185,129,0.14)' : 'var(--panel)',
                    color: dwellComplete ? '#10b981' : 'var(--orange)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {dwellComplete ? '✓ 90s Active Read Complete' : `Active Read: ${secondsRead}s / ${DWELL_TARGET}s`}
                </span>
              </div>

              {!dwellComplete && (
                <div>
                  <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: '0.65rem' }}>
                    Read the full brief above ({DWELL_TARGET - secondsRead}s remaining) to unlock your 3-question comprehension check.
                  </p>
                  <div style={{ height: 7, borderRadius: 999, background: 'var(--panel)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                    <div style={{ width: `${dwellPct}%`, height: '100%', background: 'linear-gradient(90deg, var(--blue), var(--orange))', transition: 'width 0.4s ease' }} />
                  </div>
                </div>
              )}

              {dwellComplete && (
                <div style={{ marginTop: '0.85rem' }}>
                  {loadingQuiz ? (
                    <p style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>Loading your unique quiz questions…</p>
                  ) : (
                    <>
                      {!quizResult?.passed && activeQuestions.map((q, qi) => {
                        const expItem = quizResult?.explanations?.find((e) => e.questionId === q.id);
                        return (
                          <div
                            key={q.id || qi}
                            style={{
                              padding: '0.95rem',
                              borderRadius: 10,
                              background: 'var(--panel)',
                              border: '1px solid var(--border)',
                              marginBottom: '0.85rem',
                            }}
                          >
                            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.6rem' }}>
                              {qi + 1}. {q.questionText}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                              {(q.options || []).map((opt, oi) => {
                                const picked = answers[qi] === oi;
                                return (
                                  <label
                                    key={oi}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '0.55rem',
                                      fontSize: '0.82rem',
                                      padding: '0.45rem 0.65rem',
                                      borderRadius: 8,
                                      cursor: 'pointer',
                                      background: picked ? 'var(--blue-dim)' : 'transparent',
                                      border: picked ? '1px solid var(--blue)' : '1px solid var(--border)',
                                      color: 'var(--white)',
                                    }}
                                  >
                                    <input
                                      type="radio"
                                      name={`q-${qi}`}
                                      checked={picked}
                                      onChange={() => setAnswers((prev) => ({ ...prev, [qi]: oi }))}
                                    />
                                    <span>{opt}</span>
                                  </label>
                                );
                              })}
                            </div>
                            {expItem && (
                              <div style={{ marginTop: '0.5rem', fontSize: '0.76rem', color: expItem.isCorrect ? '#10b981' : '#f87171' }}>
                                {expItem.isCorrect
                                  ? `✓ ${expItem.explanation || 'Correct!'}`
                                  : `✗ ${expItem.explanation || 'Incorrect — review the article and try again.'}`}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {!quizResult?.passed && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            disabled={submittingQuiz}
                            onClick={handleGradeQuiz}
                            className="btn-primary"
                            style={{ padding: '0.65rem 1.25rem', fontSize: '0.84rem' }}
                          >
                            {submittingQuiz ? 'Grading…' : 'Submit Comprehension Quiz'}
                          </button>

                          {quizResult && !quizResult.passed && (
                            <>
                              <span style={{ fontSize: '0.82rem', color: '#f87171', fontWeight: 600 }}>
                                Scored {quizResult.score}/{quizResult.total}. Need 2/3 to pass.
                              </span>
                              {currentUser && (
                                <button
                                  type="button"
                                  onClick={() => loadServerQuizQuestions(currentUser)}
                                  className="btn-outline"
                                  style={{ padding: '0.5rem 0.95rem', fontSize: '0.8rem' }}
                                >
                                  Retry With 3 New Questions &rarr;
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {quizResult?.passed && (
                        <div style={{ padding: '1rem', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.32)' }}>
                          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#10b981', marginBottom: '0.45rem' }}>
                            ✓ Quiz Passed ({quizResult.score}/{quizResult.total})
                          </div>

                          {!isDailyFeatured ? (
                            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--white)' }}>
                              Nice work! To earn your Daily +2 XP streak check-in today, head to{' '}
                              <Link href="/dashboard" style={{ color: 'var(--orange)', fontWeight: 700 }}>your Dashboard</Link> or open today&apos;s featured brief.
                            </p>
                          ) : !currentUser ? (
                            <div>
                              <p style={{ fontSize: '0.82rem', color: 'var(--white)', marginBottom: '0.65rem' }}>
                                Sign in to complete the {spotlightDuration}s {externalRewardedEnabled ? 'rewarded spot' : 'Sofe Node & Academy Spotlight'} and record your Daily +2 XP streak check-in.
                              </p>
                              <Link href={`/login?next=${encodeURIComponent('/blog/' + post.slug + '?daily_claim=1')}`} className="btn-primary" style={{ fontSize: '0.82rem', padding: '0.55rem 1.1rem' }}>
                                Sign In to Claim +2 XP &rarr;
                              </Link>
                            </div>
                          ) : alreadyClaimedToday || claimOutcome?.ok ? (
                            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#10b981' }}>
                              {claimOutcome?.message || '✓ Daily +2 XP already claimed today (WAT). Come back tomorrow to extend your streak!'}
                            </div>
                          ) : (
                            <div>
                              <p style={{ fontSize: '0.82rem', color: 'var(--white)', marginBottom: '0.65rem' }}>
                                {externalRewardedEnabled
                                  ? 'Final step: watch the 30-second rewarded ad below to unlock today\'s +2 XP and keep your daily streak active.'
                                  : `Final step: view the ${spotlightDuration}-second Sofe Node & Sofe Node Academy Spotlight below to unlock today's +2 XP and keep your daily streak active.`}
                              </p>
                              {!showRewardAd && (
                                <button
                                  type="button"
                                  disabled={claiming}
                                  onClick={() => setShowRewardAd(true)}
                                  className="btn-primary"
                                  style={{ padding: '0.65rem 1.25rem', fontSize: '0.84rem' }}
                                >
                                  {claiming
                                    ? 'Recording XP…'
                                    : externalRewardedEnabled
                                    ? 'Watch 30s Rewarded Ad & Claim +2 XP'
                                    : `View ${spotlightDuration}s Sofe Node Spotlight & Claim +2 XP`}
                                </button>
                              )}
                              {showRewardAd && (
                                <RewardedAdPlayer
                                  durationSec={spotlightDuration}
                                  externalAdsEnabled={externalRewardedEnabled}
                                  adUnitPath={monetization?.slots?.gam_rewarded_unit || ''}
                                  title={externalRewardedEnabled ? 'Daily Featured Claim — 30s Rewarded Ad' : `Daily Featured Claim — ${spotlightDuration}s Sofe Node & Academy Spotlight`}
                                  onComplete={handleRewardedAdComplete}
                                  onCancel={() => setShowRewardAd(false)}
                                />
                              )}
                              {claimOutcome && !claimOutcome.ok && (
                                <p style={{ marginTop: '0.6rem', fontSize: '0.8rem', color: '#f87171', fontWeight: 600 }}>
                                  {claimOutcome.message}
                                </p>
                              )}
                            </div>
                          )}

                          {/* Cross-link blog quiz completion to matching Academy module */}
                          {(() => {
                            const rec = getRecommendedAcademyModule(post);
                            return (
                              <div
                                style={{
                                  marginTop: '0.95rem',
                                  paddingTop: '0.85rem',
                                  borderTop: '1px solid rgba(16,185,129,0.28)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  flexWrap: 'wrap',
                                  gap: '0.65rem',
                                }}
                              >
                                <div style={{ minWidth: 200, flex: '1 1 auto' }}>
                                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--orange)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                                    Continue Learning in Sofe Academy
                                  </div>
                                  <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--white)' }}>{rec.title}</div>
                                  <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{rec.desc}</div>
                                </div>
                                <Link
                                  href={rec.href}
                                  className="btn-outline"
                                  style={{ fontSize: '0.76rem', fontWeight: 700, padding: '0.5rem 0.9rem', textDecoration: 'none', whiteSpace: 'nowrap' }}
                                >
                                  {rec.cta} &rarr;
                                </Link>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </section>
          )}

          <AdSlot
            enabled={adsEnabled}
            clientId={monetization?.adsense_client_id}
            slotId={monetization?.slots?.article_bottom}
            minHeight={250}
          />

          <NewsletterBox source={`article:${post.slug}`} />

          {renderShareCard('bottom')}

          {(post.tags || []).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '2rem' }}>
              {post.tags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    fontSize: '0.74rem',
                    padding: '0.28rem 0.7rem',
                    borderRadius: 999,
                    background: 'var(--deep)',
                    border: '1px solid var(--border)',
                    color: 'var(--muted)',
                  }}
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {Array.isArray(post.corrections) && post.corrections.length > 0 && (
            <section
              style={{
                marginTop: '1.75rem',
                padding: '1rem 1.15rem',
                borderRadius: 10,
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.28)',
              }}
            >
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#f87171', marginBottom: '0.4rem' }}>
                <i className="fa-solid fa-clock-rotate-left" aria-hidden="true" /> Public Corrections Log
              </div>
              <ul style={{ paddingLeft: '1.2rem', margin: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
                {post.corrections.map((entry, idx) => (
                  <li key={idx}>{typeof entry === 'string' ? entry : `${entry.date || ''}: ${entry.note || ''}`}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="editorial-author-box" aria-label="About the Author">
            <div style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--orange)', marginBottom: '0.45rem' }}>
              Author Authority &amp; E-E-A-T Disclosure
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.5rem' }}>
              <div>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--white)', margin: 0 }}>
                  {post.author || author.name}
                </h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--blue)', fontWeight: 600 }}>{author.role}</div>
              </div>
              {author.x_handle && (
                <a
                  href={`https://x.com/${author.x_handle.replace(/^@/, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: '0.78rem', color: 'var(--muted)', textDecoration: 'none' }}
                >
                  @{author.x_handle.replace(/^@/, '')}
                </a>
              )}
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--muted)', lineHeight: 1.65, marginBottom: '0.55rem', textWrap: 'pretty' }}>
              {author.bio}
            </p>
            <p style={{ fontSize: '0.76rem', color: 'var(--muted)', opacity: 0.9, margin: 0 }}>
              <strong>Disclosure:</strong> {author.disclosure} &middot;{' '}
              <Link href="/editorial-guidelines" style={{ color: 'var(--blue)' }}>Read Editorial Standards</Link>
            </p>
          </section>
        </article>

        {/* RIGHT RAIL (Sponsored Top → Latest News → Web3 Glossary) */}
        <aside ref={rightRailRef} className="editorial-right-rail" aria-label="Sponsored, Latest News and Sofe Node Resources">
          {(() => {
            const seen = new Set();
            const cards = [];
            if (post.sidebar_video_ad?.youtube_url) {
              seen.add(post.sidebar_video_ad.youtube_url.trim());
              cards.push({ id: 'post_video', ...post.sidebar_video_ad });
            }
            const globalAds = Array.isArray(monetization?.sidebar_video_ads)
              ? monetization.sidebar_video_ads.filter((a) => a && a.enabled !== false && a.youtube_url)
              : (monetization?.sidebar_video_ad?.enabled && monetization?.sidebar_video_ad?.youtube_url
                  ? [monetization.sidebar_video_ad]
                  : []);
            for (const gAd of globalAds) {
              const key = String(gAd.youtube_url || '').trim();
              if (!key || seen.has(key)) continue;
              seen.add(key);
              cards.push(gAd);
              if (cards.length >= 3) break;
            }
            return cards.map((ad, idx) => (
              <SidebarVideoAdCard key={ad.id || `svad_${idx}`} videoAd={ad} />
            ));
          })()}

          {rightLatest.length > 0 && (
            <div className="editorial-rail-card">
              <div className="rail-section-head">
                <div className="rail-section-title">
                  <span className="coindesk-live-dot" aria-hidden="true" />
                  Latest News
                </div>
                <Link href="/blog?category=news" className="rail-section-link">
                  View all &rsaquo;
                </Link>
              </div>
              <div>
                {rightLatest.slice(0, 6).map((item) => (
                  <Link
                    key={`rlat-${item.slug}`}
                    href={`/blog/${encodeURIComponent(item.slug)}`}
                    className="rail-item-link"
                  >
                    <div className="rail-item-title">{item.title}</div>
                    <div className="rail-item-meta">
                      <span style={{ color: 'var(--orange)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {getCategoryLabel(item.category)}
                      </span>
                      {' '}&middot; {formatShortDate(item.published_at)} &middot; {item.read_time}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="editorial-rail-card">
            <div style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--orange)', marginBottom: '0.6rem' }}>
              Web3 Glossary
            </div>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.5rem', textWrap: 'balance' }}>
              Word of the Day &amp; Dictionary
            </h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--muted)', lineHeight: 1.6, marginBottom: '0.9rem' }}>
              Master daily blockchain terms with African examples and claim optional +1 XP bonus rewards.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <Link href="/glossary" className="btn-primary" style={{ textAlign: 'center', fontSize: '0.8rem', padding: '0.62rem 1rem' }}>
                Open Word of the Day &rarr;
              </Link>
              <Link href="/academy" className="btn-outline" style={{ textAlign: 'center', fontSize: '0.8rem', padding: '0.58rem 1rem' }}>
                Explore Academy
              </Link>
            </div>
          </div>
        </aside>
        </div>
      </div>
    </div>
  );
}
