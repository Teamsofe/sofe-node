'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { DIRECTORY_CATEGORIES, DIRECTORY_REGIONS } from '@/lib/sprint3Data';
import MarketTickerBar from '@/components/MarketTickerBar';

export default function DirectoryClient({ entries = [] }) {
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState('all');
  const [activeRegion, setActiveRegion] = useState('All Regions');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (activeCat !== 'all' && item.category !== activeCat) return false;
      if (activeRegion !== 'All Regions' && item.region !== activeRegion) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.short_summary.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q)
      );
    });
  }, [entries, search, activeCat, activeRegion]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)', padding: '8.25rem 1.25rem 5rem' }}>
      <div style={{ maxWidth: 1160, margin: '0 auto' }}>
        <header style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--orange)', marginBottom: '0.6rem' }}>
            Sofe Node Ecosystem Intelligence
          </div>
          <h1 style={{ fontSize: 'clamp(1.95rem, 4.5vw, 2.95rem)', fontWeight: 800, lineHeight: 1.15, color: 'var(--white)', marginBottom: '0.75rem', textWrap: 'balance' }}>
            African Web3 <span style={{ color: 'var(--orange)' }}>Directory</span>
          </h1>
          <p style={{ fontSize: '0.96rem', color: 'var(--muted)', maxWidth: 640, margin: '0 auto', lineHeight: 1.65, textWrap: 'pretty' }}>
            Structured index of regulated rails, developer grants, payment switches, regulatory sandboxes, and campus builder communities across Africa.
          </p>
        </header>

        <MarketTickerBar showDirectoryLink={false} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            {DIRECTORY_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCat(c.id)}
                style={{
                  minBlockSize: 32,
                  padding: '0.4rem 0.85rem',
                  borderRadius: 999,
                  border: activeCat === c.id ? '1px solid var(--blue)' : '1px solid var(--border)',
                  background: activeCat === c.id ? 'var(--blue)' : 'var(--panel)',
                  color: activeCat === c.id ? '#ffffff' : 'var(--white)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label htmlFor="dirRegionFilter" className="visually-hidden">Filter by Region</label>
            <select
              id="dirRegionFilter"
              value={activeRegion}
              onChange={(e) => setActiveRegion(e.target.value)}
              style={{
                minBlockSize: 38,
                padding: '0.45rem 0.85rem',
                borderRadius: 999,
                background: 'var(--panel)',
                border: '1px solid var(--border)',
                color: 'var(--white)',
                fontSize: '0.8rem',
              }}
            >
              {DIRECTORY_REGIONS.map((reg) => (
                <option key={reg} value={reg}>{reg}</option>
              ))}
            </select>

            <label htmlFor="dirSearchInput" className="visually-hidden">Search African Web3 Directory</label>
            <input
              id="dirSearchInput"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search protocol, regulator, city…"
              style={{
                minBlockSize: 38,
                minInlineSize: 220,
                padding: '0.45rem 0.95rem',
                borderRadius: 999,
                background: 'var(--panel)',
                border: '1px solid var(--border)',
                color: 'var(--white)',
                fontSize: 'max(0.84rem, 14px)',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '1.15rem', marginBottom: '2.5rem' }}>
          {filtered.map((item) => {
            const catLabel = DIRECTORY_CATEGORIES.find((c) => c.id === item.category)?.label || item.category;
            return (
              <Link
                key={item.slug}
                href={`/directory/${encodeURIComponent(item.slug)}`}
                style={{
                  textDecoration: 'none',
                  background: 'var(--panel)',
                  border: '1px solid var(--border)',
                  borderRadius: 14,
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.55rem' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--blue)', background: 'var(--blue-dim)', padding: '0.2rem 0.55rem', borderRadius: 999 }}>
                      {catLabel}
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--orange)' }}>{item.region}</span>
                  </div>
                  <h2 style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--white)', margin: '0 0 0.45rem', textWrap: 'balance' }}>
                    {item.name}
                  </h2>
                  <p style={{ fontSize: '0.84rem', color: 'var(--muted)', lineHeight: 1.6, margin: 0, textWrap: 'pretty' }}>
                    {item.short_summary}
                  </p>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)', paddingTop: '0.65rem', fontSize: '0.75rem' }}>
                  <span style={{ color: 'var(--muted)' }}>{item.stage}</span>
                  <span style={{ color: 'var(--orange)', fontWeight: 700 }}>Profile &rarr;</span>
                </div>
              </Link>
            );
          })}
        </div>

        <section
          style={{
            background: 'var(--panel)',
            border: '1px solid rgba(255,138,0,0.32)',
            borderRadius: 16,
            padding: '1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--white)', margin: '0 0 0.3rem' }}>
              Building or Sponsoring Across African Web3?
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--muted)', margin: 0 }}>
              Explore verified ecosystem sprints, campus tours, and sponsored deep dives inside our B2B Media Kit.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Link href="/advertise" className="btn-primary" style={{ fontSize: '0.82rem', padding: '0.65rem 1.2rem' }}>
              Explore Partnerships &amp; Media Kit &rarr;
            </Link>
            <Link href="/contact" className="btn-outline" style={{ fontSize: '0.82rem', padding: '0.65rem 1.1rem' }}>
              Submit Ecosystem Listing
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
