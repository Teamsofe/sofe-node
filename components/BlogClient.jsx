'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { db, collection, query, where, getDocs } from '@/lib/firebase';
import {
  STARTER_POSTS,
  BLOG_CATEGORIES,
  ARTICLE_FORMATS,
  normalizePostDoc,
  isPostLiveNow,
  resolveActiveHeroSlug,
} from '@/lib/editorialData';
import AdSlot from '@/components/AdSlot';
import MarketTickerBar from '@/components/MarketTickerBar';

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
    try {
      const catParam = (new URLSearchParams(window.location.search).get('category') || '').trim().toLowerCase();
      if (catParam && BLOG_CATEGORIES.some((c) => c.id === catParam)) {
        setActiveCat(catParam);
      }
    } catch (_) {}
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
      if (activeCat !== 'all' && p.category !== activeCat) return false;
      if (activeFormat !== 'all' && p.format !== activeFormat) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        (p.tags || []).some((t) => String(t).toLowerCase().includes(q))
      );
    });
  }, [posts, activeCat, activeFormat, searchTerm]);

  const adsEnabled = Boolean(monetization?.global_enabled && monetization?.templates?.blog_hub);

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

      <section
        className="blog-hero"
        style={{
          padding: '8.75rem 1.5rem 2.25rem',
          textAlign: 'center',
          background: 'radial-gradient(circle at 50% 20%, rgba(20,40,255,.12), transparent 60%)',
        }}
      >
        <div
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            letterSpacing: '0.15em',
            textTransform: 'uppercase',
            color: 'var(--orange)',
            marginBottom: '0.7rem',
          }}
        >
          Sofe Node Intelligence &amp; Editorial
        </div>
        <h1
          style={{
            fontSize: 'clamp(2rem, 5vw, 3.1rem)',
            fontWeight: 800,
            color: 'var(--white)',
            marginBottom: '0.8rem',
            lineHeight: 1.12,
            textWrap: 'balance',
          }}
        >
          Web3 Insights for <span style={{ color: 'var(--orange)' }}>Africa</span>
        </h1>
        <p
          style={{
            fontSize: '0.96rem',
            color: 'var(--muted)',
            maxWidth: 620,
            margin: '0 auto 1.65rem',
            lineHeight: 1.65,
            textWrap: 'pretty',
          }}
        >
          Deep dives, beginner security primers, regional stablecoin analysis, and career playbooks — written with verifiable builder context.
        </p>

        <div style={{ maxWidth: 460, margin: '0 auto 1.5rem' }}>
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search articles, topics, or tags…"
            aria-label="Search blog articles"
            style={{
              width: '100%',
              padding: '0.68rem 1.1rem',
              borderRadius: 999,
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              color: 'var(--white)',
              fontSize: '0.86rem',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '0.75rem' }}>
          {BLOG_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCat(cat.id)}
              className={`blog-cat-btn ${activeCat === cat.id ? 'active' : ''}`}
              style={{
                background: activeCat === cat.id ? 'var(--blue)' : 'var(--panel)',
                border: activeCat === cat.id ? '1px solid var(--blue)' : '1px solid var(--border)',
                color: activeCat === cat.id ? '#ffffff' : 'var(--white)',
                borderRadius: 50,
                padding: '0.45rem 1.05rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={() => setActiveFormat('all')}
            style={{
              background: 'transparent',
              border: 'none',
              color: activeFormat === 'all' ? 'var(--orange)' : 'var(--muted)',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
              padding: '0.2rem 0.55rem',
            }}
          >
            All Formats
          </button>
          {Object.entries(ARTICLE_FORMATS).map(([fId, meta]) => (
            <button
              key={fId}
              type="button"
              onClick={() => setActiveFormat(fId)}
              style={{
                background: activeFormat === fId ? meta.bg : 'transparent',
                border: activeFormat === fId ? `1px solid ${meta.border}` : '1px solid transparent',
                color: activeFormat === fId ? meta.color : 'var(--muted)',
                borderRadius: 999,
                fontSize: '0.72rem',
                fontWeight: 600,
                cursor: 'pointer',
                padding: '0.2rem 0.65rem',
              }}
            >
              {meta.label}
            </button>
          ))}
        </div>
      </section>

      <section style={{ maxWidth: 1200, margin: '0 auto', padding: '1rem 1.5rem 5rem' }}>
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
              gap: '0.85rem',
              flexWrap: 'wrap',
              padding: '0.7rem 1rem',
              borderRadius: 12,
              background: 'var(--panel)',
              border: '1px solid rgba(255,138,0,0.3)',
              marginBottom: '1.5rem',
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
                {activeSlide.category}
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

        {heroPost && activeCat === 'all' && activeFormat === 'all' && !searchTerm.trim() && (
          <Link
            href={`/blog/${encodeURIComponent(heroPost.slug)}`}
            className="featured-post"
            style={{ textDecoration: 'none', marginBottom: '2.25rem' }}
          >
            <div className="feat-img">
              {heroPost.cover_image_url ? (
                <img
                  src={heroPost.cover_image_url}
                  alt={heroPost.cover_alt || heroPost.title}
                  loading="eager"
                  fetchPriority="high"
                  style={{ width: '100%', height: '100%', minHeight: 300, objectFit: 'cover', position: 'relative', zIndex: 1 }}
                />
              ) : (
                <span className="feat-img-emoji" aria-hidden="true">
                  <i className="fa-solid fa-earth-africa" style={{ color: '#6b8cff' }} />
                </span>
              )}
            </div>
            <div className="feat-content">
              <div>
                <div className="feat-meta">
                  <span
                    className="post-cat"
                    style={{
                      background: 'rgba(255,138,0,0.14)',
                      color: 'var(--orange)',
                      border: '1px solid rgba(255,138,0,0.35)',
                    }}
                  >
                    <i className="fa-solid fa-star" aria-hidden="true" /> Featured Briefing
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
                <h2 style={{ textWrap: 'balance' }}>{heroPost.title}</h2>
                <p style={{ textWrap: 'pretty' }}>{heroPost.excerpt}</p>
              </div>
              <div className="feat-footer">
                <div className="author-row">
                  <div className="author-avatar">{(heroPost.author || 'S')[0]}</div>
                  <div>
                    <div className="author-name">{heroPost.author}</div>
                    <div className="read-time">{heroPost.read_time}</div>
                  </div>
                </div>
                <span className="read-btn">
                  Read Full Briefing <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </span>
              </div>
            </div>
          </Link>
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
                          {p.category}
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
