'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BLOG_CATEGORIES,
  MOBILE_BLOG_MAIN_TABS,
  ARTICLE_FORMATS,
} from '@/lib/editorialData';

const SEO_VERTICAL_PILLS = [
  { label: 'Web3 & Crypto', href: '/blog?category=news', cat: 'news' },
  { label: 'African Tech', href: '/blog?category=africa', cat: 'africa' },
  { label: 'Regulation', href: '/blog?category=research&q=policy', cat: 'research', q: 'policy' },
  { label: 'Bounties & Jobs', href: '/blog?category=career', cat: 'career' },
  { label: 'Beginner Guides', href: '/blog?category=education&format=beginner_primer', cat: 'education', format: 'beginner_primer' },
];

export default function BlogNavHeader({
  mode = 'hub',
  activeCat = 'all',
  activeFormat = 'all',
  searchTerm = '',
  onSelectCategory,
  onSelectFormat,
  onSearchChange,
  wide = false,
}) {
  const router = useRouter();
  const [localSearch, setLocalSearch] = useState(searchTerm || '');

  useEffect(() => {
    setLocalSearch(searchTerm || '');
  }, [searchTerm]);

  const navigateWithParams = (overrides = {}) => {
    const params = new URLSearchParams();
    const nextCat = overrides.category !== undefined ? overrides.category : activeCat;
    const nextFmt = overrides.format !== undefined ? overrides.format : activeFormat;
    const nextQ = overrides.q !== undefined ? overrides.q : localSearch;
    if (nextCat && nextCat !== 'all') params.set('category', nextCat);
    if (nextFmt && nextFmt !== 'all') params.set('format', nextFmt);
    if (nextQ && nextQ.trim()) params.set('q', nextQ.trim());
    const qs = params.toString();
    router.push(qs ? `/blog?${qs}` : '/blog');
  };

  const handleCategoryClick = (catId, e) => {
    if (onSelectCategory) {
      if (e) e.preventDefault();
      onSelectCategory(catId);
    } else if (e) {
      e.preventDefault();
      navigateWithParams({ category: catId, format: 'all' });
    }
  };

  const handleMobileTabClick = (catId) => {
    if (onSelectCategory) {
      onSelectCategory(activeCat === catId ? 'all' : catId);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else {
      navigateWithParams({ category: catId, format: 'all' });
    }
  };

  const handleFormatClick = (fmtId) => {
    if (onSelectFormat) {
      onSelectFormat(fmtId);
    } else {
      navigateWithParams({ format: fmtId });
    }
  };

  const handleSearchInput = (e) => {
    const val = e.target.value;
    setLocalSearch(val);
    if (onSearchChange) {
      onSearchChange(val);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (onSearchChange) {
      onSearchChange(localSearch);
    } else {
      navigateWithParams({ q: localSearch });
    }
  };

  return (
    <>
      <header className={`blog-nav-header ${wide ? 'is-wide' : ''} ${mode === 'hub' ? 'is-hub' : 'is-article'}`} aria-label="Blog navigation">
        <div className="blog-nav-inner">
          {/* Mobile Top Row: Brand LEFT next to Search RIGHT */}
          <div className="blog-mob-top-row">
            <div className="blog-mob-brand-left">
              {mode === 'article' ? (
                <Link href="/blog" className="blog-back-link">
                  <i className="fa-solid fa-arrow-left" aria-hidden="true" />
                  <span>Blog</span>
                </Link>
              ) : (
                <span className="blog-nav-title blog-nav-title-mob">
                  Sofe Node <span>Blog</span>
                </span>
              )}
            </div>
            <form
              className="blog-mob-search-form"
              onSubmit={handleSearchSubmit}
              role="search"
              aria-label="Search blog articles"
            >
              <i className="fa-solid fa-magnifying-glass blog-nav-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={localSearch}
                onChange={handleSearchInput}
                placeholder="Search…"
                aria-label="Search blog articles mobile"
                className="blog-nav-search-input"
              />
            </form>
          </div>

          {/* Hub Header Row (Desktop: brand pill left + H1 & subheadline right) */}
          {mode === 'hub' ? (
            <div className="blog-hub-hero-row">
              <div className="blog-hub-brand-pill">
                <i className="fa-solid fa-newspaper" aria-hidden="true" />
                <span>Sofe Node <strong>Blog</strong></span>
              </div>
              <div className="blog-hub-heading-col">
                <h1 className="blog-hub-h1">
                  High-Signal <span>Web3 &amp; Tech Intelligence</span> for Africa
                </h1>
                <p className="blog-hub-sub">
                  Sharp reporting across African tech startups, blockchain infrastructure, AI, and Web3 careers.
                </p>
                <div className="blog-seo-pills" role="navigation" aria-label="Explore core topics">
                  {SEO_VERTICAL_PILLS.map((pill) => (
                    <Link
                      key={pill.label}
                      href={pill.href}
                      className="blog-seo-pill"
                      onClick={(e) => {
                        if (onSelectCategory) {
                          e.preventDefault();
                          onSelectCategory(pill.cat);
                          if (pill.format && onSelectFormat) onSelectFormat(pill.format);
                          else if (onSelectFormat) onSelectFormat('all');
                          if (pill.q && onSearchChange) onSearchChange(pill.q);
                          else if (onSearchChange) onSearchChange('');
                        }
                      }}
                    >
                      {pill.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="blog-article-back-row-desk">
              <Link href="/blog" className="blog-back-link">
                <i className="fa-solid fa-arrow-left" aria-hidden="true" />
                <span>Back to Sofe Node Blog</span>
              </Link>
            </div>
          )}

          {/* Desktop Row 2: Search FAR LEFT + Main Categories CENTERED */}
          <div className="blog-controls-row-desk">
            <form
              className="blog-nav-search-form"
              onSubmit={handleSearchSubmit}
              role="search"
              aria-label="Search blog articles"
            >
              <i className="fa-solid fa-magnifying-glass blog-nav-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={localSearch}
                onChange={handleSearchInput}
                placeholder="Search articles…"
                aria-label="Search blog articles"
                className="blog-nav-search-input"
              />
            </form>

            <div className="blog-nav-cats-desktop" role="navigation" aria-label="Blog categories">
              {BLOG_CATEGORIES.map((cat) => {
                const isActive = activeCat === cat.id;
                const href = cat.id === 'all' ? '/blog' : `/blog?category=${encodeURIComponent(cat.id)}`;
                return (
                  <Link
                    key={cat.id}
                    href={href}
                    onClick={(e) => handleCategoryClick(cat.id, e)}
                    className={`blog-nav-cat-btn ${isActive ? 'active' : ''}${cat.id === 'featured' ? ' is-featured' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {cat.id === 'featured' && (
                      <i className="fa-solid fa-star" aria-hidden="true" style={{ fontSize: '0.66rem' }} />
                    )}
                    <span>{cat.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="blog-controls-spacer" aria-hidden="true" />
          </div>

          {/* Row 3: Sub-Categories (Format pills — visible on BOTH desktop & mobile top) */}
          <div className="blog-nav-sub-row" role="navigation" aria-label="Article formats and sub-categories">
            {activeCat !== 'all' && (
              <button
                type="button"
                onClick={() => handleCategoryClick('all')}
                className="blog-sub-pill blog-sub-reset-mob"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true" /> All Categories
              </button>
            )}
            <button
              type="button"
              onClick={() => handleFormatClick('all')}
              className={`blog-sub-pill ${activeFormat === 'all' ? 'active' : ''}`}
            >
              All Formats
            </button>
            {Object.entries(ARTICLE_FORMATS).map(([fId, meta]) => {
              const isActive = activeFormat === fId;
              return (
                <button
                  key={fId}
                  type="button"
                  onClick={() => handleFormatClick(fId)}
                  className={`blog-sub-pill ${isActive ? 'active' : ''}`}
                  style={
                    isActive
                      ? { background: meta.bg, borderColor: meta.border, color: meta.color }
                      : undefined
                  }
                  title={fId === 'beginner_primer' ? 'Education · Beginner Primer' : meta.label}
                >
                  {meta.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleCategoryClick('announcements')}
              className={`blog-sub-pill ${activeCat === 'announcements' ? 'active is-announce' : ''}`}
            >
              <i className="fa-solid fa-bullhorn" aria-hidden="true" style={{ fontSize: '0.64rem' }} /> Announcements
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation Bar (Main Categories) */}
      <div className="blog-mobile-bottom-nav" role="navigation" aria-label="Mobile blog categories">
        {MOBILE_BLOG_MAIN_TABS.map((cat) => {
          const isActive =
            activeCat === cat.id ||
            (cat.id === 'news' && (activeCat === 'web3' || activeCat === 'policy')) ||
            (cat.id === 'research' && activeCat === 'defi');
          return (
            <button
              key={`mob-${cat.id}`}
              type="button"
              onClick={() => handleMobileTabClick(cat.id)}
              className={`blog-mob-tab ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              <i className={cat.icon} aria-hidden="true" />
              <span>{cat.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
