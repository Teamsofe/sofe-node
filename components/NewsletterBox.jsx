'use client';

import React, { useState } from 'react';
import { NEWSLETTER_SEGMENTS } from '@/lib/sprint2Data';

export default function NewsletterBox({ source = 'article_inline', heading = 'Own Your Web3 Signal — Subscribe to Sofe Node Briefs' }) {
  const [email, setEmail] = useState('');
  const [segments, setSegments] = useState(['daily_market_pulse']);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const toggleSegment = (id) => {
    setSegments((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setFeedback('Please enter a valid email address.');
      return;
    }
    setSaving(true);
    setFeedback('');
    try {
      const res = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean, segments, source }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Try again shortly.');
      setEmail('');
      setFeedback('Subscribed! Check your selected weekly & daily Web3 briefs.');
    } catch (err) {
      setFeedback('Subscription failed: ' + (err?.message || 'Try again shortly.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="Newsletter Signup"
      style={{
        marginTop: '2rem',
        padding: '1.35rem',
        borderRadius: 14,
        background: 'var(--deep)',
        border: '1px solid var(--border)',
      }}
    >
      <div style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--orange)', marginBottom: '0.35rem' }}>
        <i className="fa-solid fa-envelope-open-text" aria-hidden="true" /> Segmented Briefing Dispatch
      </div>
      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--white)', marginBottom: '0.45rem', textWrap: 'balance' }}>
        {heading}
      </h3>
      <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: '0.9rem', lineHeight: 1.55 }}>
        Choose the topics you want delivered straight to your inbox—zero spam, unsubscribe anytime.
      </p>
      <form onSubmit={handleSubmit}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', marginBottom: '0.85rem' }}>
          {NEWSLETTER_SEGMENTS.map((seg) => {
            const active = segments.includes(seg.id);
            return (
              <label
                key={seg.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.38rem 0.72rem',
                  borderRadius: 999,
                  border: active ? '1px solid var(--blue)' : '1px solid var(--border)',
                  background: active ? 'var(--blue-dim)' : 'var(--panel)',
                  color: 'var(--white)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleSegment(seg.id)}
                  style={{ accentColor: 'var(--blue)' }}
                />
                {seg.label}
              </label>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-label="Email address for newsletter"
            style={{
              flex: '1 1 220px',
              padding: '0.65rem 0.9rem',
              borderRadius: 8,
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              color: 'var(--white)',
              fontSize: '0.84rem',
            }}
          />
          <button
            type="submit"
            disabled={saving}
            className="btn-primary"
            style={{ padding: '0.65rem 1.25rem', fontSize: '0.82rem' }}
          >
            {saving ? 'Joining…' : 'Subscribe'}
          </button>
        </div>
        {feedback && (
          <p style={{ marginTop: '0.6rem', fontSize: '0.78rem', fontWeight: 600, color: feedback.startsWith('Subscribed') ? '#10b981' : '#f87171' }}>
            {feedback}
          </p>
        )}
      </form>
    </section>
  );
}
