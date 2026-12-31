'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import jsQR from 'jsqr';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { formatEventDateWAT } from '@/lib/eventsHelper';
import QrCodeImage, { generateQrPngDataUrl } from '@/components/QrCodeImage';

export default function EventCheckinClient({ slug }) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState('');
  const [eventInfo, setEventInfo] = useState(null);
  const [stats, setStats] = useState({ total_rsvps: 0, confirmed_count: 0, pending_count: 0, checked_in_count: 0, gross_revenue_ngn: 0, platform_fees_ngn: 0, host_net_ngn: 0 });
  const [attendees, setAttendees] = useState([]);

  const [manualCode, setManualCode] = useState('');
  const [filterText, setFilterText] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [showEventQr, setShowEventQr] = useState(true);

  // Universal jsQR camera scanner
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNote, setCameraNote] = useState('');
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScanRef = useRef({ code: '', ts: 0 });

  const publicUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/events/${slug}`
    : `https://node.sofegroup.com/events/${slug}`;

  const loadConsole = useCallback(async (u) => {
    if (!u) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setAccessError('');
    try {
      const token = await u.getIdToken();
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}/checkin`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setAccessError(data.error || 'Access denied.');
        return;
      }
      setEventInfo(data.event);
      setStats(data.stats);
      setAttendees(data.attendees || []);
    } catch (err) {
      setAccessError(err?.message || 'Failed to load check-in console.');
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
      if (u) loadConsole(u);
      else setLoading(false);
    });
    return () => unsub();
  }, [loadConsole]);

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const submitCheckin = useCallback(async (payload) => {
    if (!user || processing) return;
    setProcessing(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}/checkin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setScanResult({ ok: true, msg: data.message || 'Checked in!' });
        setManualCode('');
        loadConsole(user);
      } else {
        setScanResult({ ok: false, msg: data.error || 'Check-in failed.' });
      }
    } catch (err) {
      setScanResult({ ok: false, msg: err?.message || 'Network error.' });
    } finally {
      setProcessing(false);
    }
  }, [user, processing, slug, loadConsole]);

  const startCamera = async () => {
    setCameraNote('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraNote('Camera access is not available on this device/browser. Use manual Ticket Code input below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas) return;
        video.srcObject = stream;
        video.play().catch(() => {});
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        const tick = () => {
          if (!streamRef.current) return;
          if (video.readyState >= 2 && video.videoWidth > 0) {
            const w = Math.min(640, video.videoWidth);
            const h = Math.round((video.videoHeight / video.videoWidth) * w);
            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
            }
            ctx.drawImage(video, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h);
            const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
            if (decoded?.data) {
              const val = String(decoded.data).trim();
              const now = Date.now();
              if (val !== lastScanRef.current.code || now - lastScanRef.current.ts > 3500) {
                lastScanRef.current = { code: val, ts: now };
                submitCheckin(val.startsWith('SOFEQR1.') ? { qr_token: val } : { ticket_code: val.toUpperCase() });
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }, 120);
    } catch {
      setCameraNote('Camera permission denied or no camera detected. You can still type Ticket Codes below.');
    }
  };

  const handlePaymentAction = async (ticketId, action) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/events/${encodeURIComponent(slug)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, ticket_id: ticketId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setScanResult({ ok: true, msg: action === 'approve_ticket' ? 'Guest approved & ticket confirmed!' : 'Ticket declined.' });
        loadConsole(user);
      } else {
        setScanResult({ ok: false, msg: data.error || 'Action failed.' });
      }
    } catch (err) {
      setScanResult({ ok: false, msg: err?.message || 'Network error.' });
    }
  };

  const exportCsv = () => {
    const header = ['Ticket Code', 'Name', 'Email', 'Phone', 'Tier', 'Status', 'Payment Method', 'Paid NGN', 'Checked In', 'Checked In At'];
    const rows = attendees.map((a) => [
      a.ticket_code, a.user_name, a.user_email, a.phone || '', a.tier_name,
      a.status, a.payment_method, a.total_paid_ngn, a.checked_in ? 'YES' : 'NO', a.checked_in_at || '',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-attendees.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadEventQr = () => {
    const url = generateQrPngDataUrl(publicUrl, 720);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-event-qr.png`;
    a.click();
  };

  const filteredAttendees = attendees.filter((a) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return `${a.user_name} ${a.user_email} ${a.ticket_code} ${a.tier_name}`.toLowerCase().includes(q);
  });

  const checkinPct = stats.confirmed_count > 0 ? Math.round((stats.checked_in_count / stats.confirmed_count) * 100) : 0;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', padding: '5.8rem 1.25rem 4rem', color: 'var(--white)', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
        <div>
          <Link href={`/events/${slug}`} style={{ color: '#FF8A00', fontSize: '0.8rem', fontWeight: 700, textDecoration: 'none' }}>← Back to Event Page</Link>
          <h1 style={{ fontSize: 'clamp(1.45rem, 3vw, 2rem)', fontWeight: 800, margin: '0.25rem 0 0' }}>Door QR Check-In Console</h1>
          {eventInfo && <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: '0.2rem' }}>{eventInfo.title} · {formatEventDateWAT(eventInfo.start_at)}</div>}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link href={`/events/${slug}/manage`} style={{ padding: '0.58rem 0.95rem', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--panel)', color: 'var(--white)', fontWeight: 700, fontSize: '0.8rem', textDecoration: 'none' }}>
            <i className="fa-solid fa-sliders" aria-hidden="true" /> Manage Studio
          </Link>
          {attendees.length > 0 && (
            <button type="button" onClick={exportCsv} style={{ padding: '0.58rem 1rem', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--panel)', color: 'var(--white)', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}>
              <i className="fa-solid fa-file-csv" aria-hidden="true" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {!authReady || loading ? (
        <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 14, padding: '3rem', textAlign: 'center' }}><i className="fa-solid fa-spinner fa-spin" style={{ color: '#FF8A00', fontSize: '1.5rem' }} aria-hidden="true" /></div>
      ) : !user ? (
        <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 14, padding: '2.5rem', textAlign: 'center' }}>
          <p style={{ color: 'var(--muted)', marginBottom: '1rem' }}>Sign in with the host or assigned check-in staff account.</p>
          <Link href={`/login?redirect=${encodeURIComponent(`/events/${slug}/checkin`)}`} className="btn-primary" style={{ textDecoration: 'none' }}>Sign In to Scanner →</Link>
        </div>
      ) : accessError ? (
        <div style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid #ef4444', borderRadius: 14, padding: '2rem', textAlign: 'center', color: '#fca5a5' }}>{accessError}</div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.85rem', marginBottom: '1.25rem' }}>
            {[
              { label: 'Confirmed RSVPs', val: stats.confirmed_count, color: '#5B8CFF' },
              { label: 'Checked In', val: `${stats.checked_in_count} (${checkinPct}%)`, color: '#10b981' },
              { label: 'Pending Approval', val: stats.pending_count, color: '#f59e0b' },
              { label: 'Host Net Revenue', val: `₦${(stats.host_net_ngn || 0).toLocaleString('en-NG')}`, color: '#FF8A00' },
            ].map((k) => (
              <div key={k.label} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.95rem' }}>
                <div style={{ fontSize: '0.66rem', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 700 }}>{k.label}</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: k.color, marginTop: '0.2rem' }}>{k.val}</div>
              </div>
            ))}
          </div>

          {/* Event Registration / Walk-In QR Card */}
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.15rem 1.3rem', marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <strong style={{ fontSize: '0.92rem' }}>
                <i className="fa-solid fa-qrcode" style={{ color: '#FF8A00', marginRight: 6 }} aria-hidden="true" />
                Event Walk-In / Share QR Code
              </strong>
              <button type="button" onClick={() => setShowEventQr((v) => !v)} style={{ padding: '0.35rem 0.75rem', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent', color: 'var(--white)', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}>
                {showEventQr ? 'Hide QR' : 'Show QR'}
              </button>
            </div>
            {showEventQr && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap', marginTop: '0.9rem' }}>
                <QrCodeImage value={publicUrl} size={132} alt="Event Registration QR Code" />
                <div style={{ flex: '1 1 220px' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.25rem' }}>Display at your event entrance</div>
                  <p style={{ fontSize: '0.78rem', color: 'var(--muted)', margin: '0 0 0.75rem', lineHeight: 1.5 }}>
                    Walk-in guests can scan this QR code to open the event page, create their free Sofe Node account, and get their ticket pass on the spot.
                  </p>
                  <button type="button" onClick={downloadEventQr} style={{ padding: '0.48rem 0.9rem', borderRadius: 8, border: 'none', background: '#FF8A00', color: '#1c0f00', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}>
                    <i className="fa-solid fa-download" aria-hidden="true" /> Download Event QR PNG
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Universal jsQR Scanner Panel */}
          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.3rem', marginBottom: '1.3rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
              <strong style={{ fontSize: '0.98rem' }}>
                <i className="fa-solid fa-camera" style={{ color: '#FF8A00', marginRight: 6 }} aria-hidden="true" />
                Scan Guest QR Pass or Enter Ticket Code
              </strong>
              {!cameraActive ? (
                <button type="button" onClick={startCamera} style={{ padding: '0.5rem 0.95rem', borderRadius: 9, border: 'none', background: '#1428FF', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
                  Start Camera Scanner
                </button>
              ) : (
                <button type="button" onClick={stopCamera} style={{ padding: '0.5rem 0.95rem', borderRadius: 9, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}>
                  Stop Camera
                </button>
              )}
            </div>

            {cameraNote && <div style={{ fontSize: '0.78rem', color: '#f59e0b', marginBottom: '0.75rem' }}>{cameraNote}</div>}

            {cameraActive && (
              <div style={{ marginBottom: '0.9rem', borderRadius: 12, overflow: 'hidden', maxWidth: 420, border: '2px solid #1428FF' }}>
                <video ref={videoRef} style={{ width: '100%', display: 'block' }} muted playsInline />
                <canvas ref={canvasRef} style={{ display: 'none' }} />
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = manualCode.trim();
                if (!val) return;
                submitCheckin(val.startsWith('SOFEQR1.') ? { qr_token: val } : { ticket_code: val.toUpperCase() });
              }}
              style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}
            >
              <input value={manualCode} onChange={(e) => setManualCode(e.target.value)} placeholder="SOFE-EVT-XXXXXX or paste QR token" style={{ flex: '1 1 240px', background: 'var(--black)', border: '1px solid var(--border)', color: 'var(--white)', borderRadius: 9, padding: '0.68rem 0.85rem', fontSize: '0.88rem' }} />
              <button type="submit" disabled={processing} style={{ padding: '0.68rem 1.25rem', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg, #FF8A00 0%, #E65100 100%)', color: '#fff', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer' }}>
                {processing ? 'Checking...' : 'Check In (+5 XP)'}
              </button>
            </form>

            {scanResult && (
              <div style={{ marginTop: '0.85rem', padding: '0.75rem 0.95rem', borderRadius: 10, background: scanResult.ok ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.16)', border: `1px solid ${scanResult.ok ? '#10b981' : '#ef4444'}`, color: scanResult.ok ? '#10b981' : '#fca5a5', fontSize: '0.85rem', fontWeight: 700 }}>
                {scanResult.ok ? '✓ ' : '⚠ '} {scanResult.msg}
              </div>
            )}
          </div>

          <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.25rem', overflowX: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.9rem' }}>
              <strong style={{ fontSize: '0.95rem' }}>Attendee Guest List ({filteredAttendees.length})</strong>
              <input type="search" value={filterText} onChange={(e) => setFilterText(e.target.value)} placeholder="Search name, email, or code..." style={{ background: 'var(--black)', border: '1px solid var(--border)', color: 'var(--white)', borderRadius: 8, padding: '0.45rem 0.75rem', fontSize: '0.8rem', minWidth: 210 }} />
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--muted)' }}>
                  <th style={{ padding: '0.55rem' }}>Attendee</th>
                  <th style={{ padding: '0.55rem' }}>Tier</th>
                  <th style={{ padding: '0.55rem' }}>Code</th>
                  <th style={{ padding: '0.55rem' }}>Payment</th>
                  <th style={{ padding: '0.55rem' }}>Status</th>
                  <th style={{ padding: '0.55rem', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredAttendees.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--muted)' }}>No attendees yet.</td></tr>
                ) : filteredAttendees.map((a) => (
                  <tr key={a.id} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                    <td style={{ padding: '0.6rem' }}><div style={{ fontWeight: 700 }}>{a.user_name}</div><div style={{ fontSize: '0.7rem', color: 'var(--muted)' }}>{a.user_email}</div></td>
                    <td style={{ padding: '0.6rem' }}>{a.tier_name}</td>
                    <td style={{ padding: '0.6rem', fontFamily: 'monospace' }}>{a.ticket_code}</td>
                    <td style={{ padding: '0.6rem' }}>{a.total_paid_ngn > 0 ? `₦${a.total_paid_ngn.toLocaleString('en-NG')}` : 'Free'}</td>
                    <td style={{ padding: '0.6rem' }}>
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '0.18rem 0.5rem', borderRadius: 999, background: a.checked_in ? 'rgba(16,185,129,0.2)' : a.status === 'pending_payment' || a.status === 'pending_approval' ? 'rgba(245,158,11,0.2)' : a.status === 'rejected' ? 'rgba(239,68,68,0.2)' : 'rgba(91,140,255,0.2)', color: a.checked_in ? '#10b981' : a.status === 'pending_payment' || a.status === 'pending_approval' ? '#f59e0b' : a.status === 'rejected' ? '#f87171' : '#5B8CFF' }}>
                        {a.checked_in ? 'CHECKED IN' : a.status.toUpperCase().replace('_', ' ')}
                      </span>
                    </td>
                    <td style={{ padding: '0.6rem', textAlign: 'right' }}>
                      {a.status === 'pending_payment' || a.status === 'pending_approval' ? (
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          <button type="button" onClick={() => handlePaymentAction(a.id, 'approve_ticket')} style={{ padding: '0.32rem 0.65rem', borderRadius: 7, border: 'none', background: '#10b981', color: '#052e16', fontWeight: 800, fontSize: '0.7rem', cursor: 'pointer' }}>Approve</button>
                          <button type="button" onClick={() => handlePaymentAction(a.id, 'reject_ticket')} style={{ padding: '0.32rem 0.65rem', borderRadius: 7, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 700, fontSize: '0.7rem', cursor: 'pointer' }}>Decline</button>
                        </div>
                      ) : a.status === 'confirmed' && !a.checked_in ? (
                        <button type="button" onClick={() => submitCheckin({ ticket_id: a.id })} style={{ padding: '0.35rem 0.7rem', borderRadius: 7, border: 'none', background: '#FF8A00', color: '#1c0f00', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer' }}>Check In</button>
                      ) : <span style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
