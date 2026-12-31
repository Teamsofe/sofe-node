'use client';

import React from 'react';
import Link from 'next/link';
import { EVENT_PRICING_PLANS } from '@/lib/eventsHelper';

export default function EventsPricingSection() {
  const plans = [EVENT_PRICING_PLANS.free, EVENT_PRICING_PLANS.starter, EVENT_PRICING_PLANS.pro];

  return (
    <section
      id="events-pricing"
      aria-label="Sofe Events Pricing"
      style={{
        maxWidth: 1200,
        margin: '1.5rem auto 2.5rem',
        padding: '0 1.25rem',
        scrollMarginTop: '92px',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          padding: '2.25rem 1.5rem',
          background: 'var(--panel)',
          border: '1px solid var(--border)',
          borderRadius: 20,
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 1.75rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#10b981', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.35rem' }}>
            Transparent Host Pricing
          </div>
          <h2 style={{ fontSize: 'clamp(1.45rem, 3vw, 2.05rem)', fontWeight: 800, color: 'var(--white)', margin: '0 0 0.5rem' }}>
            Simple, Transparent Event Pricing
          </h2>
          <p style={{ fontSize: '0.9rem', color: 'var(--muted)', margin: 0, lineHeight: 1.6 }}>
            Keep more of every ticket you sell. Free events stay ₦0 forever, and paid events split automatically via Crypto or fiat payment gateway — with instant QR passes and +5 XP attendee rewards.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(255px, 1fr))', gap: '1rem' }}>
          {plans.map((plan) => (
            <div
              key={plan.id}
              style={{
                background: 'var(--black)',
                border: plan.id === 'starter' ? '1px solid #FF8A00' : '1px solid var(--border)',
                boxShadow: plan.id === 'starter' ? '0 0 0 1px rgba(255,138,0,0.22)' : 'none',
                borderRadius: 14,
                padding: '1.35rem',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--white)' }}>{plan.name}</span>
                {plan.id === 'starter' && (
                  <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '0.2rem 0.5rem', borderRadius: 999, background: '#FF8A00', color: '#1c0f00' }}>
                    MOST POPULAR
                  </span>
                )}
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--white)', margin: '0.35rem 0' }}>{plan.feeLabel}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>{plan.subtitle}</div>
              <ul
                style={{
                  listStyle: 'none',
                  padding: 0,
                  margin: '0.9rem 0 1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  fontSize: '0.8rem',
                  color: 'var(--muted)',
                  flex: 1,
                }}
              >
                {plan.perks.map((perk) => (
                  <li key={perk} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', lineHeight: 1.4 }}>
                    <i className="fa-solid fa-check" style={{ color: '#10b981', marginTop: 2, fontSize: '0.72rem' }} aria-hidden="true" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
              <Link
                href={plan.id === 'pro' ? '/contact?topic=events-pro' : '/events/create'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '0.75rem 1.2rem',
                  borderRadius: 10,
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '0.86rem',
                  background: plan.id === 'starter' ? 'linear-gradient(135deg, #FF8A00 0%, #E65100 100%)' : 'var(--panel)',
                  color: plan.id === 'starter' ? '#fff' : 'var(--white)',
                  border: plan.id === 'starter' ? 'none' : '1px solid var(--border)',
                }}
              >
                {plan.id === 'pro' ? 'Request Pro Plan →' : 'Start Hosting →'}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
