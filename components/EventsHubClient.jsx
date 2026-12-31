'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { EVENT_CATEGORIES, formatEventDateWAT, isTopSofeEvent } from '@/lib/eventsHelper';

const CRAWL_EVENT_LINKS = [
  { label: 'Lagos Events', href: '/events?city=Lagos', city: 'Lagos' },
  { label: 'Abuja Events', href: '/events?city=Abuja', city: 'Abuja' },
  { label: 'Nairobi Meetups', href: '/events?city=Nairobi&category=Meetup', city: 'Nairobi', category: 'Meetup' },
  { label: 'Accra Campus Nodes', href: '/events?city=Accra&category=Campus%20Node', city: 'Accra', category: 'Campus Node' },
  { label: 'Online Workshops', href: '/events?category=Workshop', category: 'Workshop' },
  { label: 'Hackathons', href: '/events?category=Hackathon', category: 'Hackathon' },
  { label: 'Conferences', href: '/events?category=Conference', category: 'Conference' },
];

export default function EventsHubClient({ initialEvents = [] }) {
  const [events, setEvents] = useState(initialEvents);
  const [loading, setLoading] = useState(false);
  const [scope, setScope] = useState('upcoming');
  const [category, setCategory] = useState('all');
  const [priceType, setPriceType] = useState('all');
  const [city, setCity] = useState('all');
  const [sortBy, setSortBy] = useState('featured'); // featured | soonest | category | popular
  const [search, setSearch] = useState('');
  const [cities, setCities] = useState([]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const cityParam = (sp.get('city') || '').trim();
      const catParam = (sp.get('category') || '').trim();
      const qParam = (sp.get('q') || '').trim();
      if (cityParam) setCity(cityParam);
      if (catParam) setCategory(catParam);
      if (qParam) setSearch(qParam);
    } catch (_) {}
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({ scope });
        if (category !== 'all') params.set('category', category);
        if (priceType !== 'all') params.set('priceType', priceType);
        if (city !== 'all') params.set('city', city);
        if (search.trim()) params.set('search', search.trim());
        const res = await fetch(`/api/events?${params.toString()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (active && data.success) {
            setEvents(data.events || []);
            if (Array.isArray(data.cities)) setCities(data.cities);
          }
        }
      } catch (err) {
        console.warn('[EventsHub] Load error:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [scope, category, priceType, city, search]);

  const sortedEvents = useMemo(() => {
    const list = [...events];
    if (sortBy === 'category') {
      list.sort((a, b) => {
        const cmp = String(a.category || '').localeCompare(String(b.category || ''));
        if (cmp !== 0) return cmp;
        return new Date(a.start_at || 0).getTime() - new Date(b.start_at || 0).getTime();
      });
    } else if (sortBy === 'popular') {
      list.sort((a, b) => (b.rsvp_count || 0) - (a.rsvp_count || 0));
    } else if (sortBy === 'soonest') {
      list.sort((a, b) => new Date(a.start_at || 0).getTime() - new Date(b.start_at || 0).getTime());
    } else {
      // Default: Top Sofe Node events first, then soonest
      list.sort((a, b) => {
        const aTop = isTopSofeEvent(a);
        const bTop = isTopSofeEvent(b);
        if (aTop !== bTop) return aTop ? -1 : 1;
        return new Date(a.start_at || 0).getTime() - new Date(b.start_at || 0).getTime();
      });
    }
    return list;
  }, [events, sortBy]);

  return (
    <div className="sofe-events-hub">
      <style>{`
        .sofe-events-hub { width: 100%; max-width: 1200px; margin: 0 auto; padding: 0 1.25rem; box-sizing: border-box; }
        .se-hero { text-align: center; padding: 0.9rem 0 0.95rem; }
        .se-hero-tag { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.65rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #FF8A00; background: rgba(255,138,0,0.12); border: 1px solid rgba(255,138,0,0.3); padding: 0.24rem 0.72rem; border-radius: 999px; margin-bottom: 0.5rem; }
        .se-hero h1 { font-size: clamp(1.68rem, 3.3vw, 2.45rem); font-weight: 800; line-height: 1.12; margin: 0 auto 0.48rem; max-width: 780px; color: var(--white); }
        .se-hero p { font-size: 0.87rem; color: var(--muted); max-width: 650px; margin: 0 auto 0.88rem; line-height: 1.5; }
        .se-hero-cta { display: flex; justify-content: center; gap: 0.6rem; flex-wrap: wrap; }
        .se-btn-primary { display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.6rem 1.15rem; border-radius: 10px; background: linear-gradient(135deg, #FF8A00 0%, #E65100 100%); color: #fff; font-weight: 800; font-size: 0.82rem; text-decoration: none; border: none; cursor: pointer; box-shadow: 0 8px 20px rgba(255,138,0,0.22); }
        .se-btn-ghost { display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.6rem 1.1rem; border-radius: 10px; background: var(--panel); color: var(--white); font-weight: 700; font-size: 0.82rem; text-decoration: none; border: 1px solid var(--border); cursor: pointer; }
        .se-filter-bar { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 0.65rem 0.85rem; display: flex; flex-wrap: wrap; align-items: center; gap: 0.55rem; margin-bottom: 0.55rem; }
        .se-search-wrap { flex: 1 1 220px; position: relative; min-width: 0; }
        .se-search-wrap i { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); color: var(--muted); font-size: 0.82rem; pointer-events: none; }
        .se-search-wrap input, .se-select { width: 100%; box-sizing: border-box; background: var(--black); color: var(--white); border: 1px solid var(--border); border-radius: 9px; padding: 0.58rem 0.8rem; font-size: 0.82rem; outline: none; }
        .se-search-wrap input { padding-left: 2.2rem; }
        .se-select { width: auto; min-width: 120px; cursor: pointer; }
        .se-seg { display: inline-flex; background: var(--black); border: 1px solid var(--border); border-radius: 9px; padding: 0.2rem; gap: 0.2rem; }
        .se-seg button { border: none; background: transparent; color: var(--muted); padding: 0.38rem 0.75rem; border-radius: 7px; font-size: 0.76rem; font-weight: 700; cursor: pointer; }
        .se-seg button.active { background: #1428FF; color: #fff; }
        .se-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(295px, 1fr)); gap: 1.15rem; margin-bottom: 2.25rem; }
        .se-card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; text-decoration: none; color: var(--white); display: flex; flex-direction: column; transition: transform 0.16s ease, border-color 0.16s ease; }
        .se-card:hover { transform: translateY(-2px); border-color: rgba(255,138,0,0.45); }
        .se-card-cover { aspect-ratio: 16 / 9; width: 100%; position: relative; background: linear-gradient(135deg, rgba(20,40,255,0.22), rgba(255,138,0,0.18)); display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .se-card-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .se-cover-badge { position: absolute; top: 0.65rem; left: 0.65rem; background: rgba(6,10,20,0.82); color: #fff; font-size: 0.68rem; font-weight: 700; padding: 0.25rem 0.6rem; border-radius: 999px; backdrop-filter: blur(6px); }
        .se-featured-ribbon { position: absolute; bottom: 0.6rem; left: 0.65rem; background: rgba(20,40,255,0.92); color: #fff; font-size: 0.64rem; font-weight: 800; padding: 0.2rem 0.55rem; border-radius: 999px; letter-spacing: 0.04em; text-transform: uppercase; }
        .se-price-badge { position: absolute; top: 0.65rem; right: 0.65rem; font-size: 0.7rem; font-weight: 800; padding: 0.25rem 0.6rem; border-radius: 999px; }
        .se-price-free { background: rgba(16,185,129,0.92); color: #052e16; }
        .se-price-paid { background: rgba(255,138,0,0.94); color: #1c0f00; }
        .se-card-body { padding: 1rem 1.1rem 1.15rem; display: flex; flex-direction: column; gap: 0.45rem; flex: 1; }
        .se-card-date { font-size: 0.73rem; font-weight: 700; color: #FF8A00; }
        .se-card-title { font-size: 1.04rem; font-weight: 800; line-height: 1.3; color: var(--white); margin: 0; }
        .se-card-meta { font-size: 0.78rem; color: var(--muted); display: flex; align-items: center; gap: 0.4rem; }
        .se-card-foot { margin-top: auto; padding-top: 0.75rem; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 0.76rem; color: var(--muted); }
        .se-empty { background: var(--panel); border: 1px dashed var(--border); border-radius: 16px; padding: 3rem 1.5rem; text-align: center; margin-bottom: 2.25rem; }
      `}</style>

      {/* Hero */}
      <section className="se-hero">
        <div className="se-hero-tag">
          <i className="fa-solid fa-ticket" aria-hidden="true" /> Sofe Events Platform
        </div>
        <h1>
          Host &amp; Discover Africa&rsquo;s Premier <span style={{ color: '#FF8A00' }}>Web3 &amp; Tech Events</span>
        </h1>
        <p>
          Build branded event pages in minutes, sell free or multi-tier tickets with low fees, scan QR passes at the door, and reward guests with <strong>+5 XP</strong> and a verified Web3 CV badge.
        </p>
        <div className="se-hero-cta">
          <Link href="/events/create" className="se-btn-primary">
            <i className="fa-solid fa-plus" aria-hidden="true" /> Host an Event Free
          </Link>
          <Link href="/events/create?tab=tickets" className="se-btn-ghost">
            <i className="fa-solid fa-qrcode" aria-hidden="true" /> My Event Tickets
          </Link>
          <Link href="/events/create?tab=hosted" className="se-btn-ghost">
            <i className="fa-solid fa-sliders" aria-hidden="true" /> Event Studio
          </Link>
          <a href="#events-pricing" className="se-btn-ghost">
            <i className="fa-solid fa-tags" aria-hidden="true" /> Pricing
          </a>
        </div>
      </section>

      {/* Filter & Sort Bar */}
      <div className="se-filter-bar" role="region" aria-label="Event search, filter and sort" style={{ marginBottom: '0.55rem' }}>
        <div className="se-seg" role="tablist" aria-label="Event timeframe">
          {[
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'all', label: 'All' },
            { id: 'past', label: 'Past' },
          ].map((tab) => (
            <button key={tab.id} type="button" className={scope === tab.id ? 'active' : ''} onClick={() => setScope(tab.id)}>
              {tab.label}
            </button>
          ))}
        </div>

        <div className="se-search-wrap">
          <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events by title, campus, or city..."
            aria-label="Search events by title"
          />
        </div>

        <select className="se-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
          <option value="all">All Categories</option>
          {EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <select className="se-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort events">
          <option value="featured">Sort: Sofe Featured First</option>
          <option value="soonest">Sort: Soonest Date</option>
          <option value="category">Sort: Category (A–Z)</option>
          <option value="popular">Sort: Most Popular</option>
        </select>

        <select className="se-select" value={priceType} onChange={(e) => setPriceType(e.target.value)} aria-label="Filter by ticket price">
          <option value="all">Free &amp; Paid</option>
          <option value="free">Free Only</option>
          <option value="paid">Paid Only</option>
        </select>

        {cities.length > 0 && (
          <select className="se-select" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Filter by city">
            <option value="all">All Cities</option>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </div>

      {/* Crawlable City & Category Links (SEO sitelinks & fast browsing) */}
      <div
        role="navigation"
        aria-label="Browse events by city and category"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.45rem',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '1rem',
        }}
      >
        {CRAWL_EVENT_LINKS.map((item) => {
          const active =
            (item.city && city.toLowerCase() === item.city.toLowerCase()) ||
            (!item.city && item.category && category.toLowerCase() === item.category.toLowerCase());
          return (
            <Link
              key={item.label}
              href={item.href}
              onClick={(e) => {
                e.preventDefault();
                setCity(item.city || 'all');
                setCategory(item.category || 'all');
                setScope('all');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '0.32rem 0.78rem',
                borderRadius: 999,
                fontSize: '0.72rem',
                fontWeight: 600,
                textDecoration: 'none',
                background: active ? 'rgba(255,138,0,0.16)' : 'var(--panel)',
                border: active ? '1px solid #FF8A00' : '1px solid var(--border)',
                color: active ? '#FF8A00' : 'var(--muted)',
              }}
            >
              {item.label}
            </Link>
          );
        })}
        {(city !== 'all' || category !== 'all' || scope !== 'upcoming' || search.trim()) && (
          <button
            type="button"
            onClick={() => {
              setCity('all');
              setCategory('all');
              setScope('upcoming');
              setSearch('');
            }}
            style={{
              background: 'transparent',
              border: '1px dashed var(--border)',
              color: 'var(--white)',
              padding: '0.32rem 0.75rem',
              borderRadius: 999,
              fontSize: '0.7rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Reset
          </button>
        )}
      </div>

      {/* Live Events Grid */}
      {loading && sortedEvents.length === 0 ? (
        <div className="se-empty">
          <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '1.6rem', color: '#FF8A00' }} aria-hidden="true" />
          <p style={{ color: 'var(--muted)', marginTop: '0.75rem' }}>Loading live events...</p>
        </div>
      ) : sortedEvents.length === 0 ? (
        <div className="se-empty">
          <i className="fa-regular fa-calendar-plus" style={{ fontSize: '2.2rem', color: '#FF8A00', marginBottom: '0.6rem' }} aria-hidden="true" />
          <h3 style={{ margin: '0 0 0.45rem', color: 'var(--white)', fontSize: '1.15rem' }}>
            {scope === 'upcoming' ? 'No upcoming events match your search yet' : 'No events found'}
          </h3>
          <p style={{ color: 'var(--muted)', fontSize: '0.88rem', maxWidth: 480, margin: '0 auto 1.25rem' }}>
            Launch your campus meetup, hackathon, workshop, or paid conference in under 2 minutes with instant QR tickets and +5 XP check-ins.
          </p>
          <Link href="/events/create" className="se-btn-primary">
            <i className="fa-solid fa-plus" aria-hidden="true" /> Publish the Next Event
          </Link>
        </div>
      ) : (
        <div className="se-grid">
          {sortedEvents.map((ev) => {
            const topFeatured = isTopSofeEvent(ev);
            return (
              <Link key={ev.slug} href={`/events/${ev.slug}`} className="se-card">
                <div className="se-card-cover">
                  {ev.cover_image ? (
                    <img src={ev.cover_image} alt={ev.title} loading="lazy" />
                  ) : (
                    <i className="fa-solid fa-calendar-star" style={{ fontSize: '2.4rem', color: 'rgba(255,255,255,0.4)' }} aria-hidden="true" />
                  )}
                  <span className="se-cover-badge">{ev.category}</span>
                  {topFeatured && (
                    <span className="se-featured-ribbon">
                      <i className="fa-solid fa-star" style={{ marginRight: 4 }} aria-hidden="true" />Sofe Featured
                    </span>
                  )}
                  <span className={`se-price-badge ${ev.is_free ? 'se-price-free' : 'se-price-paid'}`}>
                    {ev.is_free ? 'FREE' : `From ₦${ev.min_price_ngn.toLocaleString('en-NG')}`}
                  </span>
                </div>
                <div className="se-card-body">
                  <div className="se-card-date">{formatEventDateWAT(ev.start_at)}</div>
                  <h3 className="se-card-title">{ev.title}</h3>
                  <div className="se-card-meta">
                    <i className={`fa-solid ${ev.venue_type === 'online' ? 'fa-video' : 'fa-location-dot'}`} aria-hidden="true" />
                    <span>{ev.venue_type === 'online' ? 'Online Event' : [ev.venue_name, ev.city].filter(Boolean).join(', ')}</span>
                  </div>
                  <div className="se-card-meta">
                    <i className="fa-solid fa-user-check" aria-hidden="true" />
                    <span>By {ev.host_name}</span>
                  </div>
                  <div className="se-card-foot">
                    <span><i className="fa-solid fa-users" aria-hidden="true" /> {ev.rsvp_count} going</span>
                    <span style={{ color: '#FF8A00', fontWeight: 700 }}>Get Ticket →</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
