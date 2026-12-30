'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BLOG_CATEGORIES,
  MOBILE_BLOG_MAIN_TABS,
  ARTICLE_FORMATS,
} from '@/lib/editorialData';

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

  const handleCategoryClick = (catId) => {
    if (onSelectCategory) {
      onSelectCategory(catId);
    } else {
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
      <header className={`blog-nav-header ${wide ? 'is-wide' : ''}`} aria-label="Blog navigation">
        <div className="blog-nav-inner">
          {/* Row 1: Brand/Back + Main Categories (desktop) + Horizontal Search */}
          <div className="blog-nav-main-row">
            <div className="blog-nav-brand-slot">
              {mode === 'article' ? (
                <Link href="/blog" className="blog-back-link">
                  <i className="fa-solid fa-arrow-left" aria-hidden="true" />
                  <span className="blog-back-text-desk">Back to Blog</span>
                  <span className="blog-back-text-mob">Blog</span>
                </Link>
              ) : (
                <h1 className="blog-nav-title">
                  Sofe Node <span>Blog</span>
                </h1>
              )}
            </div>

            <div className="blog-nav-cats-desktop" role="navigation" aria-label="Blog categories">
              {BLOG_CATEGORIES.map((cat) => {
                const isActive = activeCat === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategoryClick(cat.id)}
                    className={`blog-nav-cat-btn ${isActive ? 'active' : ''}${cat.id === 'featured' ? ' is-featured' : ''}`}
                    aria-pressed={isActive}
                  >
                    {cat.id === 'featured' && (
                      <i className="fa-solid fa-star" aria-hidden="true" style={{ fontSize: '0.66rem' }} />
                    )}
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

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
          </div>

          {/* Row 2: Sub-Categories (Format pills — visible on BOTH desktop & mobile top!) */}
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

      {/* Mobile Fixed Bottom Navigation Bar (Main Categories — mirrors Student Dashboard) */}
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
