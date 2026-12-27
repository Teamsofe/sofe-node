import { getWinnerMultiplierTier } from './affiliateTiers.js';

export const WRAPPED_YEAR = 2026;
export const WRAPPED_UNBOX_XP = 20;

export const MONTHS_2026 = [
  { key: '2026-01', label: 'Jan', full: 'January' },
  { key: '2026-02', label: 'Feb', full: 'February' },
  { key: '2026-03', label: 'Mar', full: 'March' },
  { key: '2026-04', label: 'Apr', full: 'April' },
  { key: '2026-05', label: 'May', full: 'May' },
  { key: '2026-06', label: 'Jun', full: 'June' },
  { key: '2026-07', label: 'Jul', full: 'July' },
  { key: '2026-08', label: 'Aug', full: 'August' },
  { key: '2026-09', label: 'Sep', full: 'September' },
  { key: '2026-10', label: 'Oct', full: 'October' },
  { key: '2026-11', label: 'Nov', full: 'November' },
  { key: '2026-12', label: 'Dec', full: 'December' },
];

export const XP_TIERS = [
  { name: 'Genesis Scout', min: 0, icon: '🌱' },
  { name: 'Validator', min: 500, icon: '⚡' },
  { name: 'Crypto Knight', min: 1500, icon: '🛡️' },
  { name: 'Chain Architect', min: 4000, icon: '⛓️' },
  { name: 'Node Operator', min: 8000, icon: '🛰️' },
  { name: 'Node Sovereign', min: 15000, icon: '👑' },
];

export function deriveXpTier(xpTotal = 0) {
  const num = Math.max(0, Number(xpTotal) || 0);
  return [...XP_TIERS].reverse().find((t) => num >= t.min) || XP_TIERS[0];
}

export function toDateSafe(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val.toDate === 'function') {
    const d = val.toDate();
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val._seconds === 'number') {
    const d = new Date(val._seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val.seconds === 'number') {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

export function toIsoSafe(val) {
  const d = toDateSafe(val);
  return d ? d.toISOString() : null;
}

/**
 * Normalizes noisy university/chapter fields into clean Sofe Node chapters.
 */
export function normalizeNodeName(rawNode, chapterId) {
  const raw = `${rawNode || ''} ${chapterId || ''}`.trim().toLowerCase();
  if (!raw || raw.includes('select your university') || raw === 'unknown' || raw === 'graduate' || raw.includes('not currently a student')) {
    return 'Global Sofian Network';
  }
  if (raw.includes('unn') || raw.includes('nsukka')) return 'Sofe Node UNN';
  if (raw.includes('dspg') || raw.includes('ogwashi')) return 'Sofe Node DSPG';
  if (raw.includes('unijos') || raw.includes('jos')) return 'Sofe Node UNIJOS';
  if (raw.includes('nekede')) return 'Sofe Node NEKEDE';
  if (raw.includes('uniben') || raw.includes('benin')) return 'Sofe Node UNIBEN';
  if (raw.includes('online') || raw.includes('virtual') || raw.includes('global')) return 'Online / Global Node';

  const clean = String(rawNode || '').trim();
  if (!clean) return 'Global Sofian Network';
  return clean.length > 36 ? `${clean.slice(0, 34)}...` : clean;
}

/**
 * Classifies peak active hour in WAT (UTC+1) into an engaging habit persona.
 */
export function getTimeOfDayPersona(hoursList = []) {
  if (!hoursList || hoursList.length === 0) {
    return {
      key: 'ready',
      label: 'Fresh Node Ready',
      badge: '🌱 Early Spark',
      peakHourLabel: 'Ready for 2027',
      description: 'Your node is synced and primed to rack up daily streaks across West Africa Time.',
    };
  }

  const counts = new Array(24).fill(0);
  hoursList.forEach((h) => {
    const idx = ((Number(h) % 24) + 24) % 24;
    counts[idx] += 1;
  });

  let peakHour = 0;
  let maxCount = -1;
  counts.forEach((c, idx) => {
    if (c > maxCount) {
      maxCount = c;
      peakHour = idx;
    }
  });

  const formattedHour = peakHour === 0 ? '12 AM WAT' : peakHour < 12 ? `${peakHour} AM WAT` : peakHour === 12 ? '12 PM WAT' : `${peakHour - 12} PM WAT`;

  if (peakHour >= 5 && peakHour < 10) {
    return {
      key: 'dawn',
      label: 'Dawn Validator',
      badge: '🌅 Dawn Validator',
      peakHourLabel: formattedHour,
      description: `Most of your XP claims landed around ${formattedHour} — before the rest of the timeline even woke up.`,
    };
  }
  if (peakHour >= 10 && peakHour < 17) {
    return {
      key: 'daylight',
      label: 'Daylight Builder',
      badge: '⚡ Daylight Builder',
      peakHourLabel: formattedHour,
      description: `Peak focus hit around ${formattedHour} — stacking XP and shipping Web3 modules mid-day.`,
    };
  }
  if (peakHour >= 17 && peakHour < 22) {
    return {
      key: 'evening',
      label: 'Golden Hour Strategist',
      badge: '🌇 Evening Strategist',
      peakHourLabel: formattedHour,
      description: `Your signature check-in hour was ${formattedHour} — locking streaks consistently every evening.`,
    };
  }
  return {
    key: 'owl',
    label: 'Midnight DeFi Owl',
    badge: '🦉 Midnight Owl',
    peakHourLabel: formattedHour,
    description: `Peak activity fired at ${formattedHour} — quietly compounding XP while blocks confirmed overnight.`,
  };
}

/**
 * Classifies a Sofian into one signature 2026 Wrapped Archetype based on real metrics.
 */
export function classifySofianArchetype({
  xpTotal,
  dailyStreak,
  longestStreak,
  leaderboardWinsCount,
  bountyWinsCount,
  bestArchiveRank,
  referralCount,
  avgQuizScore,
  firstTryPasses,
  quizzesCount,
  foundationCompleted,
  lessonsCompletedCount,
  earnedNgn,
}) {
  const bestStreak = Math.max(Number(dailyStreak) || 0, Number(longestStreak) || 0);

  if ((leaderboardWinsCount || 0) >= 1 || (bountyWinsCount || 0) >= 1 || (bestArchiveRank && bestArchiveRank <= 3)) {
    return {
      id: 'podium_gladiator',
      title: 'Podium Gladiator',
      emoji: '🏆',
      rarity: 'Top Podium Tier',
      tagline: 'You stepped onto the Sofe Node arena and walked away with verified podium honours.',
      accent: '#FF8A00',
      gradient: 'linear-gradient(135deg, #FF8A00 0%, #F59E0B 50%, #1428FF 100%)',
    };
  }

  if (bestStreak >= 14) {
    return {
      id: 'streak_sovereign',
      title: 'Streak Sovereign',
      emoji: '🔥',
      rarity: bestStreak >= 30 ? 'Elite 30+ Day Club' : 'High Consistency Club',
      tagline: `${bestStreak} consecutive days of showing up — relentless daily compounding beats sporadic hype.`,
      accent: '#FF6B00',
      gradient: 'linear-gradient(135deg, #FF4D00 0%, #FF8A00 55%, #FFB800 100%)',
    };
  }

  if ((referralCount || 0) >= 3 || (earnedNgn || 0) >= 2500) {
    return {
      id: 'ecosystem_rainmaker',
      title: 'Ecosystem Rainmaker',
      emoji: '🌊',
      rarity: 'Network Catalyst',
      tagline: 'You expanded Africa’s Web3 node by onboarding peers and turning referrals into real distribution.',
      accent: '#00C864',
      gradient: 'linear-gradient(135deg, #00C864 0%, #0EA5E9 60%, #1428FF 100%)',
    };
  }

  if ((quizzesCount || 0) >= 2 && ((avgQuizScore || 0) >= 85 || (firstTryPasses || 0) >= 2)) {
    return {
      id: 'quiz_sniper',
      title: 'Quiz Sniper',
      emoji: '🎯',
      rarity: 'Sharp Proof of Knowledge',
      tagline: `${avgQuizScore}% average assessment accuracy — precision execution on every module quiz.`,
      accent: '#00E5FF',
      gradient: 'linear-gradient(135deg, #00E5FF 0%, #1428FF 70%, #6366F1 100%)',
    };
  }

  if (foundationCompleted || (lessonsCompletedCount || 0) >= 4) {
    return {
      id: 'chain_architect',
      title: 'Chain Architect',
      emoji: '⛓️',
      rarity: 'Verified Builder Track',
      tagline: 'You laid real technical blocks in the Academy — verified lessons completed and skills locked on-chain.',
      accent: '#5B8CFF',
      gradient: 'linear-gradient(135deg, #1428FF 0%, #5B8CFF 55%, #00E5FF 100%)',
    };
  }

  return {
    id: 'genesis_scout',
    title: xpTotal >= 500 ? 'Rising Validator' : 'Genesis Scout',
    emoji: '🌱',
    rarity: 'Class of 2026 Pioneer',
    tagline: 'You claimed your Sofian Identity in 2026 and planted your flag ahead of the 2027 wave.',
    accent: '#34D399',
    gradient: 'linear-gradient(135deg, #10B981 0%, #1428FF 70%, #FF8A00 100%)',
  };
}

/**
 * Computes ecosystem-wide 2026 benchmarks across all collections.
 */
export function computeEcosystemBenchmarks({
  usersDocs = [],
  xpDocs = [],
  subsDocs = [],
  enrolDocs = [],
  mpDocs = [],
  refsDocs = [],
  wtxDocs = [],
  commsDocs = [],
  bountyDocs = [],
}) {
  const userList = usersDocs.map((d) => ({ uid: d.id, ...(typeof d.data === 'function' ? d.data() : d) }));
  const totalSofians = userList.length;

  // Sort join order ascending
  const joinDates = userList
    .map((u) => ({ uid: u.uid, ms: toDateSafe(u.created_at)?.getTime() || Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.ms - b.ms);
  const joinRankByUid = {};
  joinDates.forEach((item, idx) => {
    joinRankByUid[item.uid] = idx + 1;
  });

  // XP totals & monthly ecosystem totals
  const monthlyEcosystemXp = Object.fromEntries(MONTHS_2026.map((m) => [m.key, 0]));
  let totalXpLogs2026 = 0;
  let totalDailyClaims2026 = 0;

  xpDocs.forEach((d) => {
    const data = typeof d.data === 'function' ? d.data() : d;
    const earned = Number(data.xp_earned || 0);
    const dt = toDateSafe(data.claimed_at || data.created_at);
    if (dt && dt.getUTCFullYear() === WRAPPED_YEAR) {
      totalXpLogs2026 += earned;
      const monthKey = `${WRAPPED_YEAR}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      if (monthKey in monthlyEcosystemXp) {
        monthlyEcosystemXp[monthKey] += earned;
      }
      if (earned > 0 && (data.source === 'streak_auto' || data.source === 'daily_claim' || !data.source)) {
        totalDailyClaims2026 += 1;
      }
    }
  });
  Object.keys(monthlyEcosystemXp).forEach((k) => {
    monthlyEcosystemXp[k] = Math.max(0, monthlyEcosystemXp[k]);
  });
  totalXpLogs2026 = Math.max(0, totalXpLogs2026);

  const sortedXpDescending = userList
    .map((u) => Math.max(0, Number(u.xp_total ?? u.total_xp ?? u.xp ?? 0)))
    .sort((a, b) => b - a);
  const totalUserXpSum = sortedXpDescending.reduce((a, b) => a + b, 0);

  let topMonthKey = '2026-10';
  let topMonthXp = -1;
  Object.entries(monthlyEcosystemXp).forEach(([k, v]) => {
    if (v > topMonthXp) {
      topMonthXp = v;
      topMonthKey = k;
    }
  });

  // Campus node leaderboard
  const nodeStatsMap = {};
  userList.forEach((u) => {
    const nodeName = normalizeNodeName(u.node_label || u.chapter_name || u.node, u.chapter_id);
    if (!nodeStatsMap[nodeName]) {
      nodeStatsMap[nodeName] = { name: nodeName, members: 0, totalXp: 0 };
    }
    nodeStatsMap[nodeName].members += 1;
    nodeStatsMap[nodeName].totalXp += Math.max(0, Number(u.xp_total ?? u.total_xp ?? u.xp ?? 0));
  });
  const topNodes = Object.values(nodeStatsMap).sort((a, b) => b.totalXp - a.totalXp);

  // Earnings settled across ecosystem
  let totalRewardsNgn = 0;
  wtxDocs.forEach((d) => {
    const data = typeof d.data === 'function' ? d.data() : d;
    if (data.type === 'credit') {
      totalRewardsNgn += Number(data.amount_ngn || 0);
    }
  });
  commsDocs.forEach((d) => {
    const data = typeof d.data === 'function' ? d.data() : d;
    totalRewardsNgn += Number(data.amount || data.amount_ngn || 0);
  });
  bountyDocs.forEach((d) => {
    const data = typeof d.data === 'function' ? d.data() : d;
    totalRewardsNgn += Number(data.amount_ngn || data.amount || 0);
  });

  return {
    year: WRAPPED_YEAR,
    totalSofians,
    totalEcosystemXp: Math.max(totalUserXpSum, totalXpLogs2026),
    totalDailyClaims2026,
    totalReferrals2026: refsDocs.length,
    totalEnrolments2026: enrolDocs.length,
    totalQuizzesGraded2026: subsDocs.length,
    totalModuleProgressDocs: mpDocs.length,
    totalRewardsNgn,
    topMonthKey,
    topMonthLabel: MONTHS_2026.find((m) => m.key === topMonthKey)?.full || 'October',
    topMonthXp,
    monthlyEcosystemXp,
    sortedXpDescending,
    nodeStatsMap,
    topNodeName: topNodes[0]?.name || 'Sofe Node UNN',
    topNodeXp: topNodes[0]?.totalXp || 0,
    joinRankByUid,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Builds an individual user's complete 2026 Wrapped payload.
 */
export function buildUserWrapped2026({
  uid,
  userData = {},
  userXpDocs = [],
  userSubsDocs = [],
  userEnrolDocs = [],
  userMpDocs = [],
  userRefsDocs = [],
  userWtxDocs = [],
  userCommsDocs = [],
  userBountyDocs = [],
  archiveRanks = [],
  ecosystem = {},
  includePrivateFinancials = false,
}) {
  const firstName = (userData.first_name || '').trim();
  const lastName = (userData.last_name || '').trim();
  const lastInitial = lastName ? `${lastName.charAt(0).toUpperCase()}.` : '';
  const displayName = `${firstName} ${lastName}`.trim() || userData.full_name || userData.username || 'Sofian Builder';
  const publicName = `${firstName}${lastInitial ? ` ${lastInitial}` : ''}`.trim() || userData.username || 'Sofian Builder';

  const lifetimeXp = Math.max(0, Number(userData.xp_total ?? userData.total_xp ?? userData.xp ?? 0));
  const dailyStreak = Math.max(0, Number(userData.daily_streak || 0));

  // Monthly XP breakdown in 2026 + Peak Hour (WAT = UTC+1)
  const monthlyXp = Object.fromEntries(MONTHS_2026.map((m) => [m.key, 0]));
  const watHours = [];
  let xpFromLogs2026 = 0;
  let milestoneBonusXp = 0;
  let maxStreakInLogs = dailyStreak;
  let dailyClaimCount = 0;
  let unboxed2026 = Boolean(userData.wrapped_2026_unboxed);

  userXpDocs.forEach((docItem) => {
    const data = typeof docItem.data === 'function' ? docItem.data() : docItem;
    const earned = Number(data.xp_earned || 0);
    const bonus = Math.max(0, Number(data.bonus_xp || 0));
    if (data.source === 'wrapped_2026') unboxed2026 = true;

    const dt = toDateSafe(data.claimed_at || data.created_at);
    if (!dt || dt.getUTCFullYear() === WRAPPED_YEAR) {
      xpFromLogs2026 += earned;
      if (earned > 0) milestoneBonusXp += bonus;
      if (Number(data.streak_day || 0) > maxStreakInLogs) {
        maxStreakInLogs = Number(data.streak_day);
      }
      if (earned > 0 && (data.source === 'streak_auto' || data.source === 'daily_claim' || !data.source)) {
        dailyClaimCount += 1;
      }
    }

    if (dt && dt.getUTCFullYear() === WRAPPED_YEAR) {
      const mKey = `${WRAPPED_YEAR}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      if (mKey in monthlyXp) monthlyXp[mKey] += earned;
      // WAT is UTC+1 (only count positive check-ins for peak hour)
      if (earned > 0) watHours.push((dt.getUTCHours() + 1) % 24);
    }
  });

  Object.keys(monthlyXp).forEach((k) => {
    monthlyXp[k] = Math.max(0, monthlyXp[k]);
  });
  xpFromLogs2026 = Math.max(0, xpFromLogs2026);
  const effectiveXp2026 = Math.max(xpFromLogs2026, lifetimeXp);
  const monthlySeries = MONTHS_2026.map((m) => ({
    key: m.key,
    label: m.label,
    full: m.full,
    xp: monthlyXp[m.key] || 0,
  }));

  const bestMonthObj = [...monthlySeries].sort((a, b) => b.xp - a.xp)[0] || monthlySeries[9];
  const timePersona = getTimeOfDayPersona(watHours);

  // Join rank & percentile
  const totalSofians = Math.max(1, Number(ecosystem.totalSofians || 123));
  const joinRank =
    (ecosystem.joinRankByUid && ecosystem.joinRankByUid[uid]) ||
    Number(userData.join_rank || 0) ||
    Math.min(totalSofians, Math.max(1, Math.round(totalSofians * 0.5)));

  const sortedXp = Array.isArray(ecosystem.sortedXpDescending) ? ecosystem.sortedXpDescending : [];
  let xpRank = sortedXp.findIndex((val) => val <= lifetimeXp) + 1;
  if (xpRank <= 0) xpRank = totalSofians;
  const topPercentile = Math.max(1, Math.min(99, Math.ceil((xpRank / totalSofians) * 100)));

  // Academy & Quizzes
  let lessonsCompletedCount = 0;
  let modulesCompletedCount = 0;
  userMpDocs.forEach((docItem) => {
    const data = typeof docItem.data === 'function' ? docItem.data() : docItem;
    const completedMap = data.sessions_completed || {};
    const count = Object.values(completedMap).filter(Boolean).length;
    lessonsCompletedCount += count;
    if (Number(data.progress_pct || 0) >= 100 || data.completed_at) {
      modulesCompletedCount += 1;
    }
  });

  let scoreSum = 0;
  let highestQuizScore = 0;
  let firstTryPasses = 0;
  let passedQuizzes = 0;
  userSubsDocs.forEach((docItem) => {
    const data = typeof docItem.data === 'function' ? docItem.data() : docItem;
    const s = Number(data.quiz_score ?? data.score ?? 0);
    scoreSum += s;
    if (s > highestQuizScore) highestQuizScore = s;
    if (data.passed) passedQuizzes += 1;
    if (data.passed && Number(data.attempts || 1) === 1) firstTryPasses += 1;
  });

  const quizzesCount = userSubsDocs.length;
  const avgQuizScore = quizzesCount > 0 ? Math.round(scoreSum / quizzesCount) : Number(userData.average_score || 0);
  const foundationCompleted = Boolean(userData.foundation_completed || userData.foundation_complete);

  const activeCourses = userEnrolDocs.map((docItem) => {
    const d = typeof docItem.data === 'function' ? docItem.data() : docItem;
    return {
      courseId: d.course_id || 'course',
      title: d.course_title || d.course_id || 'Web3 Course',
      status: d.status || 'active',
      progressPct: Number(d.progress_pct || 0),
    };
  });

  // Podiums, Referrals & Earnings
  const leaderboardWinsCount = Number(userData.leaderboardWinsCount ?? userData.leaderboard_wins_count ?? 0);
  const bountyWinsCount = Number(userData.bountyWinsCount ?? userData.bounty_wins_count ?? userBountyDocs.length ?? 0);
  const podiumFinishes = archiveRanks.filter((r) => r.rank && r.rank <= 3);
  const bestArchiveRank = archiveRanks.length > 0 ? Math.min(...archiveRanks.map((r) => r.rank || 999)) : null;

  let prizeNgn = 0;
  let paidNgn = Number(userData.total_paid || 0);
  userWtxDocs.forEach((docItem) => {
    const d = typeof docItem.data === 'function' ? docItem.data() : docItem;
    if (d.type === 'credit') prizeNgn += Number(d.amount_ngn || 0);
  });
  let commissionNgn = 0;
  userCommsDocs.forEach((docItem) => {
    const d = typeof docItem.data === 'function' ? docItem.data() : docItem;
    commissionNgn += Number(d.amount || d.amount_ngn || 0);
  });
  let bountyNgn = 0;
  userBountyDocs.forEach((docItem) => {
    const d = typeof docItem.data === 'function' ? docItem.data() : docItem;
    bountyNgn += Number(d.amount_ngn || d.amount || 0);
  });

  const earnedNgn = Math.max(prizeNgn + commissionNgn + bountyNgn, paidNgn + Number(userData.wallet_balance || 0));
  const referralCount = Math.max(userRefsDocs.length, Number(userData.qualified_refs_count || 0));
  const effectiveWinsCount = Math.max(leaderboardWinsCount, podiumFinishes.length);
  const multiplierTier = getWinnerMultiplierTier(effectiveWinsCount + bountyWinsCount);

  // Node & Chapter impact
  const nodeName = normalizeNodeName(userData.node_label || userData.chapter_name || userData.node, userData.chapter_id);
  const nodeStat = (ecosystem.nodeStatsMap && ecosystem.nodeStatsMap[nodeName]) || {
    name: nodeName,
    members: 1,
    totalXp: Math.max(lifetimeXp, 1),
  };
  const nodeTotalXp = Math.max(nodeStat.totalXp, lifetimeXp, 1);
  const nodeSharePct = Math.min(100, Math.max(1, Math.round((lifetimeXp / nodeTotalXp) * 100)));

  const tierInfo = deriveXpTier(lifetimeXp);
  const archetype = classifySofianArchetype({
    xpTotal: lifetimeXp,
    dailyStreak,
    longestStreak: maxStreakInLogs,
    leaderboardWinsCount: effectiveWinsCount,
    bountyWinsCount,
    bestArchiveRank,
    referralCount,
    avgQuizScore,
    firstTryPasses,
    quizzesCount,
    foundationCompleted,
    lessonsCompletedCount,
    earnedNgn,
  });

  const usernameSlug = (userData.username || userData.referral_code || uid).toString().trim();

  const payload = {
    year: WRAPPED_YEAR,
    identity: {
      uid: includePrivateFinancials ? uid : undefined,
      name: includePrivateFinancials ? displayName : publicName,
      firstName: firstName || 'Sofian',
      username: usernameSlug,
      sofianId: userData.sofian_id || `SN-${String(joinRank).padStart(6, '0')}`,
      referralCode: userData.referral_code || '',
      joinedAt: toIsoSafe(userData.created_at),
      joinRank,
      totalSofians,
      isPremium: Boolean(userData.is_premium || userData.account_type === 'premium'),
      xpTier: tierInfo.name,
      xpTierIcon: tierInfo.icon,
    },
    habits: {
      xpTotal: lifetimeXp,
      xp2026: effectiveXp2026,
      xpRank,
      topPercentile,
      dailyStreak,
      longestStreak: maxStreakInLogs,
      dailyClaimCount,
      milestoneBonusXp,
      bestMonthLabel: bestMonthObj.xp > 0 ? bestMonthObj.full : 'December',
      bestMonthXp: bestMonthObj.xp,
      monthlySeries,
      timePersona,
    },
    learning: {
      foundationCompleted,
      coursesCount: activeCourses.length,
      activeCourses: activeCourses.slice(0, 4),
      modulesCompletedCount,
      lessonsCompletedCount,
      quizzesCount,
      passedQuizzes,
      firstTryPasses,
      avgQuizScore,
      highestQuizScore,
    },
    podium: {
      leaderboardWinsCount: effectiveWinsCount,
      bountyWinsCount,
      referralCount,
      archiveMonthsParticipated: archiveRanks.length,
      bestArchiveRank,
      archiveRanks: archiveRanks.slice(0, 6),
      multiplierLabel: multiplierTier?.levelLabel || 'Rising Victor',
      multiplierIcon: multiplierTier?.icon || '⚡',
      hasFinancials: earnedNgn > 0,
      // Only send exact NGN amounts when authenticated as owner/admin; otherwise expose tier only
      earnedNgn: includePrivateFinancials ? earnedNgn : null,
      walletSpentNgn: includePrivateFinancials ? Number(userData.total_wallet_spent || 0) : null,
    },
    chapter: {
      nodeName: nodeStat.name || nodeName,
      nodeMembers: nodeStat.members || 1,
      nodeTotalXp: nodeStat.totalXp || lifetimeXp,
      nodeSharePct,
      ecosystemTotalXp: ecosystem.totalEcosystemXp || lifetimeXp,
      ecosystemDailyClaims: ecosystem.totalDailyClaims2026 || 0,
      ecosystemReferrals: ecosystem.totalReferrals2026 || 0,
      ecosystemTopNode: ecosystem.topNodeName || 'Sofe Node UNN',
    },
    archetype,
    unbox: {
      unboxed: unboxed2026,
      bonusXp: WRAPPED_UNBOX_XP,
    },
  };

  return payload;
}
