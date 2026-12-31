'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { db, auth, onAuthStateChanged, collection, query, where, getDocs } from '@/lib/firebase';

const FILTERS = [
  { id: 'all', label: 'All Courses' },
  { id: 'foundation', label: 'Foundation' },
  { id: 'development', label: 'Development' },
  { id: 'data-security', label: 'Data & Security' },
  { id: 'ai-automation', label: 'AI & Automation' },
  { id: 'design', label: 'Design' },
  { id: 'management', label: 'Management' },
  { id: 'growth-media', label: 'Growth & Media' },
  { id: 'trading', label: 'Trading' },
  { id: 'executive', label: 'Executive' },
];

export default function AcademyClient() {
  const [courses, setCourses] = useState([]);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [userEnrolments, setUserEnrolments] = useState([]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const trackParam = (sp.get('track') || '').trim().toLowerCase();
      if (trackParam && FILTERS.some((f) => f.id === trackParam)) {
        setActiveFilter(trackParam);
      }
      const qParam = (sp.get('q') || '').trim();
      if (qParam) setSearchQuery(qParam);
    } catch (_) {}
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const snap = await getDocs(query(collection(db, 'enrolments'), where('user_id', '==', user.uid)));
          const activeDocs = snap.docs.filter((d) => d.data().status === 'active' || d.data().status === 'completed');
          const ids = activeDocs.map((d) => d.data().course_id);
          const hasTrack = activeDocs.some((d) => d.data().course_id !== 'foundation' && d.data().tier !== 'executive');
          if (hasTrack && !ids.includes('foundation')) {
            ids.push('foundation');
          }
          setUserEnrolments(ids);
        } catch (e) {}
      }
      fetchCourses();
    });

    return () => unsub();
  }, []);

  const fetchCourses = async () => {
    setLoading(true);
    try {
      let list = [];
      try {
        const snap = await getDocs(query(collection(db, 'courses'), where('status', '==', 'published')));
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        const snap = await getDocs(collection(db, 'courses'));
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      list.sort((a, b) => (a.display_order || 99) - (b.display_order || 99));
      setCourses(list);
    } catch (e) {
      console.error('Error fetching courses:', e);
    } finally {
      setLoading(false);
    }
  };

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      let matchesTrack = true;
      if (activeFilter === 'foundation' || activeFilter === 'executive') {
        matchesTrack = c.tier === activeFilter;
      } else if (activeFilter !== 'all') {
        const track = (c.track || '').toLowerCase().replace(/\s+/g, '-').replace(/&/g, '');
        matchesTrack = track === activeFilter;
      }
      if (!matchesTrack) return false;
      if (!q) return true;
      const tagsText = Array.isArray(c.tags) ? c.tags.join(' ') : String(c.tags || '');
      const haystack = `${c.title || ''} ${c.subtitle || ''} ${c.description || ''} ${c.track || ''} ${c.tier || ''} ${tagsText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [courses, activeFilter, searchQuery]);

  return (
    <div className="acad-page-root">
      <style>{`
        .acad-page-root { min-height: 100vh; background: var(--black); color: var(--white); transition: background .3s, color .3s; }
        .acad-header-band {
          padding: 4.7rem 1.25rem 0.7rem;
          background: var(--deep);
          border-bottom: 1px solid var(--border);
        }
        .acad-header-inner { max-width: 1200px; margin: 0 auto; }
        .acad-mob-top-row { display: none; }
        .acad-hero-row {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          padding: 0.55rem 0 0.75rem;
        }
        .acad-brand-pill {
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          padding: 0.24rem 0.72rem;
          border-radius: 999px;
          background: rgba(255,138,0,0.12);
          border: 1px solid rgba(255,138,0,0.3);
          color: var(--orange);
          font-size: 0.65rem;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          margin-bottom: 0.5rem;
          white-space: nowrap;
        }
        .acad-heading-col { min-width: 0; width: 100%; text-align: center; }
        .acad-h1 {
          font-size: clamp(1.62rem, 3.15vw, 2.35rem);
          font-weight: 800;
          line-height: 1.13;
          color: var(--white);
          margin: 0 auto 0.42rem;
          max-width: 820px;
          letter-spacing: -0.02em;
        }
        .acad-h1 span { color: var(--orange); }
        .acad-sub {
          font-size: 0.86rem;
          color: var(--muted);
          margin: 0 auto 0.78rem;
          line-height: 1.48;
          max-width: 660px;
        }
        .acad-pillar-links {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 0.45rem;
        }
        .acad-pillar-link {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.42rem 0.9rem;
          border-radius: 9px;
          background: var(--panel);
          border: 1px solid var(--border);
          color: var(--white);
          font-size: 0.76rem;
          font-weight: 700;
          text-decoration: none;
        }
        .acad-pillar-link:first-child {
          background: linear-gradient(135deg, #FF8A00 0%, #E65100 100%);
          border-color: transparent;
          color: #fff;
        }
        .acad-pillar-link:hover { border-color: var(--orange); color: var(--orange); }
        .acad-pillar-link:first-child:hover { color: #fff; opacity: 0.92; }
        .acad-controls-desk {
          display: grid;
          grid-template-columns: 225px minmax(0, 1fr) 225px;
          align-items: center;
          gap: 0.75rem;
          padding: 0.35rem 0 0.25rem;
        }
        .acad-controls-spacer { display: block; }
        .acad-search-form { position: relative; min-width: 0; }
        .acad-search-icon {
          position: absolute;
          left: 0.72rem;
          top: 50%;
          transform: translateY(-50%);
          font-size: 0.74rem;
          color: var(--muted);
          pointer-events: none;
        }
        .acad-search-input {
          width: 100%;
          box-sizing: border-box;
          background: var(--panel);
          color: var(--white);
          border: 1px solid var(--border);
          border-radius: 999px;
          padding: 0.48rem 2rem 0.48rem 2.15rem;
          font-size: 0.78rem;
          outline: none;
        }
        .acad-search-input:focus { border-color: var(--blue); }
        .acad-clear-btn {
          position: absolute;
          right: 0.55rem;
          top: 50%;
          transform: translateY(-50%);
          background: transparent;
          border: none;
          color: var(--muted);
          cursor: pointer;
          font-size: 0.76rem;
        }
        .acad-cats-row {
          display: flex;
          gap: 0.35rem;
          flex-wrap: wrap;
          justify-content: center;
          align-items: center;
        }
        .acad-cat-btn {
          background: var(--panel);
          border: 1px solid var(--border);
          color: var(--muted);
          padding: 0.38rem 0.78rem;
          border-radius: 999px;
          font-size: 0.72rem;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
        }
        .acad-cat-btn.active {
          background: var(--blue);
          border-color: var(--blue);
          color: #fff;
        }
        @media (max-width: 1200px) {
          .acad-controls-desk { grid-template-columns: 200px minmax(0, 1fr); }
          .acad-controls-spacer { display: none; }
        }
        @media (max-width: 768px) {
          .acad-header-band { padding: 4.85rem 0.85rem 0.65rem; }
          .acad-mob-top-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.6rem;
            padding: 0.2rem 0 0.5rem;
          }
          .acad-mob-search { position: relative; flex: 1 1 auto; min-width: 0; }
          .acad-mob-brand { flex-shrink: 0; font-size: 0.94rem; font-weight: 800; color: var(--white); white-space: nowrap; }
          .acad-mob-brand span { color: var(--orange); }
          .acad-brand-pill, .acad-controls-desk .acad-search-form, .acad-controls-spacer { display: none; }
          .acad-controls-desk { display: block; padding-top: 0.35rem; }
          .acad-cats-row {
            flex-wrap: nowrap;
            overflow-x: auto;
            justify-content: flex-start;
            scrollbar-width: none;
            padding-bottom: 0.2rem;
          }
          .acad-cats-row::-webkit-scrollbar { display: none; }
          .acad-hero-row { padding: 0.1rem 0 0.4rem; justify-content: center; }
          .acad-heading-col { text-align: center; }
          .acad-h1 { font-size: 1.18rem; text-align: center; }
          .acad-sub { font-size: 0.76rem; margin: 0 auto 0.45rem; text-align: center; }
          .acad-pillar-links { flex-wrap: nowrap; overflow-x: auto; justify-content: flex-start; scrollbar-width: none; }
          .acad-pillar-links::-webkit-scrollbar { display: none; }
          .acad-pillar-link { white-space: nowrap; flex-shrink: 0; font-size: 0.68rem; padding: 0.32rem 0.7rem; }
        }
      `}</style>

      {/* UNIFIED HEADER BAND (Mirrors Blog Layout) */}
      <header className="acad-header-band" aria-label="Sofe Academy header and filters">
        <div className="acad-header-inner">
          {/* Mobile Top Row: Sofe Academy LEFT next to Search RIGHT */}
          <div className="acad-mob-top-row">
            <div className="acad-mob-brand">
              Sofe <span>Academy</span>
            </div>
            <div className="acad-mob-search">
              <i className="fa-solid fa-magnifying-glass acad-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search courses…"
                aria-label="Search Academy courses mobile"
                className="acad-search-input"
              />
            </div>
          </div>

          {/* Row 1: Sofe Academy left + Editorial H1 & Subheadline + Pillar Links */}
          <div className="acad-hero-row">
            <div className="acad-brand-pill">
              <i className="fa-solid fa-graduation-cap" aria-hidden="true" />
              <span>Sofe <strong>Academy</strong></span>
            </div>
            <div className="acad-heading-col">
              <h1 className="acad-h1">
                Learn Web3 by Building. Prove Your Edge with <span>Bounties.</span>
              </h1>
              <p className="acad-sub">
                Move beyond passive tutorials—complete structured tracks, earn XP, ship verified protocol bounties, and unlock paid fellowships.
              </p>
              <div className="acad-pillar-links" role="navigation" aria-label="Academy pillars">
                <a
                  href="#courses-catalogue"
                  onClick={() => setActiveFilter('foundation')}
                  className="acad-pillar-link"
                >
                  Foundational Tracks
                </a>
                <Link href="/cbie" className="acad-pillar-link">CBIE Certification</Link>
                <Link href="/bounties" className="acad-pillar-link">Vetted Bounties</Link>
                <Link href="/glossary" className="acad-pillar-link">Daily XP &amp; Word of the Day</Link>
              </div>
            </div>
          </div>

          {/* Row 2: Search FAR LEFT + Category Pills CENTERED */}
          <div className="acad-controls-desk">
            <div className="acad-search-form" role="search">
              <i className="fa-solid fa-magnifying-glass acad-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search courses, skills…"
                aria-label="Search Academy courses"
                className="acad-search-input"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')} className="acad-clear-btn" aria-label="Clear search">
                  <i className="fa-solid fa-xmark" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="acad-cats-row" role="navigation" aria-label="Academy track filters">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilter(f.id)}
                  className={`acad-cat-btn ${activeFilter === f.id ? 'active' : ''}`}
                  aria-pressed={activeFilter === f.id}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="acad-controls-spacer" aria-hidden="true" />
          </div>
        </div>
      </header>

      {/* COURSES GRID */}
      <section id="courses-catalogue" style={{ maxWidth: 1280, margin: '0 auto', padding: '1rem 1.25rem 5rem' }}>
        {(searchQuery.trim() || activeFilter !== 'all') && !loading && (
          <div style={{ fontSize: '0.78rem', color: 'var(--muted)', marginBottom: '1rem' }}>
            Showing <strong style={{ color: 'var(--white)' }}>{filteredCourses.length}</strong>{' '}
            {filteredCourses.length === 1 ? 'course' : 'courses'}
            {searchQuery.trim() ? <> matching &ldquo;{searchQuery.trim()}&rdquo;</> : null}
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--muted)' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem', color: '#FF8A00' }}><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /></div>
            Loading courses catalogue...
          </div>
        ) : filteredCourses.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--muted)', background: 'var(--panel)', borderRadius: 12, border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem', color: '#6b8cff' }}><i className="fa-solid fa-inbox" aria-hidden="true" /></div>
            <h3 style={{ color: 'var(--white)', fontSize: '1.1rem', marginBottom: '0.4rem' }}>
              {searchQuery.trim() ? 'No courses match your search' : 'No courses in this category yet'}
            </h3>
            <p style={{ fontSize: '0.82rem', marginBottom: '1rem' }}>
              {searchQuery.trim()
                ? 'Try a different keyword or clear your filters to browse the full catalogue.'
                : "We're preparing the curriculum for this track. Please check back soon or join our community."}
            </p>
            {(searchQuery.trim() || activeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => { setSearchQuery(''); setActiveFilter('all'); }}
                style={{ background: 'var(--blue)', color: '#fff', border: 'none', borderRadius: 8, padding: '0.55rem 1.1rem', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
              >
                Reset Search &amp; Filter
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1.4rem' }}>
            {filteredCourses.map((c) => {
              const tier = c.tier || (c.is_foundation ? 'foundation' : 'track');
              const price = c.price !== undefined ? c.price : (tier === 'foundation' ? 50000 : 200000);
              const priceMain = `₦${Number(price).toLocaleString('en-NG')}`;
              const isEnrolled = userEnrolments.includes(c.id);
              const includesFoundation = tier !== 'foundation' && (c.includes_foundation !== false);
              const tierLabel = tier === 'foundation' ? '★ Foundation (Subsidized)' : tier === 'executive' ? <><i className="fa-solid fa-crown" aria-hidden="true" /> Executive Program</> : '◆ Career Track';
              const href = isEnrolled ? '/dashboard' : tier === 'executive' ? `/cbie-application?course=${c.id}` : `/course-detail?id=${c.id}`;

              return (
                <article
                  key={c.id}
                  style={{
                    background: 'var(--panel)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: '0 4px 20px rgba(0,0,0,0.05)',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span style={{ background: 'rgba(20,40,255,0.12)', color: 'var(--blue)', border: '1px solid rgba(20,40,255,0.25)', padding: '0.25rem 0.6rem', borderRadius: 4, fontSize: '0.68rem', fontWeight: 700 }}>
                        {tierLabel}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        {includesFoundation && (
                          <span style={{ background: 'rgba(255,138,0,0.12)', color: '#FF8A00', border: '1px solid rgba(255,138,0,0.3)', padding: '0.2rem 0.5rem', borderRadius: 4, fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.04em' }}>
                            + Foundation Included
                          </span>
                        )}
                        {isEnrolled && <span style={{ color: '#00c864', fontSize: '0.72rem', fontWeight: 700 }}>✓ Enrolled</span>}
                      </div>
                    </div>

                    <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.5rem' }}>
                      {c.title || 'Untitled Course'}
                    </h2>

                    <p style={{ fontSize: '0.78rem', color: 'var(--muted)', lineHeight: 1.6, marginBottom: '1.25rem' }}>
                      {c.description ? c.description.slice(0, 120) + (c.description.length > 120 ? '...' : '') : ''}
                    </p>

                    <div style={{ display: 'flex', gap: '0.8rem', fontSize: '0.72rem', color: 'var(--muted)', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                      {c.duration_weeks && <span><i className="fa-solid fa-calendar-days" aria-hidden="true" /> {c.duration_weeks} weeks</span>}
                      {c.module_count && <span><i className="fa-solid fa-book-open" aria-hidden="true" /> {c.module_count} modules</span>}
                      <span>{c.cohort_based ? <><i className="fa-solid fa-users" aria-hidden="true" /> Cohort-based</> : <><i className="fa-regular fa-clock" aria-hidden="true" /> Self-paced</>}</span>
                    </div>

                    {includesFoundation && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', background: 'rgba(20,40,255,0.06)', border: '1px dashed rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.45rem 0.75rem', fontSize: '0.7rem', color: '#8DA6FF', marginBottom: '1.25rem' }}>
                        <span style={{ color: '#FF8A00', fontWeight: 800 }}>✓</span>
                        <span><strong>Foundation Course included</strong> with this track</span>
                      </div>
                    )}
                  </div>

                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--orange)' }}>{priceMain}</div>
                      <div style={{ fontSize: '0.66rem', color: 'var(--muted)' }}>{tier === 'foundation' ? 'subsidized rate' : 'one-time payment'}</div>
                    </div>
                    <Link
                      href={href}
                      style={{
                        background: isEnrolled ? 'rgba(0,200,100,0.15)' : 'var(--blue)',
                        border: isEnrolled ? '1px solid rgba(0,200,100,0.3)' : 'none',
                        color: isEnrolled ? '#00c864' : '#fff',
                        padding: '0.55rem 1.1rem',
                        borderRadius: 6,
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        textDecoration: 'none',
                      }}
                    >
                      {isEnrolled ? 'Continue →' : 'Learn More →'}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
