'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { NGN_PER_USD_ESTIMATE, calculateTicketFees, formatEventDateWAT, getCryptoSettlementWallet } from '@/lib/eventsHelper';
import QrCodeImage, { generateQrPngDataUrl } from '@/components/QrCodeImage';

export default function EventDetailClient({ slug, initialEvent }) {
  const searchParams = useSearchParams();
  const refFromUrl = (searchParams.get('ref') || '').trim();

  const [event, setEvent] = useState(initialEvent);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [myTicket, setMyTicket] = useState(null);
  const [canManage, setCanManage] = useState(false);

  const [selectedTierId, setSelectedTierId] = useState(initialEvent?.ticket_tiers?.[0]?.id || 'general');
  const [promoInput, setPromoInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(initialEvent?.is_sofe_community_event ? 'wallet' : 'crypto');
  const [paymentRef, setPaymentRef] = useState('');
  const [regAnswers, setRegAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedWallet, setCopiedWallet] = useState(false);

  const loadLiveEvent = useCallback(async (u) => {
    try {
      const headers = {};
      if (u) {
        const token = await u.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}`, { headers, cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.event) {
          setEvent(data.event);
          setMyTicket(data.my_ticket || null);
          setCanManage(Boolean(data.can_manage));
          setPaymentMethod(data.event.is_sofe_community_event ? 'wallet' : 'crypto');
          if (data.event.ticket_tiers?.length > 0) {
            setSelectedTierId((prev) =>
              data.event.ticket_tiers.some((t) => t.id === prev) ? prev : data.event.ticket_tiers[0].id
            );
          }
        }
      }
    } catch (err) {
      console.warn('[EventDetail] Refresh failed:', err);
    }
  }, [slug]);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      loadLiveEvent(null);
      return;
    }
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u || null);
      setAuthReady(true);
      loadLiveEvent(u || null);
    });
    return () => unsub();
  }, [loadLiveEvent]);

  if (!event) {
    return (
      <div style={{ minHeight: '75vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '6rem 1.5rem', textAlign: 'center', color: 'var(--white)' }}>
        <h1 style={{ fontSize: '1.8rem', marginBottom: '0.6rem' }}>Event Not Found</h1>
        <p style={{ color: 'var(--muted)', marginBottom: '1.25rem' }}>This event may have been removed or the link is incorrect.</p>
        <Link href="/events" className="btn-primary" style={{ textDecoration: 'none' }}>Browse Upcoming Events →</Link>
      </div>
    );
  }

  const tiers = event.ticket_tiers || [];
  const selectedTier = tiers.find((t) => t.id === selectedTierId) || tiers[0] || { id: 'general', name: 'General Admission', price_ngn: 0 };
  const feeBreakdown = calculateTicketFees(Number(selectedTier.price_ngn || 0), event.fee_mode || 'pass', event.organizer_plan || 'starter');
  const cryptoSettlement = getCryptoSettlementWallet(event);
  const approxUsd = (feeBreakdown.buyerTotalNgn / NGN_PER_USD_ESTIMATE).toFixed(2);
  const isSoldOut = selectedTier.remaining !== null && selectedTier.remaining !== undefined && selectedTier.remaining <= 0;
  const regCfg = event.registration_config || { phone: 'off', eth_address: 'off', sol_address: 'off', custom_questions: [] };

  const returnRedirect = `/events/${slug}${refFromUrl ? `?ref=${encodeURIComponent(refFromUrl)}` : ''}`;
  const signupUrl = `/signup?redirect=${encodeURIComponent(returnRedirect)}${refFromUrl ? `&ref=${encodeURIComponent(refFromUrl)}` : ''}`;
  const loginUrl = `/login?redirect=${encodeURIComponent(returnRedirect)}`;

  const setAnswer = (key, value) => setRegAnswers((prev) => ({ ...prev, [key]: value }));
  const toggleMultiOption = (qId, opt) => {
    setRegAnswers((prev) => {
      const curr = Array.isArray(prev[qId]) ? prev[qId] : [];
      return { ...prev, [qId]: curr.includes(opt) ? curr.filter((x) => x !== opt) : [...curr, opt] };
    });
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tier_id: selectedTier.id,
          promo_code: promoInput.trim(),
          payment_method: feeBreakdown.buyerTotalNgn > 0 ? paymentMethod : 'free',
          payment_reference: paymentRef.trim(),
          ref_code: refFromUrl,
          registration_answers: regAnswers,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not claim ticket.');
        return;
      }
      setMyTicket(data.ticket);
      if (data.meeting_url) {
        setEvent((prev) => ({ ...prev, meeting_url: data.meeting_url }));
      }
      loadLiveEvent(user);
    } catch (err) {
      setErrorMsg(err?.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadPass = () => {
    if (!myTicket) return;
    const url = generateQrPngDataUrl(myTicket.qr_token || myTicket.ticket_code, 640);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-${myTicket.ticket_code}.png`;
    a.click();
  };

  const copyShare = () => {
    navigator.clipboard?.writeText(`${window.location.origin}/events/${slug}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyCryptoAddr = () => {
    if (!cryptoSettlement?.address) return;
    navigator.clipboard?.writeText(cryptoSettlement.address);
    setCopiedWallet(true);
    setTimeout(() => setCopiedWallet(false), 2000);
  };

  return (
    <div className="ed-wrap">
      <style>{`
        .ed-wrap { max-width: 1120px; margin: 0 auto; padding: 5.8rem 1.25rem 4.5rem; color: var(--white); box-sizing: border-box; }
        .ed-grid { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(310px, 0.95fr); gap: 1.75rem; align-items: start; }
        @media (max-width: 860px) { .ed-grid { grid-template-columns: 1fr; } }
        .ed-cover { width: 100%; aspect-ratio: 16 / 9; border-radius: 18px; overflow: hidden; border: 1px solid var(--border); background: linear-gradient(135deg, rgba(20,40,255,0.22), rgba(255,138,0,0.2)); display: flex; align-items: center; justify-content: center; margin-bottom: 1.25rem; }
        .ed-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .ed-card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 1.35rem; margin-bottom: 1.15rem; }
        .ed-sticky { position: sticky; top: 5.5rem; }
        .ed-tier { border: 1px solid var(--border); background: var(--black); border-radius: 12px; padding: 0.85rem; margin-bottom: 0.6rem; cursor: pointer; }
        .ed-tier.selected { border-color: #FF8A00; box-shadow: 0 0 0 1px rgba(255,138,0,0.25); }
        .ed-input { width: 100%; box-sizing: border-box; background: var(--black); border: 1px solid var(--border); color: var(--white); border-radius: 9px; padding: 0.6rem 0.75rem; font-size: 0.84rem; outline: none; font-family: inherit; }
        .ed-btn-primary { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; width: 100%; box-sizing: border-box; padding: 0.82rem 1rem; border-radius: 10px; background: linear-gradient(135deg, #FF8A00 0%, #E65100 100%); color: #fff; font-weight: 800; font-size: 0.9rem; text-decoration: none; border: none; cursor: pointer; }
        .ed-btn-outline { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; width: 100%; box-sizing: border-box; padding: 0.72rem 1rem; border-radius: 10px; background: transparent; border: 1px solid var(--border); color: var(--white); font-weight: 700; font-size: 0.84rem; text-decoration: none; cursor: pointer; }
      `}</style>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <Link href="/events" style={{ color: '#FF8A00', fontSize: '0.8rem', fontWeight: 700, textDecoration: 'none' }}>← All Events</Link>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {canManage && (
            <>
              <Link href={`/events/${slug}/manage`} style={{ padding: '0.45rem 0.85rem', borderRadius: 9, background: '#FF8A00', color: '#1c0f00', fontSize: '0.76rem', fontWeight: 800, textDecoration: 'none' }}>
                <i className="fa-solid fa-sliders" aria-hidden="true" /> Manage Studio
              </Link>
              <Link href={`/events/${slug}/checkin`} style={{ padding: '0.45rem 0.85rem', borderRadius: 9, background: '#1428FF', color: '#fff', fontSize: '0.76rem', fontWeight: 700, textDecoration: 'none' }}>
                <i className="fa-solid fa-qrcode" aria-hidden="true" /> Door Scanner
              </Link>
            </>
          )}
          <button type="button" onClick={copyShare} style={{ padding: '0.45rem 0.85rem', borderRadius: 9, background: 'var(--panel)', border: '1px solid var(--border)', color: 'var(--white)', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
            <i className="fa-solid fa-share-nodes" aria-hidden="true" /> {copied ? 'Link Copied!' : 'Share'}
          </button>
        </div>
      </div>

      <div className="ed-grid">
        {/* Left: Details */}
        <div>
          <div className="ed-cover">
            {event.cover_image ? (
              <img src={event.cover_image} alt={event.title} />
            ) : (
              <i className="fa-solid fa-calendar-days" style={{ fontSize: '3.2rem', color: 'rgba(255,255,255,0.4)' }} aria-hidden="true" />
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.7rem' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.24rem 0.65rem', borderRadius: 999, background: 'rgba(255,138,0,0.16)', color: '#FF8A00' }}>{event.category}</span>
            {event.visibility === 'private' && (
              <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.24rem 0.65rem', borderRadius: 999, background: 'rgba(167,139,250,0.2)', color: '#a78bfa' }}>
                <i className="fa-solid fa-lock" aria-hidden="true" /> Private Event
              </span>
            )}
            {event.is_sofe_community_event && (
              <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.24rem 0.65rem', borderRadius: 999, background: 'rgba(20,40,255,0.2)', color: '#5B8CFF' }}>
                Official Sofe Node Event
              </span>
            )}
            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.24rem 0.65rem', borderRadius: 999, background: 'rgba(16,185,129,0.15)', color: '#10b981' }}>+5 XP on Check-In</span>
          </div>

          <h1 style={{ fontSize: 'clamp(1.7rem, 3.6vw, 2.45rem)', fontWeight: 800, lineHeight: 1.15, margin: '0 0 0.6rem' }}>{event.title}</h1>
          {event.tagline && <p style={{ fontSize: '1rem', color: 'var(--muted)', margin: '0 0 1.25rem', lineHeight: 1.55 }}>{event.tagline}</p>}

          <div className="ed-card">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
              <div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Date &amp; Time</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, marginTop: '0.25rem' }}>{formatEventDateWAT(event.start_at)}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Location</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, marginTop: '0.25rem' }}>{event.venue_type === 'online' ? 'Online Event' : event.venue_name || event.city}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: '0.15rem' }}>{event.venue_type === 'online' ? 'Link revealed once confirmed' : [event.venue_address, event.city].filter(Boolean).join(', ')}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>Hosted By</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, marginTop: '0.25rem' }}>{event.host_name}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginTop: '0.15rem' }}>{event.rsvp_count} confirmed attendees</div>
              </div>
            </div>
          </div>

          <div className="ed-card">
            <h2 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 0.75rem' }}>About This Event</h2>
            <div style={{ fontSize: '0.92rem', color: 'var(--muted)', lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
              {event.description || 'Join builders, learners, and ecosystem leaders. Check in at the door with your QR pass to earn +5 XP and a verified Web3 CV badge.'}
            </div>
          </div>

          <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>
            Hosted on Sofe Events ·{' '}
            <Link href="/events/terms" style={{ color: '#FF8A00', textDecoration: 'none', fontWeight: 600 }}>Terms of Use</Link>
          </div>
        </div>

        {/* Right: Ticket / QR Pass Box */}
        <aside className="ed-sticky">
          {myTicket ? (
            <div className="ed-card" style={{ textAlign: 'center', borderColor: myTicket.status === 'confirmed' ? '#10b981' : '#f59e0b' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: myTicket.checked_in || myTicket.status === 'confirmed' ? '#10b981' : '#f59e0b', marginBottom: '0.35rem' }}>
                {myTicket.checked_in
                  ? 'Verified Checked In · +5 XP Earned'
                  : myTicket.status === 'confirmed'
                    ? "You're Going — QR Pass Ready"
                    : myTicket.status === 'pending_approval'
                      ? 'Registration Pending Host Approval'
                      : 'Crypto Payment Verification Pending'}
              </div>
              <h3 style={{ margin: '0 0 0.85rem', fontSize: '1.2rem' }}>{myTicket.tier_name}</h3>
              {myTicket.status === 'confirmed' && (
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.85rem' }}>
                  <QrCodeImage value={myTicket.qr_token || myTicket.ticket_code} size={200} alt="Your Event QR Ticket" />
                </div>
              )}
              <div style={{ fontFamily: 'monospace', fontSize: '0.95rem', fontWeight: 800, letterSpacing: '0.06em', marginBottom: '0.35rem' }}>{myTicket.ticket_code}</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)', marginBottom: '1rem' }}>{myTicket.user_name} · {myTicket.user_email}</div>
              {event.meeting_url && myTicket.status === 'confirmed' && (
                <a href={event.meeting_url} target="_blank" rel="noopener noreferrer" className="ed-btn-primary" style={{ marginBottom: '0.6rem', background: '#1428FF' }}>
                  <i className="fa-solid fa-video" aria-hidden="true" /> Join Live Stream
                </a>
              )}
              {myTicket.status === 'confirmed' && (
                <button type="button" onClick={downloadPass} className="ed-btn-primary" style={{ marginBottom: '0.6rem' }}>
                  <i className="fa-solid fa-download" aria-hidden="true" /> Download QR Ticket Pass
                </button>
              )}
              <Link href="/events/create?tab=tickets" className="ed-btn-outline">View All My Tickets</Link>
            </div>
          ) : (
            <div className="ed-card">
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 0.85rem' }}>
                {event.require_approval ? 'Request Registration' : 'Select Your Ticket'}
              </h2>

              {tiers.map((t) => {
                const soldOut = t.remaining !== null && t.remaining !== undefined && t.remaining <= 0;
                return (
                  <div key={t.id} className={`ed-tier ${selectedTierId === t.id ? 'selected' : ''}`} onClick={() => !soldOut && setSelectedTierId(t.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && !soldOut && setSelectedTierId(t.id)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong style={{ fontSize: '0.9rem' }}>{t.name}</strong>
                      <span style={{ fontWeight: 800, color: t.price_ngn > 0 ? '#FF8A00' : '#10b981', fontSize: '0.88rem' }}>{t.price_ngn > 0 ? `₦${t.price_ngn.toLocaleString('en-NG')}` : 'FREE'}</span>
                    </div>
                    {t.description && <div style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: '0.25rem' }}>{t.description}</div>}
                    <div style={{ fontSize: '0.7rem', color: soldOut ? '#f87171' : 'var(--muted)', marginTop: '0.3rem' }}>
                      {soldOut ? 'Sold Out' : t.remaining !== null && t.remaining !== undefined ? `${t.remaining} spots left` : 'Open admission'}
                    </div>
                  </div>
                );
              })}

              {feeBreakdown.buyerTotalNgn > 0 && (
                <div style={{ borderTop: '1px solid var(--border)', margin: '0.85rem 0', paddingTop: '0.75rem', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--muted)' }}><span>Ticket Subtotal</span><span>₦{feeBreakdown.unitPriceNgn.toLocaleString('en-NG')}</span></div>
                  {event.fee_mode === 'pass' && <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--muted)' }}><span>Sofe Events Fee (3.5% + ₦50)</span><span>₦{feeBreakdown.platformFeeNgn.toLocaleString('en-NG')}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.95rem', marginTop: '0.25rem' }}><span>Total</span><span>₦{feeBreakdown.buyerTotalNgn.toLocaleString('en-NG')}</span></div>
                </div>
              )}

              {!authReady ? (
                <div style={{ textAlign: 'center', padding: '1rem' }}><i className="fa-solid fa-spinner fa-spin" style={{ color: '#FF8A00' }} aria-hidden="true" /></div>
              ) : !user ? (
                <div style={{ marginTop: '0.85rem', padding: '1rem', borderRadius: 12, background: 'rgba(20,40,255,0.08)', border: '1px solid rgba(91,140,255,0.3)' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, marginBottom: '0.3rem' }}>Free Sofe Node Account Required</div>
                  <p style={{ fontSize: '0.76rem', color: 'var(--muted)', lineHeight: 1.5, margin: '0 0 0.85rem' }}>RSVP issues your personal QR pass, awards <strong>+5 XP</strong> on check-in, and adds this event to your verified Web3 CV.</p>
                  <Link href={signupUrl} className="ed-btn-primary" style={{ marginBottom: '0.55rem' }}>Create Free Account &amp; Register →</Link>
                  <Link href={loginUrl} className="ed-btn-outline">Sign In to Register</Link>
                </div>
              ) : (
                <form onSubmit={handleRegister} style={{ marginTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                  {errorMsg && <div style={{ background: 'rgba(239,68,68,0.14)', border: '1px solid #ef4444', color: '#fca5a5', padding: '0.65rem 0.8rem', borderRadius: 9, fontSize: '0.78rem' }}>{errorMsg}</div>}

                  {/* Standard & Web3 Identity Registration Fields */}
                  {regCfg.phone !== 'off' && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.25rem' }}>Phone / WhatsApp {regCfg.phone === 'required' ? '*' : '(Optional)'}</label>
                      <input className="ed-input" value={regAnswers.phone || ''} onChange={(e) => setAnswer('phone', e.target.value)} placeholder="+234..." required={regCfg.phone === 'required'} />
                    </div>
                  )}
                  {regCfg.eth_address !== 'off' && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.25rem' }}>ETH / EVM Wallet Address {regCfg.eth_address === 'required' ? '*' : '(Optional)'}</label>
                      <input className="ed-input" value={regAnswers.eth_address || ''} onChange={(e) => setAnswer('eth_address', e.target.value)} placeholder="0x..." required={regCfg.eth_address === 'required'} />
                    </div>
                  )}
                  {regCfg.sol_address !== 'off' && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.25rem' }}>Solana Wallet Address {regCfg.sol_address === 'required' ? '*' : '(Optional)'}</label>
                      <input className="ed-input" value={regAnswers.sol_address || ''} onChange={(e) => setAnswer('sol_address', e.target.value)} placeholder="Your Solana address..." required={regCfg.sol_address === 'required'} />
                    </div>
                  )}

                  {/* Custom Registration Questions */}
                  {(regCfg.custom_questions || []).map((q) => (
                    <div key={q.id}>
                      {q.type === 'checkbox' || q.type === 'terms' ? (
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', fontSize: '0.78rem', color: 'var(--muted)', cursor: 'pointer' }}>
                          <input type="checkbox" checked={Boolean(regAnswers[q.id])} onChange={(e) => setAnswer(q.id, e.target.checked)} required={q.required} style={{ marginTop: 2 }} />
                          <span>{q.label} {q.required ? '*' : ''}</span>
                        </label>
                      ) : q.type === 'options' ? (
                        <div>
                          <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem' }}>{q.label} {q.required ? '*' : ''}</label>
                          {q.multi_select ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                              {(q.options || []).map((opt) => (
                                <label key={opt} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', cursor: 'pointer' }}>
                                  <input type="checkbox" checked={Array.isArray(regAnswers[q.id]) && regAnswers[q.id].includes(opt)} onChange={() => toggleMultiOption(q.id, opt)} />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <select className="ed-input" value={regAnswers[q.id] || ''} onChange={(e) => setAnswer(q.id, e.target.value)} required={q.required}>
                              <option value="">Select an option...</option>
                              {(q.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                            </select>
                          )}
                        </div>
                      ) : q.type === 'text' && q.length === 'multiline' ? (
                        <div>
                          <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.25rem' }}>{q.label} {q.required ? '*' : ''}</label>
                          <textarea className="ed-input" style={{ minHeight: 72 }} value={regAnswers[q.id] || ''} onChange={(e) => setAnswer(q.id, e.target.value)} required={q.required} />
                        </div>
                      ) : (
                        <div>
                          <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.25rem' }}>{q.label} {q.required ? '*' : ''}</label>
                          <input className="ed-input" type={q.type === 'website' ? 'url' : 'text'} value={regAnswers[q.id] || ''} onChange={(e) => setAnswer(q.id, e.target.value)} placeholder={q.type === 'social' ? '@username' : q.type === 'website' ? 'https://...' : ''} required={q.required} />
                        </div>
                      )}
                    </div>
                  ))}

                  {event.has_promo && feeBreakdown.buyerTotalNgn > 0 && (
                    <input className="ed-input" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} placeholder="Promo code (optional)" />
                  )}

                  {feeBreakdown.buyerTotalNgn > 0 && (
                    <div style={{ paddingTop: '0.35rem', borderTop: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.35rem', textTransform: 'uppercase' }}>Payment Method</div>
                      <select className="ed-input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} style={{ marginBottom: '0.6rem' }}>
                        <option value="crypto">Crypto Split Settlement ({cryptoSettlement.token} · {cryptoSettlement.network})</option>
                        {event.is_sofe_community_event && <option value="wallet">Sofe Wallet Balance (Instant — Community Event)</option>}
                        <option value="paystack" disabled>Fiat Payment Gateway (Activating Soon)</option>
                      </select>

                      {paymentMethod === 'crypto' && (
                        <>
                          {cryptoSettlement.address && (
                            <div style={{ padding: '0.7rem', borderRadius: 10, background: 'var(--black)', border: '1px solid var(--border)', fontSize: '0.74rem', marginBottom: '0.6rem' }}>
                              <div style={{ marginBottom: '0.2rem' }}>Send <strong>~${approxUsd} {cryptoSettlement.token}</strong> on <strong>{cryptoSettlement.network}</strong>:</div>
                              <div style={{ fontFamily: 'monospace', wordBreak: 'break-all', color: '#FF8A00', fontWeight: 700 }}>{cryptoSettlement.address}</div>
                              <div style={{ fontSize: '0.68rem', color: '#10b981', marginTop: '0.3rem' }}>{cryptoSettlement.label}</div>
                              {event.fee_mode !== 'pro_zero' && feeBreakdown.platformFeeNgn > 0 && (
                                <div style={{ fontSize: '0.68rem', color: 'var(--muted)', marginTop: '0.2rem' }}>
                                  Split: Host net ₦{feeBreakdown.hostNetNgn.toLocaleString('en-NG')} · Platform fee ₦{feeBreakdown.platformFeeNgn.toLocaleString('en-NG')}
                                </div>
                              )}
                              <button type="button" onClick={copyCryptoAddr} style={{ marginTop: '0.45rem', padding: '0.25rem 0.6rem', borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', color: 'var(--white)', fontSize: '0.7rem', cursor: 'pointer' }}>
                                {copiedWallet ? 'Copied Address!' : 'Copy Wallet Address'}
                              </button>
                            </div>
                          )}
                          <input className="ed-input" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="Paste transaction hash / TX signature" required />
                        </>
                      )}
                    </div>
                  )}

                  <button type="submit" disabled={submitting || isSoldOut} className="ed-btn-primary">
                    {submitting
                      ? 'Submitting...'
                      : isSoldOut
                        ? 'Sold Out'
                        : feeBreakdown.buyerTotalNgn > 0
                          ? `Complete Order · ₦${feeBreakdown.buyerTotalNgn.toLocaleString('en-NG')}`
                          : event.require_approval
                            ? 'Submit Registration Request →'
                            : 'Get Free QR Ticket →'}
                  </button>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
