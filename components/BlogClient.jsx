'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { db, collection, query, where, getDocs } from '@/lib/firebase';
import {
  STARTER_POSTS,
  BLOG_CATEGORIES,
  ARTICLE_FORMATS,
  getCategoryLabel,
  matchesBlogCategory,
  normalizePostDoc,
  isPostLiveNow,
  resolveActiveHeroSlug,
} from '@/lib/editorialData';
import AdSlot from '@/components/AdSlot';
import MarketTickerBar from '@/components/MarketTickerBar';
import BlogNavHeader from '@/components/BlogNavHeader';
import SidebarVideoAdCard from '@/components/SidebarVideoAdCard';

function formatDate(iso) {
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

export default function BlogClient({ initialPosts = [], merchandising = {}, monetization = {} }) {
  const seed = useMemo(
    () => (initialPosts.length ? initialPosts : STARTER_POSTS.map((p) => normalizePostDoc(p.id, p))),
    [initialPosts]
  );
  const [posts, setPosts] = useState(seed);
  const [activeCat, setActiveCat] = useState('all');
  const [activeFormat, setActiveFormat] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [slideMode, setSlideMode] = useState('featured'); // featured | trending | most_read
  const [slideIdx, setSlideIdx] = useState(0);
  const [slidePaused, setSlidePaused] = useState(false);

  useEffect(() => {
    const syncFromUrl = () => {
      try {
        const sp = new URLSearchParams(window.location.search);
        const catParam = (sp.get('category') || '').trim().toLowerCase();
        const fmtParam = (sp.get('format') || '').trim().toLowerCase();
        const qParam = (sp.get('q') || '').trim();
        const validCats = new Set([
          ...BLOG_CATEGORIES.map((c) => c.id),
          'announcements',
          'web3',
          'defi',
          'policy',
        ]);
        if (catParam && validCats.has(catParam)) {
          setActiveCat(catParam);
        } else if (!catParam) {
          setActiveCat('all');
        }
        if (fmtParam && fmtParam in ARTICLE_FORMATS) {
          setActiveFormat(fmtParam);
        } else if (!fmtParam) {
          setActiveFormat('all');
        }
        if (qParam) {
          setSearchTerm(qParam);
        }
      } catch (_) {}
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  useEffect(() => {
    document.body.classList.add('blog-page-has-bottom-nav');
    return () => document.body.classList.remove('blog-page-has-bottom-nav');
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function refreshFromFirestore() {
      try {
        const snap = await getDocs(
          query(collection(db, 'blog'), where('status', 'in', ['published', 'scheduled']))
        );
        if (cancelled || snap.empty) return;
        const map = new Map();
        for (const s of seed) map.set(s.slug, s);
        snap.docs.forEach((d) => {
          const norm = normalizePostDoc(d.id, d.data());
          if (isPostLiveNow(norm)) map.set(norm.slug, norm);
        });
        const merged = Array.from(map.values()).sort((a, b) => {
          if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
          return new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime();
        });
        setPosts(merged);
      } catch (_) {}
    }
    refreshFromFirestore();
    return () => { cancelled = true; };
  }, [seed]);

  const activeHeroSlug = useMemo(
    () => resolveActiveHeroSlug(merchandising, posts),
    [merchandising, posts]
  );

  const heroPost = useMemo(() => {
    const bySlug = posts.find((p) => p.slug === activeHeroSlug);
    return bySlug || posts.find((p) => p.is_featured) || posts[0] || null;
  }, [posts, activeHeroSlug]);

  const latestNewsPosts = useMemo(() => {
    return [...posts]
      .sort((a, b) => new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime())
      .slice(0, 3);
  }, [posts]);

  const slideshowPosts = useMemo(() => {
    const list = [...posts];
    if (slideMode === 'most_read') {
      return list
        .sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0))
        .slice(0, 5);
    }
    if (slideMode === 'trending') {
      return list
        .sort((a, b) => new Date(b.updated_at || b.published_at || 0).getTime() - new Date(a.updated_at || a.published_at || 0).getTime())
        .slice(0, 5);
    }
    // featured mode: hero first, then featured flags, then latest
    const featured = list.filter((p) => p.is_featured || p.slug === heroPost?.slug);
    const rest = list.filter((p) => !featured.some((f) => f.slug === p.slug));
    return [...featured, ...rest].slice(0, 5);
  }, [posts, slideMode, heroPost]);

  useEffect(() => {
    setSlideIdx(0);
  }, [slideMode]);

  useEffect(() => {
    if (slidePaused || slideshowPosts.length <= 1) return;
    const iv = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slideshowPosts.length);
    }, 6000);
    return () => clearInterval(iv);
  }, [slidePaused, slideshowPosts.length]);

  const activeSlide = slideshowPosts[slideIdx % Math.max(1, slideshowPosts.length)] || null;

  const dailyBriefs = useMemo(
    () => posts.filter((p) => p.format === 'daily_brief').slice(0, 3),
    [posts]
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return posts.filter((p) => {
      if (!matchesBlogCategory(p, activeCat, activeHeroSlug)) return false;
      if (activeFormat !== 'all' && p.format !== activeFormat) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        getCategoryLabel(p.category).toLowerCase().includes(q) ||
        (p.tags || []).some((t) => String(t).toLowerCase().includes(q))
      );
    });
  }, [posts, activeCat, activeFormat, searchTerm, activeHeroSlug]);

  const adsEnabled = Boolean(monetization?.global_enabled && monetization?.templates?.blog_hub);
  const isDefaultView = activeCat === 'all' && activeFormat === 'all' && !searchTerm.trim();

  return (
    <div
      className="blog-page-root"
      style={{
        background: 'var(--black)',
        color: 'var(--white)',
        minHeight: '100vh',
        fontFamily: 'Poppins, sans-serif',
      }}
    >
      <link rel="stylesheet" href="/css/blog.css" />

      <BlogNavHeader
        mode="hub"
        activeCat={activeCat}
        activeFormat={activeFormat}
        searchTerm={searchTerm}
        onSelectCategory={(catId) => setActiveCat(catId)}
        onSelectFormat={(fmtId) => setActiveFormat(fmtId)}
        onSearchChange={(val) => setSearchTerm(val)}
      />

      <section style={{ maxWidth: 1280, margin: '0 auto', padding: '0.6rem 1.25rem 5rem' }}>
        <MarketTickerBar />

        {activeSlide && (
          <div
            onMouseEnter={() => setSlidePaused(true)}
            onMouseLeave={() => setSlidePaused(false)}
            onFocus={() => setSlidePaused(true)}
            onBlur={() => setSlidePaused(false)}
            role="region"
            aria-label="Trending, featured and most read posts slideshow"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
              padding: '0.45rem 0.85rem',
              borderRadius: 12,
              background: 'var(--panel)',
              border: '1px solid rgba(255,138,0,0.3)',
              marginBottom: '0.75rem',
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              {[
                { id: 'featured', label: 'Featured' },
                { id: 'trending', label: 'Trending' },
                { id: 'most_read', label: 'Most Read' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSlideMode(m.id)}
                  style={{
                    minBlockSize: 28,
                    padding: '0.25rem 0.7rem',
                    borderRadius: 999,
                    border: slideMode === m.id ? '1px solid var(--orange)' : '1px solid var(--border)',
                    background: slideMode === m.id ? 'var(--orange-dim)' : 'transparent',
                    color: slideMode === m.id ? 'var(--orange)' : 'var(--muted)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <Link
              href={`/blog/${encodeURIComponent(activeSlide.slug)}`}
              style={{
                flex: '1 1 260px',
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                textDecoration: 'none',
                color: 'var(--white)',
              }}
            >
              <span
                style={{
                  fontSize: '0.66rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  color: 'var(--blue)',
                  background: 'var(--blue-dim)',
                  padding: '0.2rem 0.55rem',
                  borderRadius: 6,
                  flexShrink: 0,
                }}
              >
                {getCategoryLabel(activeSlide.category)}
              </span>
              <span
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  color: 'var(--white)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeSlide.title}
              </span>
              <span style={{ fontSize: '0.72rem', color: 'var(--muted)', flexShrink: 0 }}>
                {activeSlide.read_time}
                {Number(activeSlide.views) > 0 ? ` · ${Number(activeSlide.views).toLocaleString('en-NG')} views` : ''}
              </span>
            </Link>

            {slideshowPosts.length > 1 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                <button
                  type="button"
                  aria-label="Previous post"
                  onClick={() => setSlideIdx((prev) => (prev - 1 + slideshowPosts.length) % slideshowPosts.length)}
                  style={{
                    minBlockSize: 28,
                    minInlineSize: 28,
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'var(--deep)',
                    color: 'var(--white)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                  }}
                >
                  &lsaquo;
                </button>
                <span style={{ fontSize: '0.7rem', color: 'var(--muted)', minWidth: 28, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                  {(slideIdx % slideshowPosts.length) + 1}/{slideshowPosts.length}
                </span>
                <button
                  type="button"
                  aria-label="Next post"
                  onClick={() => setSlideIdx((prev) => (prev + 1) % slideshowPosts.length)}
                  style={{
                    minBlockSize: 28,
                    minInlineSize: 28,
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'var(--deep)',
                    color: 'var(--white)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                  }}
                >
                  &rsaquo;
                </button>
              </div>
            )}
          </div>
        )}

        {isDefaultView && heroPost && (
          <div className="blog-coindesk-masthead">
            {/* LEFT: Featured Post */}
            <Link
              href={`/blog/${encodeURIComponent(heroPost.slug)}`}
              className="coindesk-featured-card"
            >
              <div className="coindesk-featured-head">
                <div className="feat-meta" style={{ marginBottom: 0 }}>
                  <span
                    className="post-cat"
                    style={{
                      background: 'rgba(255,138,0,0.14)',
                      color: 'var(--orange)',
                      border: '1px solid rgba(255,138,0,0.35)',
                    }}
                  >
                    <i className="fa-solid fa-star" aria-hidden="true" /> Featured
                  </span>
                  <span
                    className="post-cat"
                    style={{
                      background: (ARTICLE_FORMATS[heroPost.format] || ARTICLE_FORMATS.deep_dive).bg,
                      color: (ARTICLE_FORMATS[heroPost.format] || ARTICLE_FORMATS.deep_dive).color,
                      border: `1px solid ${(ARTICLE_FORMATS[heroPost.format] || ARTICLE_FORMATS.deep_dive).border}`,
                    }}
                  >
                    {(ARTICLE_FORMATS[heroPost.format] || ARTICLE_FORMATS.deep_dive).label}
                  </span>
                  <span className="post-date">{formatDate(heroPost.published_at)}</span>
                </div>
                <h2>{heroPost.title}</h2>
                <p>{heroPost.excerpt}</p>
              </div>

              <div className="coindesk-featured-media">
                {heroPost.cover_image_url ? (
                  <img
                    src={heroPost.cover_image_url}
                    alt={heroPost.cover_alt || heroPost.title}
                    loading="eager"
                    fetchPriority="high"
                  />
                ) : (
                  <i className="fa-solid fa-earth-africa" aria-hidden="true" style={{ fontSize: '4.5rem', color: '#6b8cff' }} />
                )}
              </div>

              <div className="coindesk-featured-foot">
                <div className="author-row">
                  <div className="author-avatar">{(heroPost.author || 'S')[0]}</div>
                  <div>
                    <div className="author-name">{heroPost.author}</div>
                    <div className="read-time">{getCategoryLabel(heroPost.category)} &middot; {heroPost.read_time}</div>
                  </div>
                </div>
                <span className="read-btn">
                  Read Full Briefing <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </span>
              </div>
            </Link>

            {/* RIGHT: Sponsored Video Ad (Top) + Latest News Feed */}
            <aside className="coindesk-latest-card" aria-label="Sponsored and Latest News">
              {(() => {
                const activeAds = Array.isArray(monetization?.sidebar_video_ads)
                  ? monetization.sidebar_video_ads.filter((a) => a && a.enabled !== false && a.youtube_url).slice(0, 1)
                  : (monetization?.sidebar_video_ad?.enabled && monetization?.sidebar_video_ad?.youtube_url
                      ? [monetization.sidebar_video_ad]
                      : []);
                if (!activeAds.length) return null;
                return (
                  <div style={{ marginBottom: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    {activeAds.map((ad, idx) => (
                      <SidebarVideoAdCard key={ad.id || `hub_svad_${idx}`} videoAd={ad} />
                    ))}
                  </div>
                );
              })()}
              <div className="coindesk-latest-head">
                <div className="coindesk-latest-title">
                  <span className="coindesk-live-dot" aria-hidden="true" />
                  Latest News
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCat('news')}
                  className="coindesk-latest-more"
                >
                  View all &rsaquo;
                </button>
              </div>
              <div className="coindesk-latest-list">
                {latestNewsPosts.map((item) => (
                  <Link
                    key={`latest-${item.slug}`}
                    href={`/blog/${encodeURIComponent(item.slug)}`}
                    className="coindesk-latest-item"
                  >
                    <div className="coindesk-latest-item-title">{item.title}</div>
                    <div className="coindesk-latest-item-meta">
                      <span className="coindesk-latest-item-cat">{getCategoryLabel(item.category)}</span>
                      <span>&middot;</span>
                      <span>{formatDate(item.published_at)}</span>
                      <span>&middot;</span>
                      <span>{item.read_time}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </aside>
          </div>
        )}

        <AdSlot
          enabled={adsEnabled}
          clientId={monetization?.adsense_client_id}
          slotId={monetization?.slots?.blog_hub_top}
          minHeight={90}
        />

        {dailyBriefs.length > 0 && activeCat === 'all' && activeFormat === 'all' && !searchTerm.trim() && (
          <section
            aria-label="Daily 24h Trending Crypto Briefs"
            style={{
              background: 'var(--panel)',
              border: '1px solid rgba(245,158,11,0.35)',
              borderRadius: 14,
              padding: '1.15rem 1.25rem',
              marginBottom: '2rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.9rem' }}>
              <div>
                <span style={{ fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#F59E0B' }}>
                  <i className="fa-solid fa-bolt" aria-hidden="true" /> Daily Crypto Pulse (24h Briefs)
                </span>
                <h2 style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--white)', marginTop: '0.15rem' }}>
                  Today&apos;s 3 Trending News Breakdowns for African Builders
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveFormat('daily_brief')}
                style={{
                  background: 'transparent',
                  border: '1px solid rgba(245,158,11,0.4)',
                  color: '#F59E0B',
                  borderRadius: 999,
                  padding: '0.32rem 0.85rem',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Filter Daily Briefs &rarr;
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.9rem' }}>
              {dailyBriefs.map((dbItem) => (
                <Link
                  key={`db-${dbItem.slug}`}
                  href={`/blog/${encodeURIComponent(dbItem.slug)}`}
                  style={{
                    textDecoration: 'none',
                    background: 'var(--deep)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    padding: '0.95rem 1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.55rem',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#F59E0B', marginBottom: '0.3rem', textTransform: 'uppercase' }}>
                      {dbItem.active_pillar ? `${dbItem.active_pillar} Pillar` : 'Daily 24h Brief'} · {dbItem.read_time}
                    </div>
                    <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--white)', lineHeight: 1.35 }}>
                      {dbItem.title}
                    </h3>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--orange)', fontWeight: 600 }}>
                    Read &amp; Take Quiz &rarr;
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {filtered.length === 0 ? (
          <div
            style={{
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: '2.5rem',
              textAlign: 'center',
              color: 'var(--muted)',
            }}
          >
            No matching articles found. Try clearing your filter or search query.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1.5rem' }}>
            {filtered.map((p) => {
              const fmt = ARTICLE_FORMATS[p.format] || ARTICLE_FORMATS.deep_dive;
              return (
                <Link
                  key={p.id || p.slug}
                  href={`/blog/${encodeURIComponent(p.slug)}`}
                  className="blog-card"
                  style={{
                    textDecoration: 'none',
                    background: 'var(--panel)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    transition: 'border-color 0.2s, transform 0.2s',
                  }}
                >
                  {p.cover_image_url && (
                    <div style={{ height: 175, overflow: 'hidden', borderBottom: '1px solid var(--border)' }}>
                      <img
                        src={p.cover_image_url}
                        alt={p.cover_alt || p.title}
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                  )}
                  <div style={{ padding: '1.4rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.8rem' }}>
                        <span
                          style={{
                            background: fmt.bg,
                            color: fmt.color,
                            border: `1px solid ${fmt.border}`,
                            padding: '0.2rem 0.6rem',
                            borderRadius: 999,
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                          }}
                        >
                          {fmt.label}
                        </span>
                        <span
                          style={{
                            background: 'rgba(20,40,255,0.12)',
                            color: 'var(--blue)',
                            border: '1px solid rgba(20,40,255,0.25)',
                            padding: '0.2rem 0.55rem',
                            borderRadius: 4,
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                          }}
                        >
                          {getCategoryLabel(p.category)}
                        </span>
                      </div>

                      <h2 style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.55rem', lineHeight: 1.35, textWrap: 'balance' }}>
                        {p.title}
                      </h2>

                      <p style={{ fontSize: '0.82rem', color: 'var(--muted)', lineHeight: 1.65, marginBottom: '1.25rem', textWrap: 'pretty' }}>
                        {p.excerpt}
                      </p>
                    </div>

                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--muted)' }}>
                      <div>
                        <strong style={{ color: 'var(--white)' }}>{p.author}</strong> &middot; {formatDate(p.published_at)}
                      </div>
                      <span style={{ color: 'var(--blue)', fontWeight: 600 }}>{p.read_time}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
