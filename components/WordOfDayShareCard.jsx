'use client';

import React, { useEffect, useRef, useState } from 'react';
import qrcode from '@/lib/qrcodeGenerator';

function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export default function WordOfDayShareCard({
  term,
  referralCode = '',
  studentName = '',
}) {
  const canvasRef = useRef(null);
  const [rendered, setRendered] = useState(false);
  const [shareMsg, setShareMsg] = useState('');

  const postPath = term?.slug ? `/glossary/${encodeURIComponent(term.slug)}` : '/glossary';
  const shareUrl = referralCode
    ? `https://node.sofegroup.com${postPath}?ref=${encodeURIComponent(referralCode)}`
    : `https://node.sofegroup.com${postPath}`;

  useEffect(() => {
    if (!term || !canvasRef.current) return;
    let cancelled = false;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawCard = (logoImg) => {
      if (cancelled) return;
      const W = 1080;
      const H = 1080;

      // Branded dark-navy editorial canvas
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#04080F');
      bg.addColorStop(0.55, '#080E1A');
      bg.addColorStop(1, '#0D1736');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Decorative subtle grid Glow
      const glow1 = ctx.createRadialGradient(900, 140, 20, 900, 140, 380);
      glow1.addColorStop(0, 'rgba(255, 138, 0, 0.22)');
      glow1.addColorStop(1, 'transparent');
      ctx.fillStyle = glow1;
      ctx.fillRect(0, 0, W, H);

      const glow2 = ctx.createRadialGradient(160, 920, 20, 160, 920, 420);
      glow2.addColorStop(0, 'rgba(20, 40, 255, 0.22)');
      glow2.addColorStop(1, 'transparent');
      ctx.fillStyle = glow2;
      ctx.fillRect(0, 0, W, H);

      // Outer border card
      drawRoundedRect(ctx, 40, 40, W - 80, H - 80, 28);
      ctx.strokeStyle = 'rgba(255, 138, 0, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Top Header Brand Row
      if (logoImg) {
        const aspect = logoImg.width / Math.max(1, logoImg.height);
        const lh = 46;
        ctx.drawImage(logoImg, 84, 82, lh * aspect, lh);
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 32px Poppins, Arial, sans-serif';
        ctx.fillText('SOFE NODE', 84, 116);
      }

      // Word of the Day Pill
      drawRoundedRect(ctx, W - 365, 84, 280, 44, 22);
      ctx.fillStyle = 'rgba(255, 138, 0, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 138, 0, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FF8A00';
      ctx.font = '700 17px Poppins, Arial, sans-serif';
      ctx.fillText('WEB3 WORD OF THE DAY', W - 340, 112);

      // Category Tag
      ctx.fillStyle = '#6B8CFF';
      ctx.font = '700 22px Poppins, Arial, sans-serif';
      ctx.fillText(String(term.category || 'Web3 Basics').toUpperCase(), 84, 200);

      // Main Term Word
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 58px Poppins, Arial, sans-serif';
      const titleLines = wrapCanvasText(ctx, term.word || '', W - 170).slice(0, 2);
      let curY = 266;
      for (const l of titleLines) {
        ctx.fillText(l, 84, curY);
        curY += 68;
      }

      // Plain-English Definition Box
      curY += 16;
      ctx.fillStyle = 'rgba(238, 244, 255, 0.94)';
      ctx.font = '500 30px Poppins, Arial, sans-serif';
      const defLines = wrapCanvasText(ctx, term.short_definition || '', W - 170).slice(0, 5);
      for (const l of defLines) {
        ctx.fillText(l, 84, curY);
        curY += 44;
      }

      // Practical Example Callout Box
      if (term.african_example) {
        const boxY = Math.max(curY + 26, 560);
        drawRoundedRect(ctx, 84, boxY, W - 168, 170, 18);
        ctx.fillStyle = 'rgba(13, 21, 38, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 40, 255, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#FF8A00';
        ctx.font = '700 18px Poppins, Arial, sans-serif';
        ctx.fillText('PRACTICAL AFRICAN SCENARIO', 112, boxY + 38);

        ctx.fillStyle = 'rgba(220, 232, 255, 0.9)';
        ctx.font = '400 22px Poppins, Arial, sans-serif';
        const exLines = wrapCanvasText(ctx, term.african_example, W - 224).slice(0, 3);
        let exY = boxY + 76;
        for (const l of exLines) {
          ctx.fillText(l, 112, exY);
          exY += 32;
        }
      }

      // Bottom Footer Strip with Referral Link + Real Scannable QR Code
      const footY = 790;
      drawRoundedRect(ctx, 84, footY, W - 168, 200, 20);
      ctx.fillStyle = 'rgba(20, 40, 255, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(91, 140, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 24px Poppins, Arial, sans-serif';
      ctx.fillText(
        studentName ? `Shared by ${studentName} · Learn & Earn +1 XP` : 'Learn Web3 Daily · Earn Verified XP on Sofe Node',
        116,
        footY + 54
      );

      ctx.fillStyle = '#FF8A00';
      ctx.font = '700 22px monospace';
      ctx.fillText(
        referralCode ? `Referral Code: ${referralCode}` : 'node.sofegroup.com/glossary',
        116,
        footY + 98
      );

      ctx.fillStyle = 'rgba(200, 215, 240, 0.8)';
      ctx.font = '500 18px Poppins, Arial, sans-serif';
      ctx.fillText('Scan QR to learn today’s Web3 word & join Sofe Node Academy:', 116, footY + 136);
      ctx.fillStyle = '#6B8CFF';
      ctx.font = '600 17px monospace';
      ctx.fillText(shareUrl.replace(/^https?:\/\//i, '').slice(0, 56), 116, footY + 168);

      // Draw Real QR Code on bottom right inside white padded card
      const qrBoxX = W - 266;
      const qrBoxY = footY + 22;
      const qrBoxSize = 156;
      drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 12);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      try {
        const qr = qrcode(0, 'M');
        qr.addData(shareUrl);
        qr.make();
        const modCount = qr.getModuleCount();
        const pad = 12;
        const cell = (qrBoxSize - pad * 2) / modCount;
        ctx.fillStyle = '#04080F';
        for (let r = 0; r < modCount; r++) {
          for (let c = 0; c < modCount; c++) {
            if (qr.isDark(r, c)) {
              ctx.fillRect(qrBoxX + pad + c * cell, qrBoxY + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
            }
          }
        }
      } catch (_) {}

      setRendered(true);
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => drawCard(img);
    img.onerror = () => drawCard(null);
    img.src = '/images/Nodes/SofeLogoHome.png';

    return () => { cancelled = true; };
  }, [term, referralCode, studentName, shareUrl]);

  const getCaption = () => {
    const label = term?.word ? `Web3 Word of the Day: ${term.word}` : 'Web3 Word of the Day';
    return `${label} — ${term?.short_definition || ''}\n\nRead the full breakdown on Sofe Node & earn verified XP: ${shareUrl} #SofeNode #Web3Africa`;
  };

  const downloadCardPng = (quiet = false) => {
    if (!canvasRef.current) return false;
    try {
      const a = document.createElement('a');
      a.download = `SofeNode_Word_${(term?.slug || 'today').replace(/[^a-z0-9-]/gi, '_')}.png`;
      a.href = canvasRef.current.toDataURL('image/png');
      a.click();
      if (!quiet) setShareMsg('Branded Word of the Day PNG downloaded!');
      return true;
    } catch (_) {
      return false;
    }
  };

  const handleDownload = () => {
    downloadCardPng(false);
  };

  const handleSocialShare = async (platform) => {
    const caption = getCaption();
    if (platform === 'native' && typeof navigator !== 'undefined' && navigator.share && canvasRef.current) {
      try {
        const blob = await new Promise((res) => canvasRef.current.toBlob(res, 'image/png'));
        if (blob) {
          const file = new File([blob], `SofeNode_${term?.slug || 'word'}.png`, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ title: `${term?.word || 'Word of the Day'} | Sofe Node`, text: caption, url: shareUrl, files: [file] });
            setShareMsg('Shared Word Card image, text & referral link!');
            return;
          }
        }
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }

    try { await navigator?.clipboard?.writeText(caption); } catch (_) {}

    if (platform === 'x') {
      downloadCardPng(true);
      const xBody = `${term?.word ? `Web3 Word of the Day: ${term.word}` : 'Web3 Word of the Day'} — ${String(term?.short_definition || '').slice(0, 125)}\n\n#SofeNode #Web3Africa`;
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(xBody)}&url=${encodeURIComponent(shareUrl)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('Downloaded branded PNG & copied caption + referral link — attach the image in X!');
    } else if (platform === 'linkedin') {
      downloadCardPng(true);
      window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('Downloaded branded PNG & copied text + referral link — attach the image in LinkedIn!');
    } else if (platform === 'whatsapp') {
      downloadCardPng(true);
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(caption)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('Downloaded branded PNG & opened WhatsApp with text + referral link!');
    } else if (platform === 'facebook') {
      downloadCardPng(true);
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(caption)}`, '_blank', 'noopener,noreferrer');
      setShareMsg('Downloaded branded PNG & opened Facebook with text + referral link!');
    } else {
      try { await navigator?.clipboard?.writeText(shareUrl); } catch (_) {}
      setShareMsg(`Referral link copied: ${shareUrl}`);
    }
  };

  if (!term) return null;

  return (
    <div
      style={{
        marginTop: '1.15rem',
        padding: '1rem',
        borderRadius: 12,
        background: 'var(--deep)',
        border: '1px solid var(--border)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <div>
          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--orange)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
            Branded Social Card + QR &amp; Referral Link
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
            {referralCode ? `Includes your referral code (${referralCode}) & QR scan link.` : 'Sign in to embed your personal referral code & QR onto the image.'}
          </div>
        </div>
        <button type="button" onClick={handleDownload} disabled={!rendered} className="btn-primary" style={{ fontSize: '0.76rem', padding: '0.45rem 0.9rem' }}>
          <i className="fa-solid fa-download" aria-hidden="true" /> Download Branded Card
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', alignItems: 'center' }}>
        <canvas
          ref={canvasRef}
          width={1080}
          height={1080}
          aria-label={`Branded Sofe Node Word of the Day image for ${term.word}`}
          style={{
            width: '100%',
            maxWidth: 300,
            aspectRatio: '1 / 1',
            borderRadius: 12,
            border: '1px solid rgba(255,138,0,0.35)',
            display: 'block',
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ fontSize: '0.76rem', color: 'var(--muted)', wordBreak: 'break-all', background: 'var(--panel)', padding: '0.55rem 0.75rem', borderRadius: 8, border: '1px solid var(--border)' }}>
            <strong style={{ color: 'var(--white)' }}>Your Share Link:</strong> {shareUrl}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            <button type="button" onClick={() => handleSocialShare('native')} className="btn-primary" style={{ fontSize: '0.75rem', padding: '0.45rem 0.85rem' }}>
              <i className="fa-solid fa-share-nodes" aria-hidden="true" /> One-Tap Share
            </button>
            <button type="button" onClick={() => handleSocialShare('x')} className="btn-outline" style={{ fontSize: '0.74rem', padding: '0.45rem 0.8rem' }}>
              <i className="fa-brands fa-x-twitter" aria-hidden="true" /> X
            </button>
            <button type="button" onClick={() => handleSocialShare('linkedin')} className="btn-outline" style={{ fontSize: '0.74rem', padding: '0.45rem 0.8rem' }}>
              <i className="fa-brands fa-linkedin" aria-hidden="true" /> LinkedIn
            </button>
            <button type="button" onClick={() => handleSocialShare('whatsapp')} className="btn-outline" style={{ fontSize: '0.74rem', padding: '0.45rem 0.8rem' }}>
              <i className="fa-brands fa-whatsapp" aria-hidden="true" /> WhatsApp
            </button>
            <button type="button" onClick={() => handleSocialShare('facebook')} className="btn-outline" style={{ fontSize: '0.74rem', padding: '0.45rem 0.8rem' }}>
              <i className="fa-brands fa-facebook" aria-hidden="true" /> Facebook
            </button>
            <button type="button" onClick={() => handleSocialShare('copy')} className="btn-outline" style={{ fontSize: '0.74rem', padding: '0.45rem 0.8rem' }}>
              <i className="fa-regular fa-copy" aria-hidden="true" /> Copy Ref Link
            </button>
          </div>
          {shareMsg && (
            <div role="status" aria-live="polite" style={{ fontSize: '0.74rem', color: '#10b981', fontWeight: 600 }}>
              {shareMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
