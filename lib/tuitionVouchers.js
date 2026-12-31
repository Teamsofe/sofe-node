export const VOUCHER_DISCOUNT_PERCENT = 10;
export const VOUCHER_EXPIRY_DAYS = 7;

export function toMillisSafe(val) {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return isNaN(val.getTime()) ? 0 : val.getTime();
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (typeof val._seconds === 'number') return val._seconds * 1000;
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  const ms = new Date(val).getTime();
  return isNaN(ms) ? 0 : ms;
}

export function resolveCourseDurationDays(course = {}, courseId = '') {
  if (Number(course?.duration_days) > 0) {
    return Math.round(Number(course.duration_days));
  }
  if (Number(course?.duration_weeks) > 0) {
    return Math.round(Number(course.duration_weeks) * 7);
  }
  const cid = String(courseId || course?.id || '').toLowerCase();
  if (cid === 'foundation' || course?.tier === 'foundation') return 28; // 4 weeks
  if (cid === 'cbie') return 56; // 8 weeks
  return 84; // 12 weeks default for career tracks
}

export function formatDurationLabel(durationDays = 28) {
  const days = Math.max(1, Math.round(Number(durationDays) || 28));
  if (days % 7 === 0) {
    const weeks = days / 7;
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
  }
  return `${days} days`;
}

export function formatCountdown(ms) {
  const diff = Number(ms) || 0;
  if (diff <= 0) return 'Expired';
  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days >= 1) return `${days}d ${hours}h left`;
  if (hours >= 1) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function getEnrolmentDeadlineInfo(enrolment = {}, course = {}, nowMs = Date.now()) {
  const cid = enrolment?.course_id || course?.id || '';
  const durationDays =
    Number(enrolment?.duration_days) > 0
      ? Number(enrolment.duration_days)
      : resolveCourseDurationDays(course, cid);

  const startMs = toMillisSafe(enrolment?.activated_at || enrolment?.enrolled_at || enrolment?.created_at);
  const deadlineMs = enrolment?.on_time_deadline_at
    ? toMillisSafe(enrolment.on_time_deadline_at)
    : startMs > 0
      ? startMs + durationDays * 86400000
      : 0;

  const isCompleted = Boolean(enrolment?.completed_at || enrolment?.status === 'completed');
  const completedMs = toMillisSafe(enrolment?.completed_at);
  const remainingMs = deadlineMs > 0 ? Math.max(0, deadlineMs - nowMs) : 0;

  let completedOnTime = false;
  if (enrolment?.on_time_completed === true) {
    completedOnTime = true;
  } else if (enrolment?.on_time_completed === false) {
    completedOnTime = false;
  } else if (isCompleted && completedMs > 0 && deadlineMs > 0) {
    completedOnTime = completedMs <= deadlineMs;
  }

  return {
    durationDays,
    durationLabel: formatDurationLabel(durationDays),
    startMs,
    deadlineMs,
    remainingMs,
    countdownText: deadlineMs > 0 ? formatCountdown(remainingMs) : '',
    isCompleted,
    completedOnTime,
    isWindowOpen: !isCompleted && deadlineMs > 0 && remainingMs > 0,
    isWindowMissed: !isCompleted && deadlineMs > 0 && remainingMs <= 0,
  };
}

export function getVoucherStatusInfo(voucher = {}, nowMs = Date.now()) {
  const expiresMs = toMillisSafe(voucher?.expires_at);
  const status = String(voucher?.status || 'active').toLowerCase();
  const isUsed = status === 'used';
  const isExpired = !isUsed && (status === 'expired' || (expiresMs > 0 && expiresMs <= nowMs));
  const isActive = status === 'active' && expiresMs > nowMs;
  const remainingMs = expiresMs > 0 ? Math.max(0, expiresMs - nowMs) : 0;

  return {
    expiresMs,
    isUsed,
    isExpired,
    isActive,
    remainingMs,
    countdownText: isUsed ? 'Redeemed' : isExpired ? 'Expired' : formatCountdown(remainingMs),
  };
}

export function getVoucherDiscountMeta(voucher = {}) {
  const dtype = String(voucher?.discount_type || 'percentage').toLowerCase();
  if (dtype === 'fixed' && Number(voucher?.discount_amount_ngn) > 0) {
    const amt = Math.round(Number(voucher.discount_amount_ngn));
    return {
      type: 'fixed',
      value: amt,
      label: `₦${amt.toLocaleString('en-NG')} OFF`,
      shortLabel: `₦${amt.toLocaleString('en-NG')}`,
    };
  }
  const pct = Math.max(1, Math.min(100, Number(voucher?.discount_percent) || VOUCHER_DISCOUNT_PERCENT));
  return {
    type: 'percentage',
    value: pct,
    label: `${pct}% OFF`,
    shortLabel: `${pct}%`,
  };
}

export function computeVoucherDiscount(voucher = {}, originalPriceNgn = 0) {
  const price = Math.max(0, Number(originalPriceNgn) || 0);
  const meta = getVoucherDiscountMeta(voucher);
  const amount =
    meta.type === 'fixed'
      ? Math.min(meta.value, price)
      : Math.round((price * meta.value) / 100);
  return { ...meta, amount };
}

export function isVoucherEligibleForCourse(voucher = {}, targetCourseId = '', isPremiumCheckout = false, nowMs = Date.now()) {
  if (isPremiumCheckout || !targetCourseId) return { ok: false, reason: 'Only valid for enrolling in another course.' };
  const info = getVoucherStatusInfo(voucher, nowMs);
  const meta = getVoucherDiscountMeta(voucher);
  if (info.isUsed) return { ok: false, reason: `This ${meta.shortLabel} voucher has already been redeemed.` };
  if (!info.isActive) return { ok: false, reason: `This ${meta.shortLabel} tuition voucher has expired.` };

  const srcCid = String(voucher?.source_course_id || '').trim().toLowerCase();
  const destCid = String(targetCourseId || '').trim().toLowerCase();
  if (voucher?.source_type !== 'referral_milestone' && srcCid && destCid && srcCid === destCid) {
    return { ok: false, reason: 'Tuition Vouchers apply only when enrolling in a different course.' };
  }
  if (voucher?.source_type === 'referral_milestone' && destCid === 'foundation') {
    return { ok: false, reason: 'Referral milestone tuition credits apply to Career Track courses.' };
  }
  return { ok: true, ...info, ...meta };
}
