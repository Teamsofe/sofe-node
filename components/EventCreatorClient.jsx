'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { EVENT_CATEGORIES, calculateTicketFees, formatEventDateWAT } from '@/lib/eventsHelper';
import QrCodeImage, { generateQrPngDataUrl } from '@/components/QrCodeImage';
import EventCoverUploader from '@/components/EventCoverUploader';

function defaultStartDatetime() {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

export default function EventCreatorClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = searchParams.get('tab') || 'create';

  const [tab, setTab] = useState(['create', 'hosted', 'tickets'].includes(initialTab) ? initialTab : 'create');
  const [user, setUser] = useState(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [myTickets, setMyTickets] = useState([]);
  const [hostedEvents, setHostedEvents] = useState([]);
  const [loadingMy, setLoadingMy] = useState(false);

  // Event Builder Form
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Campus Node');
  const [coverImage, setCoverImage] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [requireApproval, setRequireApproval] = useState(false);
  const [isSofeCommunity, setIsSofeCommunity] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [venueType, setVenueType] = useState('physical');
  const [city, setCity] = useState('Lagos');
  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [startAt, setStartAt] = useState(defaultStartDatetime);
  const [endAt, setEndAt] = useState('');
  const [feeMode, setFeeMode] = useState('pass');
  const [chapterSlug, setChapterSlug] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoPct, setPromoPct] = useState('');

  // Crypto + future Paystack auto-split payout
  const [cryptoNetwork, setCryptoNetwork] = useState('Solana');
  const [cryptoToken, setCryptoToken] = useState('USDT');
  const [cryptoAddress, setCryptoAddress] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');

  const [staffEmails, setStaffEmails] = useState('');
  const [tiers, setTiers] = useState([
    { id: 'general', name: 'General Admission', price_ngn: 0, capacity: 100, description: 'Free attendee pass with QR check-in' },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successEvent, setSuccessEvent] = useState(null);
  const [copiedSlug, setCopiedSlug] = useState('');
  const [qrModalEvent, setQrModalEvent] = useState(null);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['create', 'hosted', 'tickets'].includes(t)) setTab(t);
  }, [searchParams]);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u || null);
      setAuthReady(true);
      if (u && db) {
        try {
          const snap = await getDoc(doc(db, 'users', u.uid));
          if (snap.exists()) {
            const d = snap.data() || {};
            setIsAdminUser(d.role === 'admin' || d.admin_role === 'super_admin');
          }
        } catch (_) {}
      } else {
        setIsAdminUser(false);
      }
    });
    return () => unsub();
  }, []);

  const loadMyData = useCallback(async (u) => {
    if (!u) return;
    setLoadingMy(true);
    try {
      const token = await u.getIdToken();
      const res = await fetch('/api/events/my', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setMyTickets(data.tickets || []);
          setHostedEvents(data.hosted_events || []);
        }
      }
    } catch (err) {
      console.warn('[EventCreator] Load my events error:', err);
    } finally {
      setLoadingMy(false);
    }
  }, []);

  useEffect(() => {
    if (user && (tab === 'hosted' || tab === 'tickets')) {
      loadMyData(user);
    }
  }, [user, tab, loadMyData]);

  const addTier = () => {
    if (tiers.length >= 6) return;
    setTiers((prev) => [
      ...prev,
      { id: `tier-${Date.now().toString(36)}`, name: 'VIP Access', price_ngn: 5000, capacity: 50, description: '' },
    ]);
  };

  const updateTier = (idx, field, val) => {
    setTiers((prev) => prev.map((t, i) => (i === idx ? { ...t, [field]: val } : t)));
  };

  const removeTier = (idx) => {
    if (tiers.length <= 1) return;
    setTiers((prev) => prev.filter((_, i) => i !== idx));
  };

  const hasPaidTier = tiers.some((t) => Number(t.price_ngn || 0) > 0);

  const handlePublish = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessEvent(null);
    if (!user) {
      router.push('/login?redirect=/events/create');
      return;
    }
    if (title.trim().length < 4) {
      setErrorMsg('Please enter an event title (at least 4 characters).');
      return;
    }
    if (!acceptedTerms) {
      setErrorMsg('Please accept the Sofe Events Terms of Use before publishing.');
      return;
    }
    if (hasPaidTier && !isSofeCommunity && !cryptoAddress.trim()) {
      setErrorMsg('Please add a Crypto Payout Wallet (USDT/USDC) to receive paid ticket settlements.');
      return;
    }

    setSubmitting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title,
          tagline,
          description,
          category,
          cover_image: coverImage,
          visibility,
          require_approval: requireApproval,
          is_sofe_community_event: isAdminUser && isSofeCommunity,
          accepted_terms: true,
          venue_type: venueType,
          city,
          venue_name: venueName,
          venue_address: venueAddress,
          meeting_url: meetingUrl,
          start_at: new Date(startAt).toISOString(),
          end_at: endAt ? new Date(endAt).toISOString() : undefined,
          fee_mode: feeMode,
          chapter_slug: chapterSlug,
          promo_code: promoCode && Number(promoPct) > 0 ? { code: promoCode, discount_percent: Number(promoPct) } : null,
          crypto_payout_wallet: cryptoAddress.trim() ? { network: cryptoNetwork, token: cryptoToken, address: cryptoAddress.trim() } : null,
          payout_bank: accountNumber.trim() ? { bank_name: bankName, account_number: accountNumber, account_name: accountName } : null,
          checkin_staff_emails: staffEmails,
          ticket_tiers: tiers.map((t) => ({
            ...t,
            price_ngn: Math.max(0, Math.round(Number(t.price_ngn) || 0)),
            capacity: Math.max(0, Math.round(Number(t.capacity) || 0)),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not publish event.');
        return;
      }
      setSuccessEvent(data.event);
      loadMyData(user);
    } catch (err) {
      setErrorMsg(err?.message || 'Network error while publishing event.');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadQr = (value, filename) => {
    const url = generateQrPngDataUrl(value, 640);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  };

  const copyShareLink = (slug) => {
    const link = `${window.location.origin}/events/${slug}`;
    navigator.clipboard?.writeText(link);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(''), 2000);
  };

  return (
    <div className="ec-wrap">
      <style>{`
        .ec-wrap { max-width: 1080px; margin: 0 auto; padding: 6rem 1.25rem 4rem; color: var(--white); box-sizing: border-box; }
        .ec-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.5rem; }
        .ec-tabs { display: flex; gap: 0.4rem; background: var(--panel); border: 1px solid var(--border); padding: 0.3rem; border-radius: 12px; flex-wrap: wrap; margin-bottom: 1.75rem; }
        .ec-tab { flex: 1 1 130px; padding: 0.65rem 0.9rem; border-radius: 9px; border: none; background: transparent; color: var(--muted); font-size: 0.82rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 0.45rem; }
        .ec-tab.active { background: #1428FF; color: #fff; }
        .ec-card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 1.5rem; margin-bottom: 1.25rem; }
        .ec-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem; }
        .ec-label { display: block; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin-bottom: 0.35rem; }
        .ec-input, .ec-textarea, .ec-select { width: 100%; box-sizing: border-box; background: var(--black); border: 1px solid var(--border); color: var(--white); border-radius: 9px; padding: 0.65rem 0.8rem; font-size: 0.88rem; outline: none; }
        .ec-textarea { min-height: 110px; resize: vertical; font-family: inherit; }
        .ec-tier-box { background: var(--black); border: 1px solid var(--border); border-radius: 12px; padding: 1rem; margin-bottom: 0.75rem; }
        .ec-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; padding: 0.75rem 1.25rem; border-radius: 10px; font-weight: 800; font-size: 0.85rem; border: none; cursor: pointer; text-decoration: none; }
        .ec-btn-primary { background: linear-gradient(135deg, #FF8A00 0%, #E65100 100%); color: #fff; }
        .ec-btn-outline { background: transparent; border: 1px solid var(--border); color: var(--white); }
        .ec-ticket-row { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 1.15rem; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; justify-content: space-between; margin-bottom: 0.9rem; }
      `}</style>

      <div className="ec-head">
        <div>
          <Link href="/events" style={{ color: '#FF8A00', fontSize: '0.78rem', fontWeight: 700, textDecoration: 'none' }}>
            ← Back to Sofe Events Hub
          </Link>
          <h1 style={{ fontSize: 'clamp(1.6rem, 3.2vw, 2.2rem)', fontWeight: 800, margin: '0.35rem 0 0' }}>
            Events Studio &amp; My Tickets
          </h1>
        </div>
        {!user && authReady && (
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Link href="/login?redirect=/events/create" className="ec-btn ec-btn-outline">Sign In</Link>
            <Link href="/signup?redirect=/events/create" className="ec-btn ec-btn-primary">Create Free Account</Link>
          </div>
        )}
      </div>

      <div className="ec-tabs" role="tablist">
        <button type="button" className={`ec-tab ${tab === 'create' ? 'active' : ''}`} onClick={() => setTab('create')}>
          <i className="fa-solid fa-plus" aria-hidden="true" /> Host an Event
        </button>
        <button type="button" className={`ec-tab ${tab === 'hosted' ? 'active' : ''}`} onClick={() => setTab('hosted')}>
          <i className="fa-solid fa-calendar-check" aria-hidden="true" /> My Hosted Events ({hostedEvents.length})
        </button>
        <button type="button" className={`ec-tab ${tab === 'tickets' ? 'active' : ''}`} onClick={() => setTab('tickets')}>
          <i className="fa-solid fa-qrcode" aria-hidden="true" /> My Event Tickets ({myTickets.length})
        </button>
      </div>

      {!authReady ? (
        <div className="ec-card" style={{ textAlign: 'center', padding: '3rem' }}>
          <i className="fa-solid fa-spinner fa-spin" style={{ color: '#FF8A00', fontSize: '1.4rem' }} aria-hidden="true" />
        </div>
      ) : !user ? (
        <div className="ec-card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <i className="fa-solid fa-ticket" style={{ fontSize: '2.2rem', color: '#FF8A00', marginBottom: '0.75rem' }} aria-hidden="true" />
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.3rem' }}>Sign in to Host Events or View Your QR Passes</h2>
          <p style={{ color: 'var(--muted)', maxWidth: 480, margin: '0 auto 1.4rem', fontSize: '0.88rem', lineHeight: 1.6 }}>
            Free events cost ₦0 forever. Paid events use Africa&apos;s lowest ticketing fee (3.5% + ₦50).
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link href="/signup?redirect=/events/create" className="ec-btn ec-btn-primary">Create Free Sofe Node Account →</Link>
            <Link href="/login?redirect=/events/create" className="ec-btn ec-btn-outline">I Already Have an Account</Link>
          </div>
        </div>
      ) : tab === 'create' ? (
        successEvent ? (
          <div className="ec-card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
            <i className="fa-solid fa-circle-check" style={{ fontSize: '2.8rem', color: '#10b981', marginBottom: '0.65rem' }} aria-hidden="true" />
            <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.45rem' }}>Your Event is Live!</h2>
            <p style={{ color: 'var(--muted)', margin: '0 auto 1.2rem', maxWidth: 520, fontSize: '0.88rem' }}>
              Share this Event QR or link. Next, customize Registration Questions, Blasts, and Guest Approvals inside your Manage Studio!
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
              <QrCodeImage value={`${typeof window !== 'undefined' ? window.location.origin : 'https://node.sofegroup.com'}/events/${successEvent.slug}`} size={184} alt="Event Share QR Code" />
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <Link href={`/events/${successEvent.slug}/manage`} className="ec-btn ec-btn-primary">Open Manage Studio →</Link>
              <Link href={`/events/${successEvent.slug}`} className="ec-btn ec-btn-outline">Public Event Page</Link>
              <Link href={`/events/${successEvent.slug}/checkin`} className="ec-btn ec-btn-outline">Door QR Scanner</Link>
              <button type="button" className="ec-btn ec-btn-outline" onClick={() => downloadQr(`${window.location.origin}/events/${successEvent.slug}`, `${successEvent.slug}-qr.png`)}>
                <i className="fa-solid fa-download" aria-hidden="true" /> Download QR
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePublish}>
            {errorMsg && (
              <div style={{ background: 'rgba(239,68,68,0.14)', border: '1px solid #ef4444', color: '#fca5a5', padding: '0.85rem 1rem', borderRadius: 10, marginBottom: '1rem', fontSize: '0.85rem' }}>
                {errorMsg}
              </div>
            )}

            <div className="ec-card">
              <h3 style={{ margin: '0 0 1rem', fontSize: '1.05rem' }}>1. Event Essentials &amp; Cover</h3>
              <div className="ec-grid-2" style={{ marginBottom: '1rem' }}>
                <div>
                  <label className="ec-label" htmlFor="evTitle">Event Title *</label>
                  <input id="evTitle" className="ec-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. UNILAG Web3 Builders Meetup 2027" required />
                </div>
                <div>
                  <label className="ec-label" htmlFor="evCat">Category</label>
                  <select id="evCat" className="ec-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ marginBottom: '1rem' }}>
                <label className="ec-label" htmlFor="evTag">Short Tagline</label>
                <input id="evTag" className="ec-input" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="One crisp sentence shown on cards and social shares" />
              </div>
              <div style={{ marginBottom: '1rem' }}>
                <label className="ec-label" htmlFor="evDesc">Full Description &amp; Agenda</label>
                <textarea id="evDesc" className="ec-textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Include speakers, schedule, perks, and what attendees will learn..." />
              </div>
              <div style={{ marginBottom: '1rem' }}>
                <EventCoverUploader value={coverImage} onChange={setCoverImage} user={user} label="Upload Cover Image (JPG/PNG/WebP — or paste URL / Google Drive link)" />
              </div>
              <div className="ec-grid-2">
                <div>
                  <label className="ec-label" htmlFor="evVis">Event Visibility</label>
                  <select id="evVis" className="ec-select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                    <option value="public">Public — Visible on /events page</option>
                    <option value="private">Private — Only people with link</option>
                  </select>
                </div>
                <div>
                  <label className="ec-label" htmlFor="evChapter">Campus Node / Chapter Slug (Opt.)</label>
                  <input id="evChapter" className="ec-input" value={chapterSlug} onChange={(e) => setChapterSlug(e.target.value)} placeholder="e.g. unilag, futo, oau, unn" />
                </div>
              </div>
              <div style={{ marginTop: '0.9rem', display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} />
                  <span><strong>Require Host Approval</strong> before issuing QR pass</span>
                </label>
                {isAdminUser && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', cursor: 'pointer', color: '#5B8CFF' }}>
                    <input type="checkbox" checked={isSofeCommunity} onChange={(e) => setIsSofeCommunity(e.target.checked)} />
                    <span><strong>Official Sofe Node Community Event</strong> (Enables Sofe Wallet payment)</span>
                  </label>
                )}
              </div>
            </div>

            <div className="ec-card">
              <h3 style={{ margin: '0 0 1rem', fontSize: '1.05rem' }}>2. Date, Time &amp; Venue</h3>
              <div className="ec-grid-2" style={{ marginBottom: '1rem' }}>
                <div>
                  <label className="ec-label" htmlFor="evStart">Start Date &amp; Time *</label>
                  <input id="evStart" type="datetime-local" className="ec-input" value={startAt} onChange={(e) => setStartAt(e.target.value)} required />
                </div>
                <div>
                  <label className="ec-label" htmlFor="evEnd">End Date &amp; Time (Opt.)</label>
                  <input id="evEnd" type="datetime-local" className="ec-input" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
                </div>
              </div>
              <div className="ec-grid-2" style={{ marginBottom: '1rem' }}>
                <div>
                  <label className="ec-label" htmlFor="evVType">Format</label>
                  <select id="evVType" className="ec-select" value={venueType} onChange={(e) => setVenueType(e.target.value)}>
                    <option value="physical">In-Person (Physical)</option>
                    <option value="online">Online / Virtual</option>
                    <option value="hybrid">Hybrid (In-Person + Stream)</option>
                  </select>
                </div>
                <div>
                  <label className="ec-label" htmlFor="evCity">City</label>
                  <input id="evCity" className="ec-input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Lagos, Abuja, Nsukka, Online..." />
                </div>
              </div>
              {venueType !== 'online' && (
                <div className="ec-grid-2" style={{ marginBottom: '1rem' }}>
                  <div>
                    <label className="ec-label" htmlFor="evVName">Venue Name</label>
                    <input id="evVName" className="ec-input" value={venueName} onChange={(e) => setVenueName(e.target.value)} placeholder="e.g. Faculty of Engineering Auditorium" />
                  </div>
                  <div>
                    <label className="ec-label" htmlFor="evVAddr">Street Address</label>
                    <input id="evVAddr" className="ec-input" value={venueAddress} onChange={(e) => setVenueAddress(e.target.value)} placeholder="Akoka, Yaba, Lagos" />
                  </div>
                </div>
              )}
              {venueType !== 'physical' && (
                <div>
                  <label className="ec-label" htmlFor="evMeet">Stream / Meeting Link (Revealed only to confirmed guests)</label>
                  <input id="evMeet" className="ec-input" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} placeholder="https://meet.google.com/... or https://x.com/i/spaces/..." />
                </div>
              )}
            </div>

            <div className="ec-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem' }}>3. Ticket Tiers &amp; Settlements</h3>
                <button type="button" className="ec-btn ec-btn-outline" style={{ padding: '0.45rem 0.85rem', fontSize: '0.78rem' }} onClick={addTier}>
                  + Add Ticket Tier
                </button>
              </div>

              {tiers.map((tier, idx) => {
                const feePreview = calculateTicketFees(Number(tier.price_ngn || 0), feeMode, 'starter');
                return (
                  <div key={tier.id} className="ec-tier-box">
                    <div className="ec-grid-2" style={{ marginBottom: '0.65rem' }}>
                      <div>
                        <label className="ec-label">Tier Name</label>
                        <input className="ec-input" value={tier.name} onChange={(e) => updateTier(idx, 'name', e.target.value)} required />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                        <div>
                          <label className="ec-label">Price (₦, 0 = Free)</label>
                          <input type="number" min="0" className="ec-input" value={tier.price_ngn} onChange={(e) => updateTier(idx, 'price_ngn', e.target.value)} />
                        </div>
                        <div>
                          <label className="ec-label">Capacity (0 = ∞)</label>
                          <input type="number" min="0" className="ec-input" value={tier.capacity} onChange={(e) => updateTier(idx, 'capacity', e.target.value)} />
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                        {Number(tier.price_ngn) > 0
                          ? `Buyer pays ₦${feePreview.buyerTotalNgn.toLocaleString('en-NG')} · Fee ₦${feePreview.platformFeeNgn.toLocaleString('en-NG')} (3.5% + ₦50) · Host nets ₦${feePreview.hostNetNgn.toLocaleString('en-NG')}`
                          : 'Free pass — ₦0 fee forever'}
                      </span>
                      {tiers.length > 1 && (
                        <button type="button" onClick={() => removeTier(idx)} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {hasPaidTier && (
                <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                  <div className="ec-grid-2" style={{ marginBottom: '1rem' }}>
                    <div>
                      <label className="ec-label">Who Pays the 3.5% + ₦50 Fee?</label>
                      <select className="ec-select" value={feeMode} onChange={(e) => setFeeMode(e.target.value)}>
                        <option value="pass">Buyer pays fee (Host gets 100%)</option>
                        <option value="absorb">Host absorbs fee</option>
                      </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                      <div>
                        <label className="ec-label">Promo Code</label>
                        <input className="ec-input" value={promoCode} onChange={(e) => setPromoCode(e.target.value)} placeholder="EARLY20" />
                      </div>
                      <div>
                        <label className="ec-label">Discount %</label>
                        <input type="number" min="0" max="100" className="ec-input" value={promoPct} onChange={(e) => setPromoPct(e.target.value)} placeholder="20" />
                      </div>
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#10b981', marginBottom: '0.35rem' }}>
                    Crypto Split Settlement Wallet (Active Now — USDT / USDC)
                  </div>
                  <p style={{ fontSize: '0.73rem', color: 'var(--muted)', margin: '0 0 0.6rem', lineHeight: 1.5 }}>
                    Paid Starter tickets automatically log your net payout (ticket price minus 3.5% + ₦50) for split settlement to this wallet. Organizer Pro (0% fee) settles directly.
                  </p>
                  <div className="ec-grid-2" style={{ marginBottom: '0.9rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                      <select className="ec-select" value={cryptoNetwork} onChange={(e) => setCryptoNetwork(e.target.value)}>
                        <option value="Solana">Solana</option>
                        <option value="BSC (BEP-20)">BSC (BEP-20)</option>
                        <option value="Base">Base</option>
                        <option value="Ethereum">Ethereum</option>
                      </select>
                      <select className="ec-select" value={cryptoToken} onChange={(e) => setCryptoToken(e.target.value)}>
                        <option value="USDT">USDT</option>
                        <option value="USDC">USDC</option>
                      </select>
                    </div>
                    <input className="ec-input" value={cryptoAddress} onChange={(e) => setCryptoAddress(e.target.value)} placeholder="Host USDT/USDC wallet address" />
                  </div>

                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.45rem' }}>
                    Optional: Bank Account for Auto-Split Payouts (Paystack Split Subaccount — activating soon)
                  </div>
                  <div className="ec-grid-2">
                    <input className="ec-input" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank Name (e.g. GTBank)" />
                    <input className="ec-input" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account Number" />
                    <input className="ec-input" value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Account Name" />
                  </div>
                </div>
              )}
            </div>

            <div className="ec-card">
              <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem' }}>4. Check-In Staff &amp; Terms</h3>
              <label className="ec-label" htmlFor="evStaff">Door Scanner Staff Emails (comma separated)</label>
              <input id="evStaff" className="ec-input" value={staffEmails} onChange={(e) => setStaffEmails(e.target.value)} placeholder="volunteer1@gmail.com, campuslead@sofenode.com" />
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', fontSize: '0.82rem', color: 'var(--muted)', marginTop: '1rem' }}>
                <input
                  id="acceptEventTerms"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  style={{ marginTop: 3, cursor: 'pointer' }}
                  required
                />
                <span>
                  <label htmlFor="acceptEventTerms" style={{ cursor: 'pointer' }}>I agree to the </label>
                  <Link
                    href="/events/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#FF8A00', fontWeight: 700, textDecoration: 'underline' }}
                  >
                    Sofe Events Terms of Use
                  </Link>
                  <label htmlFor="acceptEventTerms" style={{ cursor: 'pointer' }}>
                    , including automated Crypto/fiat payment gateway split payouts, refund obligations, guest data privacy, and the 3.5% + ₦50 Starter fee on paid tickets.
                  </label>
                </span>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="ec-btn ec-btn-primary" style={{ width: '100%', padding: '0.95rem', fontSize: '0.95rem' }}>
              {submitting ? 'Publishing Event...' : 'Publish Event Live →'}
            </button>
          </form>
        )
      ) : tab === 'hosted' ? (
        loadingMy ? (
          <div className="ec-card" style={{ textAlign: 'center', padding: '2.5rem' }}><i className="fa-solid fa-spinner fa-spin" style={{ color: '#FF8A00' }} aria-hidden="true" /></div>
        ) : hostedEvents.length === 0 ? (
          <div className="ec-card" style={{ textAlign: 'center', padding: '2.5rem' }}>
            <p style={{ color: 'var(--muted)', marginBottom: '1rem' }}>You haven&apos;t hosted any events yet.</p>
            <button type="button" className="ec-btn ec-btn-primary" onClick={() => setTab('create')}>+ Host Your First Event</button>
          </div>
        ) : (
          hostedEvents.map((ev) => (
            <div key={ev.slug} className="ec-ticket-row">
              <div style={{ flex: '1 1 260px' }}>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#FF8A00' }}>{formatEventDateWAT(ev.start_at)}</span>
                  <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '0.14rem 0.48rem', borderRadius: 999, background: ev.visibility === 'private' ? 'rgba(167,139,250,0.2)' : 'rgba(16,185,129,0.2)', color: ev.visibility === 'private' ? '#a78bfa' : '#10b981' }}>
                    {ev.visibility === 'private' ? 'PRIVATE' : 'PUBLIC'}
                  </span>
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0.2rem 0' }}>{ev.title}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                  {ev.rsvp_count} RSVPs · {ev.checked_in_count} Checked In · Net: ₦{(ev.revenue_ngn || 0).toLocaleString('en-NG')}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <Link href={`/events/${ev.slug}/manage`} className="ec-btn ec-btn-primary" style={{ padding: '0.52rem 0.85rem', fontSize: '0.76rem' }}>
                  <i className="fa-solid fa-sliders" aria-hidden="true" /> Manage Studio
                </Link>
                <button type="button" onClick={() => setQrModalEvent(ev)} className="ec-btn ec-btn-outline" style={{ padding: '0.52rem 0.82rem', fontSize: '0.76rem' }}>
                  <i className="fa-solid fa-qrcode" aria-hidden="true" /> Event QR
                </button>
                <Link href={`/events/${ev.slug}/checkin`} className="ec-btn ec-btn-outline" style={{ padding: '0.52rem 0.82rem', fontSize: '0.76rem' }}>
                  Door Scanner
                </Link>
                <button type="button" className="ec-btn ec-btn-outline" style={{ padding: '0.52rem 0.82rem', fontSize: '0.76rem' }} onClick={() => copyShareLink(ev.slug)}>
                  {copiedSlug === ev.slug ? 'Copied!' : 'Copy Link'}
                </button>
              </div>
            </div>
          ))
        )
      ) : loadingMy ? (
        <div className="ec-card" style={{ textAlign: 'center', padding: '2.5rem' }}><i className="fa-solid fa-spinner fa-spin" style={{ color: '#FF8A00' }} aria-hidden="true" /></div>
      ) : myTickets.length === 0 ? (
        <div className="ec-card" style={{ textAlign: 'center', padding: '2.5rem' }}>
          <p style={{ color: 'var(--muted)', marginBottom: '1rem' }}>You haven&apos;t claimed any event tickets yet.</p>
          <Link href="/events" className="ec-btn ec-btn-primary">Discover Upcoming Events →</Link>
        </div>
      ) : (
        myTickets.map((t) => (
          <div key={t.id} className="ec-ticket-row">
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flex: '1 1 280px', flexWrap: 'wrap' }}>
              <QrCodeImage value={t.qr_token || t.ticket_code} size={96} alt={`QR Pass for ${t.event_title}`} />
              <div>
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    padding: '0.18rem 0.55rem',
                    borderRadius: 999,
                    background: t.checked_in ? 'rgba(16,185,129,0.2)' : t.status === 'confirmed' ? 'rgba(20,40,255,0.2)' : 'rgba(245,158,11,0.2)',
                    color: t.checked_in ? '#10b981' : t.status === 'confirmed' ? '#5B8CFF' : '#f59e0b',
                  }}>
                    {t.checked_in ? 'CHECKED IN · +5 XP' : t.status === 'confirmed' ? 'CONFIRMED' : t.status.toUpperCase().replace('_', ' ')}
                  </span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#FF8A00' }}>{t.tier_name}</span>
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 800, margin: '0.3rem 0' }}>{t.event_title}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>{formatEventDateWAT(t.event_start_at)} · {t.event_city || 'Online'}</div>
                <div style={{ fontSize: '0.76rem', fontFamily: 'monospace', marginTop: '0.25rem', color: 'var(--white)' }}>Code: {t.ticket_code}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="ec-btn ec-btn-primary" style={{ padding: '0.55rem 0.9rem', fontSize: '0.78rem' }} onClick={() => downloadQr(t.qr_token || t.ticket_code, `${t.event_slug}-${t.ticket_code}.png`)}>
                <i className="fa-solid fa-download" aria-hidden="true" /> Download QR
              </button>
              <Link href={`/events/${t.event_slug}`} className="ec-btn ec-btn-outline" style={{ padding: '0.55rem 0.9rem', fontSize: '0.78rem' }}>Event Page</Link>
            </div>
          </div>
        ))
      )}

      {/* Event QR Modal */}
      {qrModalEvent && (
        <div
          onClick={() => setQrModalEvent(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 18, padding: '1.6rem', maxWidth: 380, width: '100%', textAlign: 'center' }}>
            <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.1rem' }}>{qrModalEvent.title}</h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.78rem', color: 'var(--muted)' }}>Scan to open event page &amp; RSVP</p>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
              <QrCodeImage value={`${typeof window !== 'undefined' ? window.location.origin : 'https://node.sofegroup.com'}/events/${qrModalEvent.slug}`} size={220} alt="Event QR Code" />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
              <button
                type="button"
                className="ec-btn ec-btn-primary"
                onClick={() => downloadQr(`${window.location.origin}/events/${qrModalEvent.slug}`, `${qrModalEvent.slug}-qr.png`)}
              >
                Download PNG
              </button>
              <button type="button" className="ec-btn ec-btn-outline" onClick={() => setQrModalEvent(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
