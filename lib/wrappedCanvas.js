import qrcode from '@/lib/qrcodeGenerator';

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text || '').split(' ');
  let line = '';
  let currentY = y;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
      lineCount += 1;
      if (lineCount >= maxLines - 1) break;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
  }
}

/**
 * Renders the 2026 Sofian Wrapped shareable card onto an HTML5 Canvas.
 * Supports:
 * - format: 'story' (1080x1920 for WhatsApp Status / IG Stories)
 * - format: 'square' (1080x1080 for X / LinkedIn)
 */
export function drawWrapped2026Card(canvas, wrapped, options = {}) {
  if (!canvas || !wrapped) return;

  const {
    format = 'story',
    maskFinancials = false,
    logoImg = null,
    inviteUrl = 'https://node.sofegroup.com/challenge',
  } = options;

  const isStory = format === 'story';
  const width = 1080;
  const height = isStory ? 1920 : 1080;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = wrapped.archetype?.accent || '#FF8A00';
  const padX = 72;

  // 1. Deep Obsidian + Electric Blue Backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#04080F');
  bg.addColorStop(0.45, '#081229');
  bg.addColorStop(1, '#0C1B3D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Ambient Glow Orbs
  const orb1 = ctx.createRadialGradient(180, 220, 30, 180, 220, 560);
  orb1.addColorStop(0, 'rgba(20, 40, 255, 0.42)');
  orb1.addColorStop(1, 'rgba(20, 40, 255, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(width - 140, height - 220, 30, width - 140, height - 220, 580);
  orb2.addColorStop(0, 'rgba(255, 138, 0, 0.30)');
  orb2.addColorStop(1, 'rgba(255, 138, 0, 0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  // 3. Subtle Tech Grid
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let gx = 60; gx < width; gx += 60) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 60; gy < height; gy += 60) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }
  ctx.restore();

  // 4. Frame Border & Corner Brackets
  ctx.save();
  ctx.strokeStyle = 'rgba(91, 140, 255, 0.35)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 28);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(36, 92); ctx.lineTo(36, 36); ctx.lineTo(92, 36); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(width - 92, 36); ctx.lineTo(width - 36, 36); ctx.lineTo(width - 36, 92); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(36, height - 92); ctx.lineTo(36, height - 36); ctx.lineTo(92, height - 36); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(width - 92, height - 36); ctx.lineTo(width - 36, height - 36); ctx.lineTo(width - 36, height - 92); ctx.stroke();
  ctx.restore();

  // 5. Header Row: Brand + 2026 WRAPPED Pill
  ctx.save();
  const topY = isStory ? 84 : 68;
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const logoH = 42;
    const logoW = Math.round(logoH * (logoImg.naturalWidth / logoImg.naturalHeight));
    ctx.drawImage(logoImg, padX, topY, logoW, logoH);
    ctx.fillStyle = '#FF8A00';
    ctx.font = '700 20px Poppins, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('• SOFE NODE', padX + logoW + 14, topY + logoH / 2);
  } else {
    ctx.fillStyle = '#FF8A00';
    ctx.font = '800 28px Poppins, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('SOFE', padX, topY + 21);
    ctx.fillStyle = '#5B8CFF';
    ctx.fillText('NODE', padX + 86, topY + 21);
  }

  // Pill top-right
  const pillW = 248;
  const pillX = width - padX - pillW;
  ctx.fillStyle = 'rgba(255, 138, 0, 0.16)';
  drawRoundedRect(ctx, pillX, topY, pillW, 44, 22);
  ctx.fill();
  ctx.strokeStyle = '#FF8A00';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, pillX, topY, pillW, 44, 22);
  ctx.stroke();

  ctx.fillStyle = '#FFB84D';
  ctx.font = '800 16px Poppins, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('2026 SOFIAN WRAPPED', pillX + pillW / 2, topY + 23);
  ctx.restore();

  // 6. Identity & Archetype Hero Section
  const heroY = isStory ? 190 : 148;
  ctx.save();
  ctx.fillStyle = 'rgba(200, 215, 240, 0.72)';
  ctx.font = '600 18px Poppins, sans-serif';
  ctx.fillText(
    `${wrapped.identity?.sofianId || 'SN-000001'}  •  PIONEER #${wrapped.identity?.joinRank || 1} OF ${wrapped.identity?.totalSofians || 123}`,
    padX,
    heroY
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = isStory ? '800 54px Poppins, sans-serif' : '800 44px Poppins, sans-serif';
  ctx.fillText(wrapped.identity?.name || 'Sofian Builder', padX, heroY + (isStory ? 66 : 54));

  // Archetype Banner Card
  const archY = heroY + (isStory ? 104 : 84);
  const archH = isStory ? 230 : 172;
  const archW = width - padX * 2;

  const archGrad = ctx.createLinearGradient(padX, archY, padX + archW, archY + archH);
  archGrad.addColorStop(0, 'rgba(20, 40, 255, 0.30)');
  archGrad.addColorStop(1, 'rgba(255, 138, 0, 0.22)');
  ctx.fillStyle = archGrad;
  drawRoundedRect(ctx, padX, archY, archW, archH, 24);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, padX, archY, archW, archH, 24);
  ctx.stroke();

  ctx.fillStyle = '#FF8A00';
  ctx.font = '700 16px Poppins, sans-serif';
  ctx.fillText('MY 2026 SOFIAN ARCHETYPE', padX + 32, archY + (isStory ? 44 : 36));

  ctx.fillStyle = '#FFFFFF';
  ctx.font = isStory ? '800 46px Poppins, sans-serif' : '800 36px Poppins, sans-serif';
  ctx.fillText(
    `${wrapped.archetype?.emoji || '⚡'} ${wrapped.archetype?.title || 'Sofian Builder'}`,
    padX + 32,
    archY + (isStory ? 104 : 84)
  );

  ctx.fillStyle = 'rgba(238, 244, 255, 0.86)';
  ctx.font = isStory ? '500 21px Poppins, sans-serif' : '500 17px Poppins, sans-serif';
  wrapText(
    ctx,
    wrapped.archetype?.tagline || '',
    padX + 32,
    archY + (isStory ? 148 : 118),
    archW - 64,
    isStory ? 30 : 24,
    2
  );
  ctx.restore();

  // 7. Key 2026 Metrics Grid (2x2 or 4 cards)
  const gridY = archY + archH + (isStory ? 42 : 28);
  const gap = 24;
  const colW = (width - padX * 2 - gap) / 2;
  const rowH = isStory ? 196 : 138;

  const earnedDisplay =
    maskFinancials || wrapped.podium?.earnedNgn === null
      ? wrapped.podium?.hasFinancials
        ? '₦ ••••••'
        : wrapped.podium?.multiplierLabel || 'Active'
      : `₦${Number(wrapped.podium?.earnedNgn || 0).toLocaleString('en-NG')}`;

  const statsTiles = [
    {
      label: '2026 LIFETIME XP',
      value: `${Number(wrapped.habits?.xpTotal || 0).toLocaleString()} XP`,
      sub: `Top ${wrapped.habits?.topPercentile || 50}% of Sofians • ${wrapped.identity?.xpTier || 'Genesis Scout'}`,
      color: '#5B8CFF',
    },
    {
      label: 'LONGEST STREAK',
      value: `${wrapped.habits?.longestStreak || 0} Days`,
      sub: `${wrapped.habits?.timePersona?.badge || '⚡ Builder'} • Peak ${wrapped.habits?.bestMonthLabel || '2026'}`,
      color: '#FF8A00',
    },
    {
      label: 'ACADEMY & QUIZ SNIPER',
      value: wrapped.learning?.quizzesCount > 0 ? `${wrapped.learning.avgQuizScore}% Avg` : `${wrapped.learning?.lessonsCompletedCount || 0} Lessons`,
      sub: wrapped.learning?.foundationCompleted ? '✅ Foundational Course Complete' : `${wrapped.learning?.modulesCompletedCount || 0} Modules Completed`,
      color: '#00E5FF',
    },
    {
      label: wrapped.podium?.earnedNgn !== null && !maskFinancials ? '2026 VERIFIED EARNINGS' : 'ECOSYSTEM IMPACT',
      value: earnedDisplay,
      sub: `${wrapped.podium?.referralCount || 0} Peers Referred • ${wrapped.chapter?.nodeName || 'Global Node'}`,
      color: '#00C864',
    },
  ];

  statsTiles.forEach((tile, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = padX + col * (colW + gap);
    const ty = gridY + row * (rowH + gap);

    ctx.save();
    ctx.fillStyle = 'rgba(13, 21, 38, 0.85)';
    drawRoundedRect(ctx, tx, ty, colW, rowH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, tx, ty, colW, rowH, 20);
    ctx.stroke();

    ctx.fillStyle = 'rgba(200, 215, 240, 0.65)';
    ctx.font = '700 15px Poppins, sans-serif';
    ctx.fillText(tile.label, tx + 26, ty + (isStory ? 44 : 34));

    ctx.fillStyle = tile.color;
    ctx.font = isStory ? '800 44px Poppins, sans-serif' : '800 34px Poppins, sans-serif';
    ctx.fillText(tile.value, tx + 26, ty + (isStory ? 108 : 82));

    ctx.fillStyle = 'rgba(238, 244, 255, 0.82)';
    ctx.font = isStory ? '500 17px Poppins, sans-serif' : '500 14px Poppins, sans-serif';
    wrapText(ctx, tile.sub, tx + 26, ty + (isStory ? 148 : 112), colW - 52, 22, 2);
    ctx.restore();
  });

  // 8. Monthly XP Mini Spark-Bars (Story format extra visual!)
  const afterGridY = gridY + rowH * 2 + gap;
  if (isStory && Array.isArray(wrapped.habits?.monthlySeries)) {
    const chartY = afterGridY + 34;
    const chartH = 260;
    const chartW = width - padX * 2;

    ctx.save();
    ctx.fillStyle = 'rgba(20, 40, 255, 0.10)';
    drawRoundedRect(ctx, padX, chartY, chartW, chartH, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(91, 140, 255, 0.25)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, padX, chartY, chartW, chartH, 22);
    ctx.stroke();

    ctx.fillStyle = '#EEF4FF';
    ctx.font = '700 18px Poppins, sans-serif';
    ctx.fillText('2026 MONTHLY XP MOMENTUM', padX + 28, chartY + 42);

    ctx.fillStyle = '#FF8A00';
    ctx.font = '700 17px Poppins, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      `Peak: ${wrapped.habits?.bestMonthLabel} (+${wrapped.habits?.bestMonthXp || 0} XP)`,
      padX + chartW - 28,
      chartY + 42
    );
    ctx.textAlign = 'left';

    const series = wrapped.habits.monthlySeries;
    const maxVal = Math.max(10, ...series.map((s) => s.xp || 0));
    const barAreaW = chartW - 64;
    const step = barAreaW / series.length;
    const barW = Math.min(36, step - 14);
    const barBottom = chartY + chartH - 52;
    const maxBarH = 128;

    series.forEach((m, i) => {
      const bx = padX + 32 + i * step + (step - barW) / 2;
      const ratio = (m.xp || 0) / maxVal;
      const bh = Math.max(8, Math.round(ratio * maxBarH));
      const isPeak = m.xp === wrapped.habits?.bestMonthXp && m.xp > 0;

      ctx.fillStyle = isPeak ? '#FF8A00' : m.xp > 0 ? '#5B8CFF' : 'rgba(255,255,255,0.12)';
      drawRoundedRect(ctx, bx, barBottom - bh, barW, bh, 8);
      ctx.fill();

      ctx.fillStyle = 'rgba(200, 215, 240, 0.72)';
      ctx.font = '600 14px Poppins, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m.label, bx + barW / 2, barBottom + 24);
    });
    ctx.restore();
  }

  // 9. Footer QR Code & Referral Challenge CTA
  const footerY = isStory ? height - 335 : height - 246;
  const qrSize = isStory ? 210 : 156;

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, padX, footerY, qrSize, qrSize, 18);
  ctx.fill();

  try {
    const qr = qrcode(0, 'M');
    qr.addData(inviteUrl);
    qr.make();
    const count = qr.getModuleCount();
    const inner = qrSize - 26;
    const cell = inner / count;
    const sx = padX + 13;
    const sy = footerY + 13;
    ctx.fillStyle = '#04080F';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(sx + c * cell, sy + r * cell, cell + 0.5, cell + 0.5);
        }
      }
    }
  } catch (e) {
    console.warn('Wrapped QR draw warning:', e);
  }

  const ctaX = padX + qrSize + 36;
  ctx.fillStyle = '#FF8A00';
  ctx.font = '700 16px Poppins, sans-serif';
  ctx.fillText('JOIN AFRICA’S WEB3 NODE IN 2027', ctaX, footerY + (isStory ? 34 : 26));

  ctx.fillStyle = '#FFFFFF';
  ctx.font = isStory ? '800 32px Poppins, sans-serif' : '800 26px Poppins, sans-serif';
  ctx.fillText('Scan to beat my 2026 score', ctaX, footerY + (isStory ? 82 : 66));

  ctx.fillStyle = '#00E5FF';
  ctx.font = isStory ? '800 26px Poppins, sans-serif' : '800 22px Poppins, sans-serif';
  ctx.fillText(
    `Invite Code: ${wrapped.identity?.referralCode || wrapped.identity?.username || 'SOFE'}`,
    ctaX,
    footerY + (isStory ? 128 : 104)
  );

  ctx.fillStyle = 'rgba(200, 215, 240, 0.72)';
  ctx.font = isStory ? '500 18px Poppins, sans-serif' : '500 15px Poppins, sans-serif';
  ctx.fillText('node.sofegroup.com • Verified Proof of Work & Earnings', ctaX, footerY + (isStory ? 172 : 140));
  ctx.restore();
}
