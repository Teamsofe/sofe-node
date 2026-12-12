'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

export const EVENT_PHOTOS = [
  {
    id: 'busha-campus',
    src: '/images/Events/busha-campus-activation.jpg',
    title: 'Busha Campus Activation',
    category: 'Brand Activations',
    location: 'University Campus, Nigeria',
    caption: 'Over 80 students onboarded and engaged during our live IRL campus activation facilitated for Busha.',
    featured: true,
    pages: ['home', 'partners', 'about', 'events'],
  },
  {
    id: 'coinw-unn-group',
    src: '/images/Events/coinw-unn-group.jpg',
    title: 'CoinW UNN Campus Invasion',
    category: 'Brand Activations',
    location: 'University of Nigeria, Nsukka',
    caption: 'Massive campus turnout and ambassador cohort after the CoinW × Sofe Node UNN activation.',
    featured: true,
    pages: ['home', 'partners', 'about', 'events'],
  },
  {
    id: 'bce-2024-group',
    src: '/images/Events/bce-2024-group.jpg',
    title: 'Blockchain Career Expo 2024',
    category: 'Conferences',
    location: 'Nsukka, Enugu State',
    caption: 'Builders, students, and Web3 community leads gathered for the annual Blockchain Career Expo.',
    featured: true,
    pages: ['home', 'bce', 'about', 'events'],
  },
  {
    id: '30verse-auditorium',
    src: '/images/Events/30verse-auditorium.jpg',
    title: 'Thriving in a Failing Economy with 3.0 Verse',
    category: 'Conferences',
    location: 'Main Auditorium, Nigeria',
    caption: 'Packed auditorium session exploring Web3 career opportunities and decentralized finance.',
    featured: true,
    pages: ['home', 'partners', 'about', 'events'],
  },
  {
    id: 'coinw-unn-crowd',
    src: '/images/Events/coinw-unn-crowd.jpg',
    title: 'CoinW UNN Packed Hall',
    category: 'Brand Activations',
    location: 'UNN Campus Hall',
    caption: 'Full-capacity indoor workshop introducing students to digital assets and ecosystem tools.',
    pages: ['partners', 'events'],
  },
  {
    id: 'coinw-unn-fireside',
    src: '/images/Events/coinw-unn-fireside.jpg',
    title: 'CoinW Fireside Chat',
    category: 'Brand Activations',
    location: 'UNN Campus',
    caption: 'Interactive fireside conversation on Web3 adoption, product utility, and campus growth.',
    pages: ['partners', 'events'],
  },
  {
    id: 'coinw-unn-team',
    src: '/images/Events/coinw-unn-team.jpg',
    title: 'CoinW × Sofe Node Leads',
    category: 'Brand Activations',
    location: 'UNN Campus',
    caption: 'Sofe Node campus leads and CoinW representatives on-site during the UNN Invasion.',
    pages: ['events'],
  },
  {
    id: 'bce-2024-speaker',
    src: '/images/Events/bce-2024-speaker.jpg',
    title: 'Keynote Session — BCE 2024',
    category: 'Conferences',
    location: 'Blockchain Career Expo',
    caption: 'Main stage keynote equipping university talent with actionable Web3 career pathways.',
    pages: ['bce', 'events'],
  },
  {
    id: 'bce-2024-backdrop',
    src: '/images/Events/bce-2024-backdrop.jpg',
    title: 'Partner & Builder Spotlight',
    category: 'Conferences',
    location: 'Blockchain Career Expo',
    caption: 'Attendees and builders at the official BCE 2024 partner wall.',
    pages: ['bce', 'events'],
  },
  {
    id: 'bce-2024-team',
    src: '/images/Events/bce-2024-team.jpg',
    title: 'BCE 2024 Organizing Team',
    category: 'Conferences',
    location: 'Blockchain Career Expo',
    caption: 'The Sofe Node core organizing team and speakers behind Blockchain Career Expo 2024.',
    pages: ['bce', 'events'],
  },
  {
    id: '30verse-speaker',
    src: '/images/Events/30verse-speaker.jpg',
    title: '3.0 Verse Stage Address',
    category: 'Conferences',
    location: 'Nigeria',
    caption: 'Live stage presentation breaking down blockchain careers and Web3 ecosystems.',
    pages: ['events'],
  },
  {
    id: '30verse-team',
    src: '/images/Events/30verse-team.jpg',
    title: 'Sofe Group × 3.0 Verse Team',
    category: 'Conferences',
    location: 'Nigeria',
    caption: 'Organizers and speakers at the "Thriving in a Failing Economy With 3.0 Verse" summit.',
    pages: ['events'],
  },
  {
    id: 'coinw-seminar-room',
    src: '/images/Events/coinw-seminar-room.jpg',
    title: 'CoinW Trading & Signal Seminar 2.0',
    category: 'Workshops & Seminars',
    location: 'Nigeria',
    caption: 'Hands-on technical seminar covering live market structure, chart reading, and risk management.',
    pages: ['partners', 'events'],
  },
  {
    id: 'coinw-seminar-presenter',
    src: '/images/Events/coinw-seminar-presenter.jpg',
    title: 'Live Chart & Strategy Breakdown',
    category: 'Workshops & Seminars',
    location: 'Nigeria',
    caption: 'Instructor walking attendees through practical setups and disciplined execution.',
    pages: ['events'],
  },
  {
    id: 'coinw-seminar-group',
    src: '/images/Events/coinw-seminar-group.jpg',
    title: 'Seminar 2.0 Cohort Photo',
    category: 'Workshops & Seminars',
    location: 'Nigeria',
    caption: 'Graduating seminar participants alongside Sofe Node instructors.',
    pages: ['events'],
  },
];

const CATEGORIES = ['All Events', 'Brand Activations', 'Conferences', 'Workshops & Seminars'];

export default function EventGallery({
  variant = 'full',
  tag = 'Proof of Work',
  title = 'Real Events. Real ',
  titleAccent = 'Impact.',
  subtitle = 'Photos from Web3 brand activations, campus meetups, and conferences hosted across Nigerian universities.',
  showCtaToEvents = false,
}) {
  const [activeCategory, setActiveCategory] = useState('All Events');
  const [lightboxIdx, setLightboxIdx] = useState(null);

  // Determine which photos to display for the given variant
  let photos = EVENT_PHOTOS;
  if (variant === 'strip' || variant === 'about') {
    photos = EVENT_PHOTOS.filter((p) => p.featured);
  } else if (variant === 'partners') {
    photos = EVENT_PHOTOS.filter((p) => p.pages.includes('partners'));
  } else if (variant === 'bce') {
    photos = EVENT_PHOTOS.filter((p) => p.pages.includes('bce'));
  } else if (variant === 'full') {
    photos =
      activeCategory === 'All Events'
        ? EVENT_PHOTOS
        : EVENT_PHOTOS.filter((p) => p.category === activeCategory);
  }

  const closeLightbox = useCallback(() => setLightboxIdx(null), []);
  const prevPhoto = useCallback(() => {
    setLightboxIdx((idx) => (idx === null ? null : (idx - 1 + photos.length) % photos.length));
  }, [photos.length]);
  const nextPhoto = useCallback(() => {
    setLightboxIdx((idx) => (idx === null ? null : (idx + 1) % photos.length));
  }, [photos.length]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') prevPhoto();
      if (e.key === 'ArrowRight') nextPhoto();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, closeLightbox, prevPhoto, nextPhoto]);

  const activePhoto = lightboxIdx !== null ? photos[lightboxIdx] : null;

  return (
    <section
      style={{
        padding: variant === 'full' ? '3.5rem 1.5rem 5rem' : '4.5rem 1.5rem',
        maxWidth: 1200,
        margin: '0 auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1.2rem', marginBottom: '2rem' }}>
        <div>
          <div className="section-tag">{tag}</div>
          <h2 style={{ marginBottom: '.5rem' }}>
            {title}
            <em>{titleAccent}</em>
          </h2>
          <p className="body-text" style={{ maxWidth: 620, margin: 0 }}>
            {subtitle}
          </p>
        </div>

        {showCtaToEvents && (
          <Link
            href="/events"
            className="btn-outline"
            style={{ whiteSpace: 'nowrap', textDecoration: 'none' }}
          >
            View All Event Photos &rarr;
          </Link>
        )}
      </div>

      {/* Category Filter Pills (Full Gallery Only) */}
      {variant === 'full' && (
        <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', marginBottom: '2rem' }}>
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setActiveCategory(cat);
                  setLightboxIdx(null);
                }}
                style={{
                  background: active ? 'var(--blue, #1428FF)' : 'var(--panel, #0D1526)',
                  border: `1px solid ${active ? 'var(--blue, #1428FF)' : 'var(--border, rgba(200,215,240,0.14))'}`,
                  color: active ? '#fff' : 'var(--muted, rgba(200,215,240,0.72))',
                  padding: '.5rem 1.15rem',
                  borderRadius: 999,
                  fontSize: '.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all .2s',
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {/* Photo Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            variant === 'strip' || variant === 'about'
              ? 'repeat(auto-fit, minmax(250px, 1fr))'
              : 'repeat(auto-fill, minmax(290px, 1fr))',
          gap: '1.25rem',
        }}
      >
        {photos.map((photo, index) => (
          <div
            key={photo.id}
            onClick={() => setLightboxIdx(index)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setLightboxIdx(index);
              }
            }}
            style={{
              background: 'var(--panel, #0D1526)',
              border: '1px solid var(--border, rgba(200,215,240,0.12))',
              borderRadius: 12,
              overflow: 'hidden',
              cursor: 'pointer',
              transition: 'transform .25s ease, border-color .25s ease, box-shadow .25s ease',
              display: 'flex',
              flexDirection: 'column',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'translateY(-4px)';
              e.currentTarget.style.borderColor = 'rgba(20, 40, 255, 0.55)';
              e.currentTarget.style.boxShadow = '0 12px 30px rgba(0, 0, 0, 0.35)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.borderColor = 'var(--border, rgba(200,215,240,0.12))';
              e.currentTarget.style.boxShadow = 'none';
            }}
          >
            <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 10', overflow: 'hidden', background: '#070B14' }}>
              <img
                src={photo.src}
                alt={photo.title}
                loading="lazy"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display: 'block',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: 10,
                  left: 10,
                  background: 'rgba(8, 14, 26, 0.82)',
                  backdropFilter: 'blur(6px)',
                  border: '1px solid rgba(255, 138, 0, 0.4)',
                  color: '#FF8A00',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  padding: '0.25rem 0.6rem',
                  borderRadius: 999,
                }}
              >
                {photo.category}
              </span>
            </div>

            <div style={{ padding: '1rem 1.1rem', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--white, #fff)' }}>
                {photo.title}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--orange, #FF8A00)', fontWeight: 600 }}>
                {photo.location}
              </div>
              <p style={{ fontSize: '0.77rem', color: 'var(--muted, rgba(200,215,240,0.72))', lineHeight: 1.5, margin: '0.15rem 0 0' }}>
                {photo.caption}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Lightbox Modal */}
      {activePhoto && (
        <div
          onClick={closeLightbox}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(4, 8, 16, 0.92)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              maxWidth: 960,
              width: '100%',
              background: '#0D1526',
              border: '1px solid rgba(200, 215, 240, 0.2)',
              borderRadius: 14,
              overflow: 'hidden',
              boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
            }}
          >
            <button
              type="button"
              onClick={closeLightbox}
              aria-label="Close lightbox"
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                zIndex: 3,
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(8, 14, 26, 0.85)',
                color: '#fff',
                fontSize: '1.1rem',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>

            <div style={{ position: 'relative', background: '#050811', display: 'flex', alignItems: 'center', justifyContent: 'center', maxHeight: '72vh' }}>
              <img
                src={activePhoto.src}
                alt={activePhoto.title}
                style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain', display: 'block' }}
              />

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={prevPhoto}
                    aria-label="Previous photo"
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      border: '1px solid rgba(255,255,255,0.2)',
                      background: 'rgba(8, 14, 26, 0.8)',
                      color: '#fff',
                      fontSize: '1.2rem',
                      cursor: 'pointer',
                    }}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={nextPhoto}
                    aria-label="Next photo"
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      border: '1px solid rgba(255,255,255,0.2)',
                      background: 'rgba(8, 14, 26, 0.8)',
                      color: '#fff',
                      fontSize: '1.2rem',
                      cursor: 'pointer',
                    }}
                  >
                    ›
                  </button>
                </>
              )}
            </div>

            <div style={{ padding: '1.15rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '0.7rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {activePhoto.category} &bull; {activePhoto.location}
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff', marginTop: '0.2rem' }}>
                  {activePhoto.title}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'rgba(200,215,240,0.75)', marginTop: '0.25rem' }}>
                  {activePhoto.caption}
                </div>
              </div>
              <div style={{ fontSize: '0.75rem', color: 'rgba(200,215,240,0.5)' }}>
                {lightboxIdx + 1} / {photos.length}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
