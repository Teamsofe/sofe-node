'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { auth, db, onAuthStateChanged, doc, getDoc } from '@/lib/firebase';
import WordOfDayShareCard from '@/components/WordOfDayShareCard';
import MildSignupPopup from '@/components/MildSignupPopup';

export default function GlossaryDetailExtras({ term }) {
  const [referralCode, setReferralCode] = useState('');
  const [studentName, setStudentName] = useState('');
  const [incomingRef, setIncomingRef] = useState('');
  const [showShare, setShowShare] = useState(true);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qRef = (sp.get('ref') || '').trim().toUpperCase();
      if (qRef) {
        localStorage.setItem('sofe_referral_code', qRef);
        setIncomingRef(qRef);
      }
    } catch (_) {}

    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) return;
      try {
        const snap = await getDoc(doc(db, 'users', u.uid));
        if (snap.exists()) {
          const ud = snap.data() || {};
          if (ud.referral_code) setReferralCode(ud.referral_code);
          const nm = [ud.first_name, ud.last_name].filter(Boolean).join(' ').trim();
          if (nm) setStudentName(nm);
        }
      } catch (_) {}
    });
    return () => unsub();
  }, []);

  if (!term) return null;

  const activeRef = referralCode || incomingRef;
  const signupUrl = activeRef ? `/signup?ref=${encodeURIComponent(activeRef)}` : '/signup';

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.25rem' }}>
        <Link href="/glossary" className="btn-primary" style={{ fontSize: '0.82rem', padding: '0.6rem 1.15rem' }}>
          Word of the Day (+1 XP) &rarr;
        </Link>
        <Link href={term.related_url || '/academy'} className="btn-outline" style={{ fontSize: '0.82rem', padding: '0.58rem 1.1rem' }}>
          Read Related Deep Dive
        </Link>
        <button
          type="button"
          onClick={() => setShowShare((v) => !v)}
          className="btn-outline"
          style={{ fontSize: '0.82rem', padding: '0.58rem 1.1rem' }}
        >
          <i className="fa-solid fa-share-nodes" aria-hidden="true" /> {showShare ? 'Hide Share Card' : 'Share Word Card'}
        </button>
        {!referralCode && (
          <Link href={signupUrl} className="btn-outline" style={{ fontSize: '0.82rem', padding: '0.58rem 1.1rem', borderColor: 'var(--orange)', color: 'var(--orange)' }}>
            {activeRef ? `Join via Ref (${activeRef})` : 'Join Sofe Node'} &rarr;
          </Link>
        )}
      </div>

      {showShare && (
        <WordOfDayShareCard
          term={term}
          referralCode={activeRef}
          studentName={studentName}
        />
      )}

      <MildSignupPopup termWord={term.word} />
    </>
  );
}
