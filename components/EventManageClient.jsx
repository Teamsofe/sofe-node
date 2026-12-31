'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  DEFAULT_REGISTRATION_CONFIG,
  REGISTRATION_QUESTION_TYPES,
  formatEventDateWAT,
} from '@/lib/eventsHelper';
import QrCodeImage, { generateQrPngDataUrl } from '@/components/QrCodeImage';
import EventCoverUploader from '@/components/EventCoverUploader';

export default function EventManageClient({ slug }) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState('');

  const [tab, setTab] = useState('overview'); // overview | guests | registration | blasts | insights
  const [eventInfo, setEventInfo] = useState(null);
  const [stats, setStats] = useState({});
  const [attendees, setAttendees] = useState([]);
  const [blasts, setBlasts] = useState([]);

  const [notice, setNotice] = useState(null); // { ok, msg }
  const [saving, setSaving] = useState(false);

  // Overview edit state
  const [visibility, setVisibility] = useState('public');
  const [requireApproval, setRequireApproval] = useState(false);
  const [coverImage, setCoverImage] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Guests filter + modal
  const [guestFilter, setGuestFilter] = useState('all'); // all | confirmed | pending | checked_in | rejected
  const [guestSearch, setGuestSearch] = useState('');
  const [selectedGuest, setSelectedGuest] = useState(null);

  // Registration Builder state
  const [regConfig, setRegConfig] = useState(DEFAULT_REGISTRATION_CONFIG);
  const [showAddQModal, setShowAddQModal] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null); // { ...q, optionsText }

  // Blasts state
  const [blastSubject, setBlastSubject] = useState('');
  const [blastMessage, setBlastMessage] = useState('');
  const [blastAudience, setBlastAudience] = useState('confirmed');
  const [sendingBlast, setSendingBlast] = useState(false);

  const publicUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/events/${slug}`
    : `https://node.sofegroup.com/events/${slug}`;

  const flash = (ok, msg) => {
    setNotice({ ok, msg });
    setTimeout(() => setNotice((prev) => (prev?.msg === msg ? null : prev)), 4500);
  };

  const loadData = useCallback(async (u) => {
    if (!u) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setAccessError('');
    try {
      const token = await u.getIdToken();
      const [cRes, bRes] = await Promise.all([
        fetch(`/api/events/${encodeURIComponent(slug)}/checkin`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }),
        fetch(`/api/events/${encodeURIComponent(slug)}/blast`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }),
      ]);
      const data = await cRes.json();
      if (!cRes.ok || !data.success) {
        setAccessError(data.error || 'Access denied.');
        return;
      }
      setEventInfo(data.event);
      setStats(data.stats || {});
      setAttendees(data.attendees || []);
      setVisibility(data.event?.visibility === 'private' ? 'private' : 'public');
      setRequireApproval(Boolean(data.event?.require_approval));
      setCoverImage(data.event?.cover_image || '');
      setTagline(data.event?.tagline || '');
      setDescription(data.event?.description || '');
      setRegConfig(data.event?.registration_config || DEFAULT_REGISTRATION_CONFIG);

      if (bRes.ok) {
        const bData = await bRes.json();
        if (bData.success) setBlasts(bData.blasts || []);
      }
    } catch (err) {
      setAccessError(err?.message || 'Failed to load Event Studio.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u || null);
      setAuthReady(true);
      if (u) loadData(u);
      else setLoading(false);
    });
    return () => unsub();
  }, [loadData]);

  const patchEvent = async (payload, okMessage = 'Saved changes!') => {
    if (!user) return;
    setSaving(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        flash(false, data.error || 'Update failed.');
        return;
      }
      flash(true, okMessage);
      loadData(user);
    } catch (err) {
      flash(false, err?.message || 'Network error.');
    } finally {
      setSaving(false);
    }
  };

  const handleGuestAction = async (ticketId, action) => {
    await patchEvent(
      { action, ticket_id: ticketId },
      action === 'approve_ticket' ? 'Guest approved & QR pass activated!' : 'Guest declined.'
    );
    if (selectedGuest?.id === ticketId) setSelectedGuest(null);
  };

  const handleSaveRegistration = async (nextCfg = regConfig, nextApproval = requireApproval) => {
    await patchEvent(
      { registration_config: nextCfg, require_approval: nextApproval },
      'Registration questions saved!'
    );
  };

  const openNewQuestion = (typeId) => {
    const meta = REGISTRATION_QUESTION_TYPES.find((t) => t.id === typeId);
    setShowAddQModal(false);
    setEditingQuestion({
      id: `q_${Date.now().toString(36)}`,
      type: typeId,
      label: typeId === 'terms' ? 'I agree to the event code of conduct and terms.' : typeId === 'phone' ? 'WhatsApp Phone Number' : typeId === 'social' ? 'Your X (Twitter) or LinkedIn Handle' : typeId === 'company' ? 'Company / University / DAO' : typeId === 'website' ? 'Portfolio or GitHub URL' : '',
      length: 'short',
      multi_select: false,
      optionsText: typeId === 'options' ? 'Sofe Group Community, X, Facebook, LinkedIn, A Friend' : '',
      required: false,
      isNew: true,
    });
  };

  const saveEditingQuestion = () => {
    if (!editingQuestion || !editingQuestion.label.trim()) {
      flash(false, 'Please enter a question prompt.');
      return;
    }
    const cleanQ = {
      id: editingQuestion.id,
      type: editingQuestion.type,
      label: editingQuestion.label.trim(),
      length: editingQuestion.length === 'multiline' ? 'multiline' : 'short',
      multi_select: Boolean(editingQuestion.multi_select),
      options: editingQuestion.type === 'options'
        ? String(editingQuestion.optionsText || '').split(',').map((o) => o.trim()).filter(Boolean)
        : [],
      required: Boolean(editingQuestion.required),
    };
    const nextList = editingQuestion.isNew
      ? [...(regConfig.custom_questions || []), cleanQ]
      : (regConfig.custom_questions || []).map((q) => (q.id === cleanQ.id ? cleanQ : q));
    const nextCfg = { ...regConfig, custom_questions: nextList };
    setRegConfig(nextCfg);
    setEditingQuestion(null);
    handleSaveRegistration(nextCfg, requireApproval);
  };

  const deleteQuestion = (qId) => {
    const nextCfg = {
      ...regConfig,
      custom_questions: (regConfig.custom_questions || []).filter((q) => q.id !== qId),
    };
    setRegConfig(nextCfg);
    setEditingQuestion(null);
    handleSaveRegistration(nextCfg, requireApproval);
  };

  const handleSendBlast = async (e) => {
    e.preventDefault();
    if (!user || !blastSubject.trim() || !blastMessage.trim()) return;
    setSendingBlast(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}/blast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subject: blastSubject, message: blastMessage, audience: blastAudience }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        flash(false, data.error || 'Could not send blast.');
        return;
      }
      flash(true, `Event blast delivered to ${data.recipient_count} guest(s)!`);
      setBlastSubject('');
      setBlastMessage('');
      loadData(user);
    } catch (err) {
      flash(false, err?.message || 'Network error.');
    } finally {
      setSendingBlast(false);
    }
  };

  const downloadEventQr = () => {
    const url = generateQrPngDataUrl(publicUrl, 720);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-event-qr.png`;
    a.click();
  };

  const copyEventUrl = () => {
    navigator.clipboard?.writeText(publicUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const exportFullCsv = () => {
    const customQs = regConfig.custom_questions || [];
    const header = [
      'Ticket Code', 'Name', 'Email', 'Phone', 'ETH Address', 'SOL Address',
      'Tier', 'Status', 'Checked In', 'Payment Method', 'Paid NGN', 'TX / Ref', 'Chapter', 'Ref Code',
      ...customQs.map((q) => q.label),
    ];
    const rows = attendees.map((a) => [
      a.ticket_code, a.user_name, a.user_email, a.phone || '', a.eth_address || '', a.sol_address || '',
      a.tier_name, a.status, a.checked_in ? 'YES' : 'NO', a.payment_method, a.total_paid_ngn,
      a.payment_reference || '', a.chapter_slug || '', a.ref_code || '',
      ...customQs.map((q) => a.registration_answers?.[q.id] || ''),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-guests-full.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredGuests = useMemo(() => {
    const q = guestSearch.trim().toLowerCase();
    return attendees.filter((a) => {
      if (guestFilter === 'confirmed' && a.status !== 'confirmed') return false;
      if (guestFilter === 'pending' && a.status !== 'pending_approval' && a.status !== 'pending_payment') return false;
      if (guestFilter === 'checked_in' && !a.checked_in) return false;
      if (guestFilter === 'rejected' && a.status !== 'rejected') return false;
      if (!q) return true;
      return `${a.user_name} ${a.user_email} ${a.ticket_code} ${a.phone || ''}`.toLowerCase().includes(q);
    });
  }, [attendees, guestFilter, guestSearch]);

  const tierBreakdown = useMemo(() => {
    const map = {};
    attendees.forEach((a) => {
      if (a.status === 'rejected') return;
      map[a.tier_name] = (map[a.tier_name] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [attendees]);

  const referralBreakdown = useMemo(() => {
    const map = {};
    attendees.forEach((a) => {
      if (a.status === 'rejected') return;
      const key = a.ref_code || a.chapter_slug || 'Direct Link';
      map[key] = (map[key] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [attendees]);

  const checkinRate = stats.confirmed_count > 0 ? Math.round((stats.checked_in_count / stats.confirmed_count) * 100) : 0;
  const approvalRate = stats.total_rsvps > 0 ? Math.round((stats.confirmed_count / stats.total_rsvps) * 100) : 0;

  return (
    <div className="em-wrap">
      <style>{`
        .em-wrap { max-width: 1120px; margin: 0 auto; padding: 5.8rem 1.25rem 5rem; color: var(--white); box-sizing: border-box; }
        .em-tabs { display: flex; gap: 0.25rem; border-bottom: 1px solid var(--border); margin: 1.15rem 0 1.35rem; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; padding-bottom: 0; }
        .em-tabs::-webkit-scrollbar { display: none; }
        .em-tab { padding: 0.65rem 0.9rem; border: none; background: transparent; color: var(--muted); font-size: 0.84rem; font-weight: 700; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; flex-shrink: 0; }
        .em-tab.active { color: var(--white); border-bottom-color: #FF8A00; }
        @media (max-width: 640px) {
          .em-tab { padding: 0.5rem 0.52rem; font-size: 0.71rem; }
          .em-tab i { display: none; }
        }
        .em-card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 1.35rem; margin-bottom: 1.15rem; }
        .em-input, .em-select, .em-textarea { width: 100%; box-sizing: border-box; background: var(--black); border: 1px solid var(--border); color: var(--white); border-radius: 9px; padding: 0.62rem 0.8rem; font-size: 0.85rem; outline: none; font-family: inherit; }
        .em-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; padding: 0.58rem 1rem; border-radius: 9px; font-weight: 700; font-size: 0.8rem; border: none; cursor: pointer; text-decoration: none; }
        .em-btn-primary { background: linear-gradient(135deg, #FF8A00 0%, #E65100 100%); color: #fff; }
        .em-btn-outline { background: transparent; border: 1px solid var(--border); color: var(--white); }
        .em-modal-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.72); display: flex; align-items: center; justify-content: center; padding: 1rem; }
        .em-modal { background: var(--panel); border: 1px solid var(--border); border-radius: 18px; width: 100%; max-width: 520px; max-height: 90vh; overflow-y: auto; padding: 1.4rem; }
      `}</style>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <Link href="/events/create?tab=hosted" style={{ color: '#FF8A00', fontSize: '0.78rem', fontWeight: 700, textDecoration: 'none' }}>
            ← All Hosted Events
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.3rem' }}>
            <h1 style={{ fontSize: 'clamp(1.45rem, 3vw, 2rem)', fontWeight: 800, margin: 0 }}>
              {eventInfo?.title || 'Event Studio'}
            </h1>
            {eventInfo && (
              <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: 999, background: visibility === 'private' ? 'rgba(167,139,250,0.2)' : 'rgba(16,185,129,0.18)', color: visibility === 'private' ? '#a78bfa' : '#10b981' }}>
                <i className={`fa-solid ${visibility === 'private' ? 'fa-lock' : 'fa-globe'}`} aria-hidden="true" /> {visibility === 'private' ? 'Private (Link Only)' : 'Public'}
              </span>
            )}
          </div>
          {eventInfo && (
            <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.25rem' }}>
              {formatEventDateWAT(eventInfo.start_at)} · {eventInfo.venue_name || eventInfo.city || 'Online'}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link href={`/events/${slug}`} className="em-btn em-btn-outline">
            Event Page <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
          </Link>
          <Link href={`/events/${slug}/checkin`} className="em-btn em-btn-primary">
            <i className="fa-solid fa-qrcode" aria-hidden="true" /> Door Scanner
          </Link>
        </div>
      </div>

      {notice && (
        <div style={{
          marginTop: '1rem',
          padding: '0.72rem 1rem',
          borderRadius: 10,
          background: notice.ok ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.16)',
          border: `1px solid ${notice.ok ? '#10b981' : '#ef4444'}`,
          color: notice.ok ? '#10b981' : '#fca5a5',
          fontSize: '0.84rem',
          fontWeight: 700,
        }}>
          {notice.ok ? '✓ ' : '⚠ '} {notice.msg}
        </div>
      )}

      {!authReady || loading ? (
        <div className="em-card" style={{ marginTop: '1.5rem', textAlign: 'center', padding: '3rem' }}>
          <i className="fa-solid fa-spinner fa-spin" style={{ color: '#FF8A00', fontSize: '1.5rem' }} aria-hidden="true" />
        </div>
      ) : !user ? (
        <div className="em-card" style={{ marginTop: '1.5rem', textAlign: 'center', padding: '2.5rem' }}>
          <p style={{ color: 'var(--muted)', marginBottom: '1rem' }}>Sign in with the host account to manage this event.</p>
          <Link href={`/login?redirect=${encodeURIComponent(`/events/${slug}/manage`)}`} className="em-btn em-btn-primary">Sign In →</Link>
        </div>
      ) : accessError ? (
        <div className="em-card" style={{ marginTop: '1.5rem', textAlign: 'center', color: '#fca5a5', borderColor: '#ef4444' }}>
          {accessError}
        </div>
      ) : (
        <>
          <div className="em-tabs" role="tablist">
            {[
              { id: 'overview', label: 'Overview', icon: 'fa-solid fa-house' },
              { id: 'guests', label: `Guests (${attendees.filter((a) => a.status !== 'rejected').length})`, icon: 'fa-solid fa-users' },
              { id: 'registration', label: 'Registration', icon: 'fa-solid fa-clipboard-list' },
              { id: 'blasts', label: `Blasts (${blasts.length})`, icon: 'fa-solid fa-paper-plane' },
              { id: 'insights', label: 'Insights', icon: 'fa-solid fa-chart-line' },
            ].map((t) => (
              <button key={t.id} type="button" className={`em-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                <i className={t.icon} style={{ marginRight: 6 }} aria-hidden="true" />{t.label}
              </button>
            ))}
          </div>

          {/* ── TAB 1: OVERVIEW ── */}
          {tab === 'overview' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.15rem', alignItems: 'start' }}>
              <div>
                <div className="em-card" style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#FF8A00', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.6rem' }}>
                    Shareable Event QR Code
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.85rem' }}>
                    <QrCodeImage value={publicUrl} size={196} alt={`QR Code for ${eventInfo?.title}`} />
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--muted)', wordBreak: 'break-all', marginBottom: '0.9rem' }}>
                    {publicUrl}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button type="button" onClick={downloadEventQr} className="em-btn em-btn-primary">
                      <i className="fa-solid fa-download" aria-hidden="true" /> Download QR PNG
                    </button>
                    <button type="button" onClick={copyEventUrl} className="em-btn em-btn-outline">
                      <i className="fa-solid fa-link" aria-hidden="true" /> {copiedLink ? 'Copied!' : 'Copy Link'}
                    </button>
                  </div>
                </div>

                <div className="em-card">
                  <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.98rem' }}>Event Visibility &amp; Approval</h3>
                  <div style={{ marginBottom: '0.85rem' }}>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.35rem', textTransform: 'uppercase' }}>Who Can Discover This Event?</label>
                    <select className="em-select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                      <option value="public">Public — Visible on /events &amp; Search Engines</option>
                      <option value="private">Private — Only People With the Link</option>
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.84rem', cursor: 'pointer', marginBottom: '0.95rem' }}>
                    <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} />
                    <span><strong>Require Host Approval</strong> for new guest registrations</span>
                  </label>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => patchEvent({ visibility, require_approval: requireApproval }, 'Visibility & approval settings saved!')}
                    className="em-btn em-btn-primary"
                    style={{ width: '100%' }}
                  >
                    Save Settings
                  </button>
                </div>
              </div>

              <div className="em-card">
                <h3 style={{ margin: '0 0 1rem', fontSize: '0.98rem' }}>Quick Edit Event Details</h3>
                <div style={{ marginBottom: '1rem' }}>
                  <EventCoverUploader value={coverImage} onChange={setCoverImage} user={user} label="Cover Image" />
                </div>
                <div style={{ marginBottom: '0.85rem' }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase' }}>Tagline</label>
                  <input className="em-input" value={tagline} onChange={(e) => setTagline(e.target.value)} />
                </div>
                <div style={{ marginBottom: '0.95rem' }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase' }}>Description &amp; Agenda</label>
                  <textarea className="em-textarea" style={{ minHeight: 130 }} value={description} onChange={(e) => setDescription(e.target.value)} />
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => patchEvent({ cover_image: coverImage, tagline, description }, 'Event details updated!')}
                  className="em-btn em-btn-primary"
                >
                  Save Event Details
                </button>
              </div>
            </div>
          )}

          {/* ── TAB 2: GUESTS ── */}
          {tab === 'guests' && (
            <div className="em-card" style={{ overflowX: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'confirmed', label: `Going (${stats.confirmed_count || 0})` },
                    { id: 'pending', label: `Pending (${stats.pending_count || 0})` },
                    { id: 'checked_in', label: `Checked In (${stats.checked_in_count || 0})` },
                    { id: 'rejected', label: 'Declined' },
                  ].map((f) => (
                    <button key={f.id} type="button" onClick={() => setGuestFilter(f.id)} className={guestFilter === f.id ? 'em-btn em-btn-primary' : 'em-btn em-btn-outline'} style={{ padding: '0.38rem 0.72rem', fontSize: '0.74rem' }}>
                      {f.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <input className="em-input" style={{ width: 200, padding: '0.42rem 0.72rem' }} placeholder="Search guests..." value={guestSearch} onChange={(e) => setGuestSearch(e.target.value)} />
                  <button type="button" onClick={exportFullCsv} className="em-btn em-btn-outline" style={{ padding: '0.42rem 0.85rem' }}>
                    <i className="fa-solid fa-file-csv" aria-hidden="true" /> Export CSV
                  </button>
                </div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--muted)' }}>
                    <th style={{ padding: '0.55rem' }}>Guest</th>
                    <th style={{ padding: '0.55rem' }}>Tier</th>
                    <th style={{ padding: '0.55rem' }}>Status</th>
                    <th style={{ padding: '0.55rem' }}>Responses</th>
                    <th style={{ padding: '0.55rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGuests.length === 0 ? (
                    <tr><td colSpan={5} style={{ padding: '1.8rem', textAlign: 'center', color: 'var(--muted)' }}>No guests in this view yet.</td></tr>
                  ) : filteredGuests.map((g) => (
                    <tr key={g.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                      <td style={{ padding: '0.6rem' }}>
                        <div style={{ fontWeight: 700 }}>{g.user_name}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>{g.user_email} {g.phone ? `· ${g.phone}` : ''}</div>
                      </td>
                      <td style={{ padding: '0.6rem' }}>{g.tier_name}</td>
                      <td style={{ padding: '0.6rem' }}>
                        <span style={{
                          fontSize: '0.67rem',
                          fontWeight: 800,
                          padding: '0.18rem 0.52rem',
                          borderRadius: 999,
                          background: g.checked_in ? 'rgba(16,185,129,0.2)' : g.status === 'confirmed' ? 'rgba(91,140,255,0.2)' : g.status === 'rejected' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)',
                          color: g.checked_in ? '#10b981' : g.status === 'confirmed' ? '#5B8CFF' : g.status === 'rejected' ? '#f87171' : '#f59e0b',
                        }}>
                          {g.checked_in ? 'CHECKED IN' : g.status.toUpperCase().replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem' }}>
                        <button type="button" onClick={() => setSelectedGuest(g)} className="em-btn em-btn-outline" style={{ padding: '0.28rem 0.6rem', fontSize: '0.7rem' }}>
                          View Answers
                        </button>
                      </td>
                      <td style={{ padding: '0.6rem', textAlign: 'right' }}>
                        {(g.status === 'pending_approval' || g.status === 'pending_payment') ? (
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            <button type="button" onClick={() => handleGuestAction(g.id, 'approve_ticket')} style={{ padding: '0.32rem 0.62rem', borderRadius: 7, border: 'none', background: '#10b981', color: '#052e16', fontWeight: 800, fontSize: '0.7rem', cursor: 'pointer' }}>Approve</button>
                            <button type="button" onClick={() => handleGuestAction(g.id, 'reject_ticket')} style={{ padding: '0.32rem 0.62rem', borderRadius: 7, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 700, fontSize: '0.7rem', cursor: 'pointer' }}>Decline</button>
                          </div>
                        ) : (
                          <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: 'var(--muted)' }}>{g.ticket_code}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ── TAB 3: REGISTRATION BUILDER (LUMA STYLE) ── */}
          {tab === 'registration' && (
            <div className="em-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Registration Questions</h2>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--muted)' }}>
                    Choose what information guests must provide when registering for your event.
                  </p>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.45rem 0.85rem', borderRadius: 999, background: requireApproval ? 'rgba(245,158,11,0.16)' : 'var(--black)', border: '1px solid var(--border)', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}>
                  <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} />
                  Approval Required
                </label>
              </div>

              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#10b981', marginBottom: '0.5rem' }}>
                <i className="fa-solid fa-user" style={{ marginRight: 6 }} aria-hidden="true" /> Personal Information
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.65rem', marginBottom: '1.35rem' }}>
                <div style={{ background: 'var(--black)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.65rem 0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                  <span>Name</span><strong style={{ color: 'var(--muted)' }}>Full Name</strong>
                </div>
                <div style={{ background: 'var(--black)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.65rem 0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                  <span>Email</span><strong style={{ color: 'var(--muted)' }}>Required</strong>
                </div>
                <div style={{ background: 'var(--black)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.45rem 0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', gap: '0.5rem' }}>
                  <span>Phone</span>
                  <select className="em-select" style={{ width: 'auto', padding: '0.3rem 0.5rem', fontSize: '0.76rem' }} value={regConfig.phone} onChange={(e) => setRegConfig({ ...regConfig, phone: e.target.value })}>
                    <option value="off">Off</option>
                    <option value="optional">Optional</option>
                    <option value="required">Required</option>
                  </select>
                </div>
              </div>

              <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#a78bfa', marginBottom: '0.5rem' }}>
                <i className="fa-solid fa-wallet" style={{ marginRight: 6 }} aria-hidden="true" /> Web3 Identity
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.65rem', marginBottom: '1.35rem' }}>
                <div style={{ background: 'var(--black)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.45rem 0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', gap: '0.5rem' }}>
                  <span>ETH / EVM Address</span>
                  <select className="em-select" style={{ width: 'auto', padding: '0.3rem 0.5rem', fontSize: '0.76rem' }} value={regConfig.eth_address} onChange={(e) => setRegConfig({ ...regConfig, eth_address: e.target.value })}>
                    <option value="off">Off</option>
                    <option value="optional">Optional</option>
                    <option value="required">Required</option>
                  </select>
                </div>
                <div style={{ background: 'var(--black)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.45rem 0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', gap: '0.5rem' }}>
                  <span>SOL Address</span>
                  <select className="em-select" style={{ width: 'auto', padding: '0.3rem 0.5rem', fontSize: '0.76rem' }} value={regConfig.sol_address} onChange={(e) => setRegConfig({ ...regConfig, sol_address: e.target.value })}>
                    <option value="off">Off</option>
                    <option value="optional">Optional</option>
                    <option value="required">Required</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#FF8A00' }}>
                  <i className="fa-solid fa-circle-question" style={{ marginRight: 6 }} aria-hidden="true" /> Custom Questions ({(regConfig.custom_questions || []).length})
                </span>
                <button type="button" onClick={() => setShowAddQModal(true)} className="em-btn em-btn-outline" style={{ padding: '0.42rem 0.85rem' }}>
                  + Add Question
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '1.25rem' }}>
                {(regConfig.custom_questions || []).length === 0 ? (
                  <div style={{ padding: '1.25rem', borderRadius: 10, border: '1px dashed var(--border)', textAlign: 'center', color: 'var(--muted)', fontSize: '0.82rem' }}>
                    No custom questions yet. Click &ldquo;+ Add Question&rdquo; to collect X handles, campus chapter, expectations, or consent terms.
                  </div>
                ) : (regConfig.custom_questions || []).map((q) => (
                  <div key={q.id} style={{ background: 'var(--black)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.75rem 0.95rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                    <div>
                      <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>{q.label}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: '0.15rem' }}>
                        {q.type.toUpperCase()}{q.required ? ' · Required' : ' · Optional'}
                        {q.type === 'options' && q.options?.length ? ` · ${q.options.length} options (${q.multi_select ? 'Multi-Select' : 'Single'})` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingQuestion({ ...q, optionsText: (q.options || []).join(', '), isNew: false })}
                      className="em-btn em-btn-outline"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.74rem' }}
                    >
                      <i className="fa-solid fa-pen" aria-hidden="true" /> Edit
                    </button>
                  </div>
                ))}
              </div>

              <button type="button" disabled={saving} onClick={() => handleSaveRegistration(regConfig, requireApproval)} className="em-btn em-btn-primary">
                {saving ? 'Saving...' : 'Save Registration Form'}
              </button>
            </div>
          )}

          {/* ── TAB 4: BLASTS ── */}
          {tab === 'blasts' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.15rem', alignItems: 'start' }}>
              <form className="em-card" onSubmit={handleSendBlast}>
                <h3 style={{ margin: '0 0 0.85rem', fontSize: '1rem' }}>Send In-App Event Blast</h3>
                <div style={{ marginBottom: '0.75rem' }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase' }}>Target Audience</label>
                  <select className="em-select" value={blastAudience} onChange={(e) => setBlastAudience(e.target.value)}>
                    <option value="confirmed">Confirmed Guests (Going)</option>
                    <option value="pending">Pending Approval / Payment</option>
                    <option value="checked_in">Checked-In Attendees Only</option>
                    <option value="all">All Non-Declined Guests</option>
                  </select>
                </div>
                <div style={{ marginBottom: '0.75rem' }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase' }}>Subject</label>
                  <input className="em-input" value={blastSubject} onChange={(e) => setBlastSubject(e.target.value)} placeholder="e.g. Doors open in 1 hour — bring your QR pass!" required />
                </div>
                <div style={{ marginBottom: '0.9rem' }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase' }}>Message</label>
                  <textarea className="em-textarea" style={{ minHeight: 120 }} value={blastMessage} onChange={(e) => setBlastMessage(e.target.value)} placeholder="Share venue directions, stream link reminder, or post-event slides..." required />
                </div>
                <button type="submit" disabled={sendingBlast} className="em-btn em-btn-primary" style={{ width: '100%' }}>
                  {sendingBlast ? 'Sending Blast...' : 'Send Blast Notification →'}
                </button>
              </form>

              <div className="em-card">
                <h3 style={{ margin: '0 0 0.85rem', fontSize: '1rem' }}>Sent Blasts History</h3>
                {blasts.length === 0 ? (
                  <p style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>No blasts sent yet for this event.</p>
                ) : blasts.map((b) => (
                  <div key={b.id} style={{ borderBottom: '1px solid var(--border)', padding: '0.75rem 0' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{b.subject}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--muted)', margin: '0.2rem 0' }}>{b.message}</div>
                    <div style={{ fontSize: '0.68rem', color: '#FF8A00' }}>
                      Sent to {b.recipient_count} ({b.audience}) · {formatEventDateWAT(b.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── TAB 5: INSIGHTS ── */}
          {tab === 'insights' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.9rem', marginBottom: '1.25rem' }}>
                {[
                  { label: 'Total Registrations', val: stats.total_rsvps || 0, color: '#5B8CFF' },
                  { label: 'Approval Rate', val: `${approvalRate}%`, color: '#a78bfa' },
                  { label: 'Check-In Turnout', val: `${checkinRate}%`, color: '#10b981' },
                  { label: 'Host Net Revenue', val: `₦${(stats.host_net_ngn || 0).toLocaleString('en-NG')}`, color: '#FF8A00' },
                ].map((k) => (
                  <div key={k.label} className="em-card" style={{ marginBottom: 0 }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 700 }}>{k.label}</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: k.color, marginTop: '0.25rem' }}>{k.val}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.15rem' }}>
                <div className="em-card">
                  <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.98rem' }}>Tickets by Tier</h3>
                  {tierBreakdown.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>No registrations yet.</p> : tierBreakdown.map(([name, count]) => (
                    <div key={name} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.45rem 0', borderBottom: '1px solid rgba(148,163,184,0.1)', fontSize: '0.84rem' }}>
                      <span>{name}</span><strong>{count}</strong>
                    </div>
                  ))}
                </div>
                <div className="em-card">
                  <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.98rem' }}>Top Referral / Chapter Sources</h3>
                  {referralBreakdown.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: '0.82rem' }}>No registrations yet.</p> : referralBreakdown.map(([src, count]) => (
                    <div key={src} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.45rem 0', borderBottom: '1px solid rgba(148,163,184,0.1)', fontSize: '0.84rem' }}>
                      <span>{src}</span><strong>{count}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── ADD QUESTION TYPE MODAL (LUMA STYLE) ── */}
      {showAddQModal && (
        <div className="em-modal-backdrop" onClick={() => setShowAddQModal(false)}>
          <div className="em-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Add Question</h3>
              <button type="button" onClick={() => setShowAddQModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: '1.1rem', cursor: 'pointer' }}>×</button>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--muted)', margin: '0 0 1rem' }}>Ask guests custom questions when they register.</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.6rem' }}>
              {REGISTRATION_QUESTION_TYPES.map((qt) => (
                <button
                  key={qt.id}
                  type="button"
                  onClick={() => openNewQuestion(qt.id)}
                  style={{
                    background: 'var(--black)',
                    border: '1px solid var(--border)',
                    borderRadius: 11,
                    padding: '0.8rem',
                    color: 'var(--white)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                  }}
                >
                  <i className={qt.icon} style={{ color: '#FF8A00', width: 18, textAlign: 'center' }} aria-hidden="true" />
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>{qt.label}</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--muted)' }}>{qt.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT QUESTION MODAL ── */}
      {editingQuestion && (
        <div className="em-modal-backdrop" onClick={() => setEditingQuestion(null)}>
          <div className="em-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.08rem' }}>{editingQuestion.isNew ? 'Add Question' : 'Edit Question'} ({editingQuestion.type})</h3>
              <button type="button" onClick={() => setEditingQuestion(null)} style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: '1.1rem', cursor: 'pointer' }}>×</button>
            </div>
            <div style={{ marginBottom: '0.85rem' }}>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase' }}>Question</label>
              <input className="em-input" value={editingQuestion.label} onChange={(e) => setEditingQuestion({ ...editingQuestion, label: e.target.value })} placeholder="Ask guests anything..." />
            </div>
            {editingQuestion.type === 'text' && (
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem' }}>
                <button type="button" onClick={() => setEditingQuestion({ ...editingQuestion, length: 'short' })} className={editingQuestion.length === 'short' ? 'em-btn em-btn-primary' : 'em-btn em-btn-outline'} style={{ flex: 1 }}>Short</button>
                <button type="button" onClick={() => setEditingQuestion({ ...editingQuestion, length: 'multiline' })} className={editingQuestion.length === 'multiline' ? 'em-btn em-btn-primary' : 'em-btn em-btn-outline'} style={{ flex: 1 }}>Multi-Line</button>
              </div>
            )}
            {editingQuestion.type === 'options' && (
              <>
                <div style={{ marginBottom: '0.75rem' }}>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--muted)', marginBottom: '0.3rem', textTransform: 'uppercase' }}>Options (comma-separated)</label>
                  <textarea className="em-textarea" style={{ minHeight: 75 }} value={editingQuestion.optionsText} onChange={(e) => setEditingQuestion({ ...editingQuestion, optionsText: e.target.value })} />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', marginBottom: '0.85rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={editingQuestion.multi_select} onChange={(e) => setEditingQuestion({ ...editingQuestion, multi_select: e.target.checked })} />
                  Allow multiple selections
                </label>
              </>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', marginBottom: '1.15rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={editingQuestion.required} onChange={(e) => setEditingQuestion({ ...editingQuestion, required: e.target.checked })} />
              Required
            </label>
            <div style={{ display: 'flex', gap: '0.55rem' }}>
              <button type="button" onClick={saveEditingQuestion} className="em-btn em-btn-primary" style={{ flex: 1 }}>Save Changes</button>
              {!editingQuestion.isNew && (
                <button type="button" onClick={() => deleteQuestion(editingQuestion.id)} className="em-btn em-btn-outline" style={{ color: '#f87171', borderColor: '#ef4444' }}>
                  <i className="fa-solid fa-trash" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── GUEST REGISTRATION ANSWERS MODAL ── */}
      {selectedGuest && (
        <div className="em-modal-backdrop" onClick={() => setSelectedGuest(null)}>
          <div className="em-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem' }}>{selectedGuest.user_name}</h3>
                <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>{selectedGuest.user_email} · {selectedGuest.ticket_code}</div>
              </div>
              <button type="button" onClick={() => setSelectedGuest(null)} style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: '1.2rem', cursor: 'pointer' }}>×</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.82rem' }}>
              {selectedGuest.phone && <div><strong>Phone:</strong> {selectedGuest.phone}</div>}
              {selectedGuest.eth_address && <div style={{ wordBreak: 'break-all' }}><strong>ETH/EVM:</strong> {selectedGuest.eth_address}</div>}
              {selectedGuest.sol_address && <div style={{ wordBreak: 'break-all' }}><strong>SOL:</strong> {selectedGuest.sol_address}</div>}
              {selectedGuest.payment_reference && <div style={{ wordBreak: 'break-all' }}><strong>TX / Payment Ref:</strong> {selectedGuest.payment_reference} ({selectedGuest.payment_method})</div>}
              {(regConfig.custom_questions || []).map((q) => (
                <div key={q.id} style={{ background: 'var(--black)', border: '1px solid var(--border)', borderRadius: 9, padding: '0.6rem 0.8rem' }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted)', fontWeight: 700 }}>{q.label}</div>
                  <div style={{ marginTop: '0.2rem' }}>{selectedGuest.registration_answers?.[q.id] || '—'}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
