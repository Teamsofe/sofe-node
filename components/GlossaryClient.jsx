'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { auth, db, callFunction, onAuthStateChanged, doc, getDoc } from '@/lib/firebase';
import { getWatTodayDate } from '@/lib/sprint2Data';
import RewardedAdPlayer from '@/components/RewardedAdPlayer';
import WordOfDayShareCard from '@/components/WordOfDayShareCard';
import NewsletterBox from '@/components/NewsletterBox';
import AdSlot from '@/components/AdSlot';
import MildSignupPopup from '@/components/MildSignupPopup';

export default function GlossaryClient({ terms = [], todaysWord = null, monetization = {} }) {
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState('all');
  const [user, setUser] = useState(null);
  const [referralCode, setReferralCode] = useState('');
  const [studentName, setStudentName] = useState('');
  const [incomingRef, setIncomingRef] = useState('');
  const [showShareCard, setShowShareCard] = useState(true);
  const [wordClaimedToday, setWordClaimedToday] = useState(false);
  const [showWordAd, setShowWordAd] = useState(false);
  const [claimingWord, setClaimingWord] = useState(false);
  const [wordFeedback, setWordFeedback] = useState('');

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qRef = (sp.get('ref') || '').trim().toUpperCase();
      if (qRef) {
        localStorage.setItem('sofe_referral_code', qRef);
        setIncomingRef(qRef);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u || null);
      if (!u) return;
      try {
        const snap = await getDoc(doc(db, 'users', u.uid));
        if (snap.exists()) {
          const ud = snap.data() || {};
          if (ud.referral_code) setReferralCode(ud.referral_code);
          const nm = [ud.first_name, ud.last_name].filter(Boolean).join(' ').trim();
          if (nm) setStudentName(nm);
          const lc = ud.last_word_claim;
          if (lc?.toDate) {
            const watMs = lc.toDate().getTime() + 60 * 60 * 1000;
            if (new Date(watMs).toISOString().slice(0, 10) === getWatTodayDate()) {
              setWordClaimedToday(true);
            }
          }
        }
      } catch (_) {}
    });
    return () => unsub();
  }, []);

  const categories = useMemo(() => {
    const set = new Set(terms.map((t) => t.category || 'Web3 Basics'));
    return ['all', ...Array.from(set)];
  }, [terms]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return terms.filter((t) => {
      if (activeCat !== 'all' && (t.category || 'Web3 Basics') !== activeCat) return false;
      if (!q) return true;
      return (
        t.word.toLowerCase().includes(q) ||
        t.short_definition.toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q)
      );
    });
  }, [terms, search, activeCat]);

  const handleWordAdComplete = async ({ rewardAdCompleted, rewardProvider }) => {
    setShowWordAd(false);
    if (!todaysWord || !user) return;
    setClaimingWord(true);
    setWordFeedback('');
    try {
      const res = await callFunction('claimWordOfDayXp', {
        wordSlug: todaysWord.slug,
        wordTitle: todaysWord.word,
        rewardAdCompleted,
        rewardProvider,
      });
      const data = res?.data || {};
      if (data.success) {
        setWordClaimedToday(true);
        setWordFeedback('✓ Claimed optional +1 XP for mastering today\'s Word of the Day!');
      } else {
        setWordFeedback(data.message || 'Could not claim Word of the Day XP.');
      }
    } catch (err) {
      const msg = err?.message || 'Claim error.';
      if (msg.toLowerCase().includes('already claimed')) setWordClaimedToday(true);
      setWordFeedback(msg);
    } finally {
      setClaimingWord(false);
    }
  };

  const adsEnabled = Boolean(monetization?.global_enabled && monetization?.templates?.glossary);
  const externalRewardedEnabled = Boolean(
    monetization?.global_enabled &&
    monetization?.slots?.gam_rewarded_unit
  );
  const spotlightDuration = Math.min(60, Math.max(30, Number(monetization?.house_spotlight_duration) || 30));

  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)', padding: '8rem 1.25rem 5rem' }}>
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        <header style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--orange)', marginBottom: '0.6rem' }}>
            Sofe Node Web3 Dictionary
          </div>
          <h1 style={{ fontSize: 'clamp(1.9rem, 4.5vw, 2.9rem)', fontWeight: 800, lineHeight: 1.15, color: 'var(--white)', marginBottom: '0.75rem', textWrap: 'balance' }}>
            Word of the Day &amp; <span style={{ color: 'var(--orange)' }}>Web3 Glossary</span>
          </h1>
          <p style={{ fontSize: '0.95rem', color: 'var(--muted)', maxWidth: 610, margin: '0 auto', lineHeight: 1.65, textWrap: 'pretty' }}>
            Plain-English blockchain concepts paired with real African scenarios. Optionally view a {spotlightDuration}s Sofe Node &amp; Academy spotlight after reading today&apos;s term to earn +1 XP.
          </p>
        </header>

        {todaysWord && (
          <section
            aria-label="Today's Word of the Day"
            style={{
              background: 'var(--panel)',
              border: '1px solid rgba(255,138,0,0.38)',
              borderRadius: 16,
              padding: 'clamp(1.35rem, 3vw, 2.1rem)',
              marginBottom: '2.25rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.85rem' }}>
              <span style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--orange)', background: 'var(--orange-dim)', border: '1px solid rgba(255,138,0,0.3)', padding: '0.28rem 0.72rem', borderRadius: 999 }}>
                <i className="fa-solid fa-sun" aria-hidden="true" /> Word of the Day
              </span>
              <span style={{ fontSize: '0.74rem', color: 'var(--blue)', fontWeight: 700 }}>{todaysWord.category}</span>
            </div>

            <h2 style={{ fontSize: 'clamp(1.4rem, 3vw, 2rem)', fontWeight: 800, color: 'var(--white)', marginBottom: '0.6rem', textWrap: 'balance' }}>
              {todaysWord.word}
            </h2>
            <p style={{ fontSize: '0.98rem', color: 'var(--white)', lineHeight: 1.68, marginBottom: '0.85rem', maxWidth: '68ch', textWrap: 'pretty' }}>
              {todaysWord.short_definition}
            </p>
            {todaysWord.deep_explanation && (
              <p style={{ fontSize: '0.88rem', color: 'var(--muted)', lineHeight: 1.65, marginBottom: '0.95rem', maxWidth: '68ch', textWrap: 'pretty' }}>
                {todaysWord.deep_explanation}
              </p>
            )}
            {todaysWord.african_example && (
              <div style={{ padding: '0.9rem 1rem', borderRadius: 10, background: 'var(--deep)', borderLeft: '4px solid var(--blue)', marginBottom: '1.1rem', fontSize: '0.85rem', lineHeight: 1.6, color: 'var(--white)' }}>
                <strong style={{ color: 'var(--orange)' }}>Practical Example:</strong> {todaysWord.african_example}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
              {!user ? (
                <Link href={`/login?next=${encodeURIComponent('/glossary')}`} className="btn-primary" style={{ fontSize: '0.82rem', padding: '0.6rem 1.1rem' }}>
                  Sign In to View Spotlight &amp; Claim Optional +1 XP
                </Link>
              ) : wordClaimedToday ? (
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#10b981', background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)', padding: '0.45rem 0.9rem', borderRadius: 999 }}>
                  ✓ +1 XP Word Bonus Claimed Today
                </span>
              ) : !showWordAd ? (
                <button
                  type="button"
                  disabled={claimingWord}
                  onClick={() => setShowWordAd(true)}
                  className="btn-primary"
                  style={{ fontSize: '0.82rem', padding: '0.6rem 1.15rem' }}
                >
                  {claimingWord
                    ? 'Crediting +1 XP…'
                    : externalRewardedEnabled
                    ? 'Watch Rewarded Ad & Claim +1 XP (Optional)'
                    : `View ${spotlightDuration}s Sofe Node Spotlight & Claim +1 XP (Optional)`}
                </button>
              ) : null}

              <Link href={todaysWord.related_url || '/academy'} className="btn-outline" style={{ fontSize: '0.8rem', padding: '0.58rem 1rem' }}>
                Related Guide &rarr;
              </Link>
              {!user && incomingRef && (
                <Link href={`/signup?ref=${encodeURIComponent(incomingRef)}`} className="btn-outline" style={{ fontSize: '0.8rem', padding: '0.58rem 1rem', borderColor: 'var(--orange)', color: 'var(--orange)' }}>
                  Join via Ref ({incomingRef}) &rarr;
                </Link>
              )}
              <button
                type="button"
                onClick={() => setShowShareCard((v) => !v)}
                className="btn-outline"
                style={{ fontSize: '0.8rem', padding: '0.58rem 1rem' }}
              >
                <i className="fa-solid fa-qrcode" aria-hidden="true" /> {showShareCard ? 'Hide Share Card' : 'Share Branded Card'}
              </button>
            </div>

            {showShareCard && (
              <WordOfDayShareCard
                term={todaysWord}
                referralCode={referralCode || incomingRef}
                studentName={studentName}
              />
            )}

            {showWordAd && (
              <RewardedAdPlayer
                durationSec={spotlightDuration}
                externalAdsEnabled={externalRewardedEnabled}
                adUnitPath={monetization?.slots?.gam_rewarded_unit || ''}
                title={externalRewardedEnabled ? 'Optional Word of the Day Reward (+1 XP)' : `Optional Word of the Day — ${spotlightDuration}s Sofe Node Spotlight (+1 XP)`}
                onComplete={handleWordAdComplete}
                onCancel={() => setShowWordAd(false)}
              />
            )}

            {wordFeedback && (
              <p style={{ marginTop: '0.65rem', fontSize: '0.8rem', fontWeight: 600, color: wordFeedback.startsWith('✓') ? '#10b981' : '#f87171' }}>
                {wordFeedback}
              </p>
            )}
          </section>
        )}

        <AdSlot
          enabled={adsEnabled}
          clientId={monetization?.adsense_client_id}
          slotId={monetization?.slots?.blog_hub_top}
          minHeight={90}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCat(cat)}
                style={{
                  background: activeCat === cat ? 'var(--blue)' : 'var(--panel)',
                  border: activeCat === cat ? '1px solid var(--blue)' : '1px solid var(--border)',
                  color: activeCat === cat ? '#fff' : 'var(--white)',
                  borderRadius: 999,
                  padding: '0.4rem 0.9rem',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {cat === 'all' ? 'All Terms' : cat}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter terms…"
            aria-label="Filter Web3 glossary terms"
            style={{
              minWidth: 230,
              padding: '0.55rem 0.95rem',
              borderRadius: 999,
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              color: 'var(--white)',
              fontSize: '0.82rem',
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.15rem' }}>
          {filtered.map((t) => (
            <Link
              key={t.slug}
              href={`/glossary/${encodeURIComponent(t.slug)}`}
              style={{
                textDecoration: 'none',
                background: 'var(--panel)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--orange)', marginBottom: '0.35rem' }}>
                  {t.category}
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--white)', marginBottom: '0.45rem', textWrap: 'balance' }}>
                  {t.word}
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--muted)', lineHeight: 1.6, margin: 0, textWrap: 'pretty' }}>
                  {t.short_definition}
                </p>
              </div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--blue)' }}>
                Read Example &rarr;
              </div>
            </Link>
          ))}
        </div>

        <NewsletterBox source="glossary_hub" heading="Get Daily Web3 Terms & Policy Briefings" />
      </div>
      <MildSignupPopup termWord={todaysWord?.word || ''} />
    </div>
  );
}
