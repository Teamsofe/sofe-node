'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import VerifiedEarningsModal from '@/components/VerifiedEarningsModal';

import {
  auth,
  db,
  onAuthStateChanged,
  signOut,
  sendEmailVerification,
  reload,
  sendPasswordResetEmail,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  setDoc,
  addDoc,
  serverTimestamp,
  collection,
  query,
  where,
  orderBy,
  limit,
  increment,
  onSnapshot,
  callFunction
} from '@/lib/firebase';
import WinnerMultiplierBadge from '@/components/WinnerMultiplierBadge';
import { getEffectiveAffiliateTier } from '@/lib/affiliateTiers';
import { STARTER_GLOSSARY, selectTodaysWord } from '@/lib/sprint2Data';
import {
  getEnrolmentDeadlineInfo,
  getVoucherStatusInfo,
  getVoucherDiscountMeta,
} from '@/lib/tuitionVouchers';

const XP_TIERS = [
  { name: 'Genesis Scout', min: 0, icon: <i className="fa-solid fa-seedling" style={{ color: '#34d399' }} aria-hidden="true" /> },
  { name: 'Validator', min: 500, icon: <i className="fa-solid fa-bolt" style={{ color: '#38bdf8' }} aria-hidden="true" /> },
  { name: 'Crypto Knight', min: 1500, icon: <i className="fa-solid fa-shield-halved" style={{ color: '#818cf8' }} aria-hidden="true" /> },
  { name: 'Chain Architect', min: 4000, icon: <i className="fa-solid fa-fire" style={{ color: '#FF8A00' }} aria-hidden="true" /> },
  { name: 'Node Operator', min: 8000, icon: <i className="fa-solid fa-trophy" style={{ color: '#fbbf24' }} aria-hidden="true" /> },
  { name: 'Node Sovereign', min: 15000, icon: <i className="fa-solid fa-crown" style={{ color: '#f59e0b' }} aria-hidden="true" /> }
];

export default function DashboardClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Loading & User State
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = searchParams?.get('tab');
    if (tabParam === 'profile') return 'profile';
    if (tabParam === 'settings') return 'settings';
    return tabParam || 'classroom';
  });
  const [settingsSubTab, setSettingsSubTab] = useState(() => {
    const tabParam = searchParams?.get('tab');
    if (tabParam === 'profile') return 'profile';
    if (tabParam === 'settings') return 'settings';
    return 'all';
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // ── Sync activeTab & subTab with URL search params ──
  useEffect(() => {
    const tabParam = searchParams?.get('tab');
    if (tabParam) {
      if (tabParam === 'profile') {
        setActiveTab('profile');
        setSettingsSubTab('profile');
        setActiveWorkspace('learner');
      } else if (tabParam === 'settings') {
        setActiveTab('settings');
        setSettingsSubTab('settings');
        setActiveWorkspace('learner');
      } else {
        setActiveTab(tabParam);
      }
    } else {
      if (activeTab === 'profile' || activeTab === 'settings') {
        setActiveTab('classroom');
      }
    }
  }, [searchParams]);

  // ── Instant in-page tab switching from global navbar ──
  useEffect(() => {
    const handleSwitchTab = (e) => {
      const target = e.detail;
      if (!target) return;
      if (target === 'profile') {
        setActiveTab('profile');
        setSettingsSubTab('profile');
        setActiveWorkspace('learner');
      } else if (target === 'settings') {
        setActiveTab('settings');
        setSettingsSubTab('settings');
        setActiveWorkspace('learner');
      } else if (target === 'classroom' || target === 'dashboard') {
        setActiveTab('classroom');
      } else {
        setActiveTab(target);
      }
    };
    window.addEventListener('sofe-switch-tab', handleSwitchTab);
    return () => window.removeEventListener('sofe-switch-tab', handleSwitchTab);
  }, []);


  // ── WORKSPACE CONTEXT SWITCHER ──
  const [activeWorkspace, setActiveWorkspace] = useState('learner');
  const loadedWorkspacesRef = React.useRef(new Set(['learner']));

  // ── PROTOCOL CONSOLE STATE ──
  const [protocolBounties, setProtocolBounties] = useState([]);
  const [protocolApplicants, setProtocolApplicants] = useState([]);
  const [protocolLoading, setProtocolLoading] = useState(false);
  const [showCreateBountyModal, setShowCreateBountyModal] = useState(false);
  const [createBountyForm, setCreateBountyForm] = useState({
    title: '',
    category: 'dev',
    reward_usd: '',
    deadline: '',
    description: '',
    requirements: ''
  });
  const [createBountySubmitting, setCreateBountySubmitting] = useState(false);

  // ── NODE COMMAND STATE ──
  const [nodeStudents, setNodeStudents] = useState([]);
  const [nodeDisbursements, setNodeDisbursements] = useState([]);
  const [nodeTreasuryBalance, setNodeTreasuryBalance] = useState(150000);
  const [nodeLoading, setNodeLoading] = useState(false);
  const [chapterLeaderboard, setChapterLeaderboard] = useState([]);
  const [regionalCountryFilter, setRegionalCountryFilter] = useState('Nigeria');
  const [claimingMilestone, setClaimingMilestone] = useState(null);
  const [milestoneFeedback, setMilestoneFeedback] = useState('');
  const [showNodeDisbModal, setShowNodeDisbModal] = useState(false);
  const [nodeDisbForm, setNodeDisbForm] = useState({
    amount: '',
    purpose: '',
    bankName: '',
    accountNumber: '',
    accountName: ''
  });
  const [nodeDisbSubmitting, setNodeDisbSubmitting] = useState(false);

  // ── PARTNER PORTAL STATE ──
  const [partnerStudents, setPartnerStudents] = useState([]);
  const [partnerLoading, setPartnerLoading] = useState(false);

  // ── TUTOR DESK STATE ──
  const [tutorSubmissions, setTutorSubmissions] = useState([]);
  const [tutorLoading, setTutorLoading] = useState(false);
  const [selectedSubForGrading, setSelectedSubForGrading] = useState(null);
  const [showGradingModal, setShowGradingModal] = useState(false);
  const [gradeScore, setGradeScore] = useState(100);
  const [gradePassed, setGradePassed] = useState(true);
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [gradingSubmitting, setGradingSubmitting] = useState(false);

  // ── TUTOR COURSE SETTINGS / AI KNOWLEDGE BASE STATE ──
  const [tutorSelectedCourse, setTutorSelectedCourse] = useState('foundation');
  const [courseKbText, setCourseKbText] = useState('');
  const [kbLoading, setKbLoading] = useState(false);
  const [kbSaving, setKbSaving] = useState(false);
  const [kbSuccessMsg, setKbSuccessMsg] = useState('');

  const loadCourseKnowledgeBase = async (cId) => {
    setKbLoading(true);
    setKbSuccessMsg('');
    try {
      const snap = await getDoc(doc(db, 'course_content', cId));
      if (snap.exists()) {
        setCourseKbText(snap.data().content || '');
      } else {
        setCourseKbText('');
      }
    } catch (err) {
      console.warn('Error reading course_content:', err);
    } finally {
      setKbLoading(false);
    }
  };

  const handleSaveCourseKnowledgeBase = async () => {
    setKbSaving(true);
    setKbSuccessMsg('');
    try {
      await setDoc(
        doc(db, 'course_content', tutorSelectedCourse),
        {
          course_id: tutorSelectedCourse,
          content: courseKbText,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );
      setKbSuccessMsg('Course AI Knowledge Base successfully updated in Firestore!');
      setTimeout(() => setKbSuccessMsg(''), 4000);
    } catch (err) {
      alert('Error saving knowledge base: ' + err.message);
    } finally {
      setKbSaving(false);
    }
  };

  // Stats & Progress
  const [enrolments, setEnrolments] = useState([]);
  const [coursesData, setCoursesData] = useState({});
  const [foundationDone, setFoundationDone] = useState(false);
  const [foundationPct, setFoundationPct] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);
  const [xpTotal, setXpTotal] = useState(0);
  const [dailyStreak, setDailyStreak] = useState(0);
  const [claimedToday, setClaimedToday] = useState(false);
  const [featuredPostSlug, setFeaturedPostSlug] = useState('why-africa-poised-to-lead-web3');
  const [todaysWord, setTodaysWord] = useState(() => selectTodaysWord(STARTER_GLOSSARY));
  const [wordClaimedToday, setWordClaimedToday] = useState(false);

  // WAT (UTC+1) Date helpers for accurate daily claim and streak tracking
  const getWatDateString = (dateInput) => {
    if (!dateInput) return null;
    const d = dateInput instanceof Date
      ? dateInput
      : (dateInput.toDate ? dateInput.toDate() : new Date(dateInput));
    if (isNaN(d.getTime())) return null;
    const watMs = d.getTime() + 60 * 60 * 1000;
    return new Date(watMs).toISOString().slice(0, 10);
  };

  const getWatYesterdayString = () => {
    const watYesterdayMs = Date.now() + 60 * 60 * 1000 - 24 * 60 * 60 * 1000;
    return new Date(watYesterdayMs).toISOString().slice(0, 10);
  };

  // Business & Referrals
  const [referrals, setReferrals] = useState([]);
  const [totalEarned, setTotalEarned] = useState(0);
  const [totalPaid, setTotalPaid] = useState(0);
  const [pendingPayoutAmt, setPendingPayoutAmt] = useState(0);
  const [unpaidCommissions, setUnpaidCommissions] = useState(0);
  const [bountyEarned, setBountyEarned] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [minWithdrawal, setMinWithdrawal] = useState(10000);
  const [payoutWindowText, setPayoutWindowText] = useState('28th–30th of every month (24–72 business hours after approval)');
  const [showFoundationGateModal, setShowFoundationGateModal] = useState(false);
  const [tuitionVouchers, setTuitionVouchers] = useState([]);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowTickMs(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  // Notifications
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);

  // Certificates
  const [certificates, setCertificates] = useState([]);
  const [selectedCertIdx, setSelectedCertIdx] = useState(0);

  // Leaderboard
  const [lbTab, setLbTab] = useState('xp');
  const [leaderboardRows, setLeaderboardRows] = useState([]);
  const [userRankInfo, setUserRankInfo] = useState(null);
  const [lbLoading, setLbLoading] = useState(false);

  // XP Transaction Log
  const [xpLogs, setXpLogs] = useState([]);
  const [xpLogsLoading, setXpLogsLoading] = useState(false);
  const [xpLogsStats, setXpLogsStats] = useState(null);

  // Premium Banner Daily Dismissal & Copy Feedback
  const [premiumBannerDismissed, setPremiumBannerDismissed] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(null);

  // Chapter & Settings
  const [chapters, setChapters] = useState([]);
  const [myChapter, setMyChapter] = useState(null);
  const [showCustomCampusInput, setShowCustomCampusInput] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    country: '',
    state: '',
    nodeLabel: '',
    bankName: '',
    accNumber: '',
    accName: '',
    xHandle: '',
    linkedinUsername: '',
    skills: ''
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState(null);

  // Password Update
  const [pwdForm, setPwdForm] = useState({ oldPwd: '', newPwd: '', repeatPwd: '' });
  const [pwdMsg, setPwdMsg] = useState(null);
  const [pwdLoading, setPwdLoading] = useState(false);

  // Payout Request Modal
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState('bank');
  const [payoutNotes, setPayoutNotes] = useState('');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutToast, setPayoutToast] = useState(null);
  const [withdrawalRequests, setWithdrawalRequests] = useState([]);

  // Verified Earnings / Proof of Work Flex Modal
  const [earningsModalOpen, setEarningsModalOpen] = useState(false);
  const [earningsModalData, setEarningsModalData] = useState(null);

  // Email verification banner state
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState(null);
  const [verifyBannerDismissed, setVerifyBannerDismissed] = useState(false);

  // VIP Admin WhatsApp link
  const VIP_ADMIN_WA = 'https://wa.me/2349034201114?text=Hello%20Admin,%20I%20have%20completed%20my%20Sofe%20Node%20Premium%20Membership%20payment%20and%20would%20like%20to%20be%20added%20to%20the%20VIP%20executive%20group.';

  // Check Daily Premium Banner Dismissal
  useEffect(() => {
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      const dismissedDate = localStorage.getItem('sofe_premium_banner_dismissed_date');
      if (dismissedDate === todayStr) {
        setPremiumBannerDismissed(true);
      }
    } catch (e) {}
  }, []);

  // Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace('/login');
        return;
      }
      setCurrentUser(user);
      await loadUserData(user);
    });

    return () => unsub();
  }, [router]);

  // Load User Data & Related Collections
  const loadUserData = async (user) => {
    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);

      if (!userSnap.exists()) {
        router.replace('/login');
        return;
      }

      const u = userSnap.data();
      setUserData(u);
      setWalletBalance(Number(u.wallet_balance) || 0);
      setXpTotal(Number(u.xp_total) || 0);

      // Auto-sync Firebase Auth emailVerified -> Firestore & award referrer +5 XP
      if (u.email_verified !== true) {
        (async () => {
          try {
            await reload(user);
            if (user.emailVerified === true) {
              const token = await user.getIdToken(true);
              const res = await fetch('/api/auth/sync-verification', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
              });
              const data = await res.json().catch(() => ({}));
              if (res.ok && data?.email_verified) {
                setUserData((prev) => (prev ? { ...prev, email_verified: true } : prev));
              }
            }
          } catch (syncErr) {
            console.warn('[sync-verification] auto-sync failed:', syncErr?.message || syncErr);
          }
        })();
      }

      // Daily streak claim check in WAT (UTC+1)
      const todayWat = getWatDateString(new Date());
      const yesterdayWat = getWatYesterdayString();
      const lastClaimWat = u.last_daily_claim ? getWatDateString(u.last_daily_claim) : null;
      const lastWordWat = u.last_word_claim ? getWatDateString(u.last_word_claim) : null;

      const isClaimedToday = lastClaimWat === todayWat;
      const isClaimedYesterday = lastClaimWat === yesterdayWat;

      setClaimedToday(isClaimedToday);
      setWordClaimedToday(lastWordWat === todayWat);

      Promise.all([
        getDoc(doc(db, 'settings', 'homepage_merchandising')).catch(() => null),
        getDocs(query(collection(db, 'glossary'), where('status', '==', 'published'), limit(50))).catch(() => null),
        getDocs(query(collection(db, 'blog'), where('status', 'in', ['published', 'scheduled']), limit(40))).catch(() => null),
      ]).then(([merchSnap, glossSnap, blogSnap]) => {
        const mData = merchSnap?.exists() ? merchSnap.data() : {};
        const scheduledSlug = mData?.scheduled_featured?.[todayWat];
        let pickedFeatured = scheduledSlug || mData?.hero_post_slug || '';
        if (!scheduledSlug && blogSnap && !blogSnap.empty) {
          const blogDocs = blogSnap.docs.map((d) => d.data());
          const datedPost = blogDocs.find((p) => p.featured_scheduled_date === todayWat && (p.status === 'published' || (p.status === 'scheduled' && p.scheduled_at && new Date(p.scheduled_at).getTime() <= Date.now())));
          if (datedPost?.slug) pickedFeatured = datedPost.slug;
        }
        if (pickedFeatured) setFeaturedPostSlug(pickedFeatured);
        if (glossSnap && !glossSnap.empty) {
          const mergedTerms = glossSnap.docs.map((d) => ({ id: d.id, slug: d.id, ...d.data() }));
          setTodaysWord(selectTodaysWord(mergedTerms.length ? mergedTerms : STARTER_GLOSSARY));
        }
      }).catch(() => {});

      // If claimed today, streak is current daily_streak.
      // If claimed yesterday, streak is currently active awaiting today's claim.
      // If missed yesterday (neither today nor yesterday), streak is broken -> display 0.
      if (isClaimedToday || isClaimedYesterday) {
        setDailyStreak(Number(u.daily_streak) || 0);
      } else {
        setDailyStreak(0);
      }

      // Unblock initial dashboard rendering immediately (<400ms)
      setLoading(false);

      // Check for Pending Celebration (Top 3 Leaderboard Season Win or Bounty Win)
      if (u.pendingCelebration) {
        const cel = u.pendingCelebration;
        const sName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || user.displayName || 'Sofian Builder';
        const refC = u.referral_code || 'SOFE';
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://node.sofegroup.com';
        const winsCount = cel.type === 'bounty'
          ? (Number(u.bountyWinsCount || u.bounty_wins_count || 1))
          : (Number(u.leaderboardWinsCount || u.leaderboard_wins_count || 1));

        setEarningsModalData({
          studentName: sName,
          type: cel.type || 'leaderboard',
          rank: cel.rank || 1,
          title: cel.type === 'bounty'
            ? (cel.title || 'Verified Protocol Bounty')
            : `Season Leaderboard Podium Finish (Rank #${cel.rank || 1})`,
          subtitle: cel.type === 'bounty' ? 'Protocol Deliverable Approved' : 'Monthly Season XP Podium',
          amount: cel.reward_ngn || ((cel.reward_usd || 5) * 1500),
          multiplierCount: winsCount,
          multiplierText: cel.multiplierText || (cel.type === 'bounty' ? `${winsCount}X Bounty Winner` : `${winsCount}X Top Leaderboard Winner`),
          refCode: refC,
          inviteUrl: `${origin}/challenge?ref=${refC}&score=95&student=${encodeURIComponent(sName)}`,
          xpEarned: cel.xpEarned || 50
        });
        setEarningsModalOpen(true);

        // Clear pending celebration flag atomically so modal does not repeat on refresh
        updateDoc(doc(db, 'users', user.uid), { pendingCelebration: null }).catch(() => {});
      }

      setSettingsForm({
        firstName: u.first_name || '',
        lastName: u.last_name || '',
        email: u.email || user.email || '',
        phone: u.phone || '',
        country: u.country || 'Nigeria',
        state: u.state || '',
        nodeLabel: u.node_label || u.chapter_name || u.node || '',
        bankName: u.bank_name || '',
        accNumber: u.account_number || '',
        accName: u.account_name || `${u.first_name || ''} ${u.last_name || ''}`.trim(),
        xHandle: u.x_handle || u.twitter_handle || u.twitter || '',
        linkedinUsername: u.linkedin_username || u.linkedin_url || u.linkedin || '',
        skills: Array.isArray(u.skills) ? u.skills.join(', ') : (u.skills || '')
      });

      // Chapter lookup (cached / async)
      if (u.chapter_id) {
        getDoc(doc(db, 'chapters', u.chapter_id)).then((chSnap) => {
          if (chSnap.exists()) {
            setMyChapter({ id: chSnap.id, ...chSnap.data() });
          }
        }).catch((e) => console.error('Error fetching chapter:', e));
      }

      // Auto-upgrade premium users to Level 2 — Affiliate if not already upgraded
      if (u.is_premium && u.affiliate_tier !== 'affiliate' && u.affiliate_tier !== 'ambassador' && u.role !== 'admin') {
        updateDoc(doc(db, 'users', user.uid), {
          affiliate_tier: 'affiliate',
          updated_at: serverTimestamp()
        }).then(() => {
          u.affiliate_tier = 'affiliate';
        }).catch(() => {});
      }

      // Parallelize secondary datasets so user is not blocked
      Promise.allSettled([
        loadEnrolments(user.uid, u),
        loadReferralsAndCommissions(user.uid, u.referral_code, u),
        loadNotifications(user.uid),
        loadCertificates(user.uid),
        loadAllChapters(u)
      ]);

      // Workspace context restore & initial data load
      const availableWorkspaces = computeWorkspaces(u);
      let savedWs = typeof window !== 'undefined' ? localStorage.getItem('sofe_active_workspace') : null;
      if (savedWs === 'admin') {
        localStorage.removeItem('sofe_active_workspace');
        savedWs = null;
      }
      
      let targetWs = 'learner';
      if (savedWs && availableWorkspaces.some((w) => w.id === savedWs)) {
        targetWs = savedWs;
      } else if (u.account_type === 'protocol') {
        targetWs = 'protocol';
      } else if (u.account_type === 'partner_org' || u.role === 'partner') {
        targetWs = 'partner';
      } else if (u.node_lead_for || u.role === 'node_lead') {
        targetWs = 'node_lead';
      }

      if (targetWs !== 'learner') {
        setActiveWorkspace(targetWs);
        const wsObj = availableWorkspaces.find((w) => w.id === targetWs);
        if (wsObj) {
          setActiveTab(wsObj.defaultTab);
        }
      }
      loadWorkspaceData(targetWs, user.uid, u);
    } catch (err) {
      console.error('Error loading user profile:', err);
      setLoading(false);
    }
  };

  const loadAllChapters = async (uObj = userData) => {
    try {
      let list = [];
      try {
        const raw = typeof window !== 'undefined' ? sessionStorage.getItem('sofe_chapters_cache_v1') : null;
        if (raw) list = JSON.parse(raw);
      } catch (e) {}

      if (!list || list.length === 0) {
        const snap = await getDocs(collection(db, 'chapters'));
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        try {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('sofe_chapters_cache_v1', JSON.stringify(list));
          }
        } catch (e) {}
      }

      setChapters(list);
      const userNode = uObj?.node_label || uObj?.chapter_name || uObj?.node || '';
      const userChapId = uObj?.chapter_id;
      const matched = list.find((c) => (userChapId && c.id === userChapId) || (userNode && c.name?.toLowerCase().trim() === userNode.toLowerCase().trim()));
      if (matched) {
        setMyChapter(matched);
      }
    } catch (e) {}
  };

  const loadEnrolments = async (uid, uObj) => {
    try {
      const es = await getDocs(query(collection(db, 'enrolments'), where('user_id', '==', uid)));
      let allEnrols = es.docs.map((d) => ({ id: d.id, ...d.data() }));

      const fe = allEnrols.find((d) => (d.course_id === 'foundation' || !d.course_id) && d.status === 'active');
      const isDone = !!fe?.completed_at;
      const pct = fe?.progress_pct || 0;
      setFoundationDone(isDone);
      const hasAnyEnrolment = allEnrols.length > 0;
      const hasFoundation = allEnrols.some((e) => e.course_id === 'foundation' || !e.course_id);
      const isPrem = !!(uObj?.is_premium || userData?.is_premium);

      if ((hasAnyEnrolment || isPrem) && !hasFoundation) {
        allEnrols = [
          {
            id: '__foundation_synthetic__',
            course_id: 'foundation',
            status: 'active',
            progress_pct: pct,
            completed_at: isDone ? true : null,
            _synthetic: true
          },
          ...allEnrols
        ];

        // Also persist foundation enrolment in Firestore for premium user if missing
        if (isPrem) {
          try {
            await setDoc(doc(db, 'enrolments', `${uid}_foundation`), {
              user_id: uid,
              user_email: uObj?.email || currentUser?.email || '',
              course_id: 'foundation',
              course_title: 'Blockchain & Cryptocurrency Foundation',
              status: 'active',
              progress_pct: 0,
              enrolled_at: serverTimestamp()
            }, { merge: true });
          } catch (e) {}
        }
      }

      setEnrolments(allEnrols);

      // Fetch metadata for these courses (using session cache to minimize queries)
      let cachedCourses = {};
      try {
        const raw = typeof window !== 'undefined' ? sessionStorage.getItem('sofe_courses_cache_v2') : null;
        if (raw) cachedCourses = JSON.parse(raw);
      } catch (e) {}

      const courseIds = [...new Set(allEnrols.map((e) => e.course_id || 'foundation'))];
      const fetchedCourses = { ...cachedCourses };
      const missingCids = courseIds.filter((cid) => !fetchedCourses[cid]);

      if (missingCids.length > 0) {
        const snaps = await Promise.all(missingCids.map((cid) => getDoc(doc(db, 'courses', cid)).catch(() => null)));
        snaps.forEach((cs, i) => {
          if (cs && cs.exists && cs.exists()) {
            fetchedCourses[missingCids[i]] = cs.data();
          }
        });
        try {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('sofe_courses_cache_v2', JSON.stringify(fetchedCourses));
          }
        } catch (e) {}
      }
      setCoursesData(fetchedCourses);
    } catch (e) {
      console.error('Error fetching enrolments:', e);
    }
  };

  const loadReferralsAndCommissions = async (uid, refCode, uObj = null) => {
    try {
      if (refCode) {
        const refsSnap = await getDocs(query(collection(db, 'referrals'), where('referrer_code', '==', refCode), limit(100)));
        const rawRefs = refsSnap.docs.map((d) => d.data());

        const enriched = rawRefs.map((r) => ({
          ...r,
          foundation_complete: r.foundation_complete === true || r.status === 'qualified' || r.status === 'completed',
          career_enrolled: r.career_enrolled === true || r.has_paid === true,
          email_verified: r.email_verified === true || r.status === 'verified'
        }));
        setReferrals(enriched);
      }

      // Fetch platform payout configuration
      try {
        const setSnap = await getDoc(doc(db, 'settings', 'platform'));
        if (setSnap.exists()) {
          const sd = setSnap.data();
          if (sd.min_withdrawal) setMinWithdrawal(Number(sd.min_withdrawal) || 10000);
          const pStart = sd.payout_start_day || 28;
          const pEnd = sd.payout_end_day || 30;
          setPayoutWindowText(`${pStart}th–${pEnd}th of every month (24–72 business hours after approval)`);
        }
      } catch (e) {}

      const toMs = (ts) => {
        if (!ts) return 0;
        if (ts.toMillis) return ts.toMillis();
        if (ts._seconds) return ts._seconds * 1000;
        const m = new Date(ts).getTime();
        return isNaN(m) ? 0 : m;
      };

      const [commSnap, wtSnap, disbSnap, voucherSnap] = await Promise.all([
        getDocs(query(collection(db, 'commissions'), where('user_id', '==', uid), limit(100))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'wallet_transactions'), where('user_id', '==', uid), limit(100))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'disbursement_requests'), where('user_id', '==', uid), limit(100))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'tuition_vouchers'), where('user_id', '==', uid), limit(50))).catch(() => ({ docs: [] }))
      ]);

      const loadedVouchers = voucherSnap.docs
        .map((d) => ({ id: d.id, ...d.data(), ms: toMs(d.data()?.created_at) }))
        .sort((a, b) => (b.ms || 0) - (a.ms || 0));
      setTuitionVouchers(loadedVouchers);

      let commEarned = 0;
      let unpaid = 0;
      let paidTotal = 0;
      let pendingWithdrawals = 0;
      let walletCredits = 0;
      const txList = [];
      const loggedPeriods = new Set();

      // 1. Commissions
      commSnap.docs.forEach((d) => {
        const c = d.data();
        const amt = Number(c.amount || 0);
        if (amt <= 0) return;
        commEarned += amt;
        if (c.status === 'paid') paidTotal += amt;
        else unpaid += amt;
        txList.push({
          id: `comm_${d.id}`,
          kind: 'commission',
          direction: 'credit',
          description: c.description || 'Referral Commission',
          categoryLabel: 'Commission',
          amount: amt,
          status: c.status === 'paid' ? 'paid' : 'settled',
          statusLabel: c.status === 'paid' ? '✓ Paid' : 'Settled',
          proof_url: c.proof_url || '',
          created_at: c.created_at,
          ms: toMs(c.created_at)
        });
      });

      // 2. Wallet Transactions (Leaderboard Prizes, Bounty Prizes, Course Payments, Paid Payouts)
      let walletSpent = 0;
      wtSnap.docs.forEach((d) => {
        const w = d.data();
        const amt = Number(w.amount_ngn ?? w.amount ?? 0);
        const isCoursePurchase = w.category === 'course_purchase';
        const isDebit = w.type === 'debit' || w.category === 'payout' || isCoursePurchase;
        if (w.period_id) loggedPeriods.add(`${w.period_id}_${amt}`);

        if (isDebit) {
          if (isCoursePurchase) {
            walletSpent += amt;
          } else if (!w.request_id) {
            paidTotal += amt;
          }
          txList.push({
            id: `wt_${d.id}`,
            kind: isCoursePurchase ? 'wallet_spend' : 'payout',
            direction: 'debit',
            description: w.title || (isCoursePurchase ? 'Course Enrolment via Wallet' : 'Reward Payout Disbursed'),
            categoryLabel: isCoursePurchase ? 'Course Payment' : 'Payout Paid',
            amount: amt,
            status: 'paid',
            statusLabel: isCoursePurchase ? '✓ Paid via Wallet' : '✓ Paid to Account',
            proof_url: w.proof_url || '',
            payment_reference: w.payment_reference || '',
            created_at: w.created_at,
            ms: toMs(w.created_at)
          });
        } else {
          walletCredits += amt;
          txList.push({
            id: `wt_${d.id}`,
            kind: w.category || 'reward',
            direction: 'credit',
            description: w.title || 'Wallet Reward Credit',
            categoryLabel: w.category === 'leaderboard_prize' ? 'Leaderboard Prize' : w.category === 'bounty_prize' ? 'Bounty Prize' : 'Reward Credit',
            amount: amt,
            amount_usd: Number(w.amount_usd || 0),
            status: 'settled',
            statusLabel: 'Settled • Available',
            created_at: w.created_at,
            ms: toMs(w.created_at)
          });
        }
      });

      // 3. Fallback: Legacy leaderboardHistory if no wallet_transactions doc yet
      const activeUserObj = uObj || userData;
      const lbHist = Array.isArray(activeUserObj?.leaderboardHistory) ? activeUserObj.leaderboardHistory : [];
      lbHist.forEach((h, idx) => {
        const amt = Number(h.reward_ngn || 0);
        const pId = h.month || h.period_id || '';
        if (amt > 0 && !loggedPeriods.has(`${pId}_${amt}`)) {
          walletCredits += amt;
          txList.push({
            id: `lbhist_${idx}_${pId}`,
            kind: 'leaderboard_prize',
            direction: 'credit',
            description: `Rank #${h.rank || 1} Leaderboard Season Prize (${h.month_label || pId})`,
            categoryLabel: 'Leaderboard Prize',
            amount: amt,
            amount_usd: Number(h.reward_usd || 0),
            status: 'settled',
            statusLabel: 'Settled • Available',
            created_at: h.rewardedAt || null,
            ms: toMs(h.rewardedAt)
          });
        }
      });

      // 4. Withdrawal Requests (disbursement_requests)
      const payoutTxByReqId = new Set(wtSnap.docs.map(d => d.data()?.request_id).filter(Boolean));
      const userReqs = [];
      disbSnap.docs.forEach((d) => {
        const r = d.data();
        const amt = Number(r.amount || 0);
        const st = String(r.status || 'pending').toLowerCase();
        const ms = toMs(r.created_at || r.paid_at);
        userReqs.push({ id: d.id, ...r, status: st, ms });

        if (st === 'paid') {
          paidTotal += amt;
        } else if (st === 'pending' || st === 'approved') {
          pendingWithdrawals += amt;
        }

        if (st === 'paid' && payoutTxByReqId.has(d.id)) return;

        txList.push({
          id: `disb_${d.id}`,
          kind: 'withdrawal',
          direction: 'debit',
          description: `Payout Request (${r.method === 'crypto_usdt' ? 'USDT' : (r.bank_name || 'Bank Transfer')})${st === 'rejected' && r.rejection_reason ? ` — ${r.rejection_reason}` : ''}`,
          categoryLabel: 'Withdrawal',
          amount: amt,
          status: st,
          statusLabel: st === 'paid' ? '✓ Paid' : st === 'approved' ? '✓ Approved • Processing' : st === 'rejected' ? '✕ Rejected' : '⏳ Pending Payout',
          proof_url: r.proof_url || '',
          payment_reference: r.payment_reference || '',
          rejection_reason: r.rejection_reason || '',
          created_at: r.paid_at || r.created_at,
          ms: toMs(r.paid_at || r.created_at)
        });
      });

      userReqs.sort((a, b) => (b.ms || 0) - (a.ms || 0));
      setWithdrawalRequests(userReqs);

      txList.sort((a, b) => (b.ms || 0) - (a.ms || 0));
      setTransactions(txList);

      let bEarned = 0;
      try {
        const bountySnap = await getDocs(query(collection(db, 'bounty_earnings'), where('user_id', '==', uid), limit(50)));
        bountySnap.docs.forEach((d) => {
          bEarned += d.data().amount || 0;
        });
      } catch (e) {}

      const userPaidField = Number(activeUserObj?.total_paid || 0);
      const effectivePaid = Math.max(paidTotal, userPaidField);
      const userWalletSpentField = Number(activeUserObj?.total_wallet_spent || 0);
      const effectiveWalletSpent = Math.max(walletSpent, userWalletSpentField);
      const currentBal = Number(activeUserObj?.wallet_balance ?? walletBalance ?? 0);
      const computedEarned = Math.max(commEarned + walletCredits + bEarned, currentBal + effectivePaid + effectiveWalletSpent);

      setTotalEarned(computedEarned);
      setTotalPaid(effectivePaid);
      setPendingPayoutAmt(pendingWithdrawals);
      setUnpaidCommissions(unpaid);
      setBountyEarned(bEarned);
    } catch (e) {
      console.error('Error loading referrals & wallet ledger:', e);
    }
  };

  const loadNotifications = async (uid) => {
    try {
      const [personalSnap, broadcastSnap] = await Promise.all([
        getDocs(query(collection(db, 'notifications'), where('user_id', '==', uid), orderBy('created_at', 'desc'), limit(15))).catch(() => null),
        getDocs(query(collection(db, 'notifications'), where('type', '==', 'broadcast'), orderBy('created_at', 'desc'), limit(15))).catch(() => null),
      ]);
      const notifs = personalSnap ? personalSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];
      const bcasts = broadcastSnap ? broadcastSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];
      let readBcast = [];
      try {
        readBcast = JSON.parse(localStorage.getItem('sofe_read_broadcasts') || '[]');
      } catch (_) {}
      setNotifications(notifs);
      setUnreadNotifsCount(
        notifs.filter((n) => !n.read).length +
        bcasts.filter((b) => !readBcast.includes(b.id)).length
      );
    } catch (e) {}
  };

  const loadCertificates = async (uid) => {
    try {
      const snap = await getDocs(query(collection(db, 'certificates'), where('user_id', '==', uid), limit(20)));
      setCertificates(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (e) {}
  };

  const handleCopyText = (text, label) => {
    if (!text) return;
    try {
      navigator.clipboard.writeText(text);
      setCopyFeedback(label);
      setPayoutToast(`✓ Copied ${label}!`);
      setTimeout(() => {
        setCopyFeedback(null);
        setPayoutToast(null);
      }, 2500);
    } catch (e) {
      alert(`Could not copy: ${text}`);
    }
  };

  // Copy Referral Link
  const handleCopyRef = () => {
    const code = userData?.referral_code || '';
    if (!code) return;
    const url = `${window.location.origin}/signup?ref=${code}`;
    handleCopyText(url, 'Referral Link');
  };

  // Daily Learn-to-Claim (+2 XP): routes to today's Featured Blog brief (90s read + quiz + 30s ad)
  const handleDailyClaim = () => {
    if (claimedToday || !currentUser) return;
    router.push(`/blog/${encodeURIComponent(featuredPostSlug || 'why-africa-poised-to-lead-web3')}?daily_claim=1`);
  };

  const loadChapterLeaderboard = async () => {
    try {
      const res = await fetch('/api/chapters/leaderboard');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && Array.isArray(data.chapters)) {
        setChapterLeaderboard(data.chapters);
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadChapterLeaderboard();
  }, []);

  const handleClaimReferralMilestone = async (milestone) => {
    if (!currentUser) return;
    setClaimingMilestone(milestone);
    setMilestoneFeedback('');
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/referrals/claim-milestone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ milestone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMilestoneFeedback(data?.error || 'Could not claim milestone voucher.');
        return;
      }
      if (data.voucher) {
        setTuitionVouchers((prev) => {
          const filtered = prev.filter((v) => v.id !== data.voucher.id);
          return [data.voucher, ...filtered];
        });
      }
      setMilestoneFeedback(
        data.alreadyClaimed
          ? `Already claimed: ${data.voucher?.code}`
          : `✓ Unlocked ${milestone === 3 ? '₦5,000' : '50% OFF'} Tuition Credit Voucher (${data.voucher?.code})!`
      );
    } catch (err) {
      setMilestoneFeedback('Network error claiming milestone voucher.');
    } finally {
      setClaimingMilestone(null);
    }
  };

  const loadLeaderboardData = async (type = 'xp') => {
    loadChapterLeaderboard();
    setLbLoading(true);
    try {
      let sortField = 'xp_this_period';
      if (type === 'commission') sortField = 'commission_this_period';
      if (type === 'referral') sortField = 'validated_referrals_this_period';

      let snap;
      try {
        snap = await getDocs(query(collection(db, 'leaderboard'), orderBy(sortField, 'desc'), limit(100)));
      } catch (qErr) {
        console.warn('Leaderboard ordered query failed, falling back to full collection:', qErr);
        snap = await getDocs(collection(db, 'leaderboard'));
      }

      const sanitizeTier = (t) => (!t || t === 'Genesis Node') ? 'Genesis Scout' : t;

      let rows = snap.docs.map((d) => {
        const data = d.data();
        const xpPeriod = Math.max(0, Number(data.xp_this_period ?? data.monthly_xp ?? 0));
        const xpTotalVal = Math.max(0, Number(data.xp_total ?? data.total_xp ?? data.xp ?? 0));
        const commPeriod = Math.max(0, Number(data.commission_this_period ?? 0));
        const refsPeriod = Math.max(0, Number(data.validated_referrals_this_period ?? 0));

        return {
          id: d.id,
          uid: d.id,
          ...data,
          xp_this_period: xpPeriod,
          xp_total: xpTotalVal,
          commission_this_period: commPeriod,
          validated_referrals_this_period: refsPeriod,
          tier: sanitizeTier(data.tier)
        };
      });

      // Filter out duplicate or null entries and ensure valid numeric values
      rows = rows.filter((r) => r.id && (r.first_name || r.username));

      const uid = currentUser?.uid;
      const myTierName = sanitizeTier(currentTier?.name);
      // Strictly use actual monthly XP, actual commission, actual referrals - NEVER hardcoded fake defaults
      const myXpPeriod = Math.max(0, Number(userData?.xp_this_period ?? userData?.monthly_xp ?? 0));
      const myComm = Math.max(0, Number(userData?.commission_this_period ?? walletBalance ?? 0));
      const myRefs = Math.max(0, Number(userData?.validated_referrals_this_period ?? validatedRefs ?? 0));
      const myXpTotal = Math.max(0, Number(userData?.xp_total ?? userData?.total_xp ?? userData?.xp ?? xpTotal ?? 0));

      // Safe name extraction without TDZ references
      const displayNameStr = `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim() || currentUser?.displayName || 'Sofian';
      const myFirstName = userData?.first_name || displayNameStr.split(' ')[0] || 'Sofian';
      const myLastName = userData?.last_name || (displayNameStr.split(' ').length > 1 ? displayNameStr.split(' ').slice(1).join(' ') : '');

      // Check if current user is present
      const myIndex = rows.findIndex((r) => r.id === uid || r.uid === uid);

      if (myIndex === -1 && uid) {
        rows.push({
          id: uid,
          uid: uid,
          first_name: myFirstName,
          last_initial: myLastName ? (myLastName.charAt(0).toUpperCase() + '.') : '',
          tier: myTierName,
          xp_total: myXpTotal,
          xp_this_period: myXpPeriod,
          commission_this_period: myComm,
          validated_referrals_this_period: myRefs
        });
      } else if (myIndex !== -1) {
        // Sync current user's entry with latest live state
        rows[myIndex] = {
          ...rows[myIndex],
          id: uid || rows[myIndex].id,
          uid: uid || rows[myIndex].uid,
          first_name: myFirstName,
          last_initial: myLastName ? (myLastName.charAt(0).toUpperCase() + '.') : '',
          tier: myTierName,
          xp_total: Math.max(rows[myIndex].xp_total || 0, myXpTotal),
          xp_this_period: Math.max(rows[myIndex].xp_this_period || 0, myXpPeriod),
          commission_this_period: Math.max(rows[myIndex].commission_this_period || 0, myComm),
          validated_referrals_this_period: Math.max(rows[myIndex].validated_referrals_this_period || 0, myRefs)
        };
      }

      // Sort based on type
      if (type === 'xp') {
        rows.sort((a, b) => (Number(b.xp_this_period) || 0) - (Number(a.xp_this_period) || 0));
      } else if (type === 'commission') {
        rows.sort((a, b) => (Number(b.commission_this_period) || 0) - (Number(a.commission_this_period) || 0));
      } else if (type === 'referral') {
        rows.sort((a, b) => (Number(b.validated_referrals_this_period) || 0) - (Number(a.validated_referrals_this_period) || 0));
      }

      // Find user rank
      const foundRank = rows.findIndex((r) => r.id === uid || r.uid === uid) + 1;
      const myRank = foundRank > 0 ? foundRank : rows.length;
      const pct = Math.max(5, Math.ceil((myRank / Math.max(rows.length, 1)) * 100));

      let scoreStr = '';
      if (type === 'xp') {
        scoreStr = `${myXpPeriod.toLocaleString()} XP this month`;
      } else if (type === 'commission') {
        scoreStr = `₦${myComm.toLocaleString('en-NG')} this month`;
      } else {
        scoreStr = `${myRefs} validated referrals this month`;
      }

      setUserRankInfo({
        rank: myRank,
        percentile: pct,
        scoreStr,
        tier: myTierName,
        icon: currentTier?.icon || <i className="fa-solid fa-seedling" style={{ color: '#34d399' }} aria-hidden="true" />
      });

      setLeaderboardRows(rows);
    } catch (e) {
      console.error('Error loading leaderboard:', e);
    } finally {
      setLbLoading(false);
    }
  };

  const loadUserXpLogs = async () => {
    if (!currentUser?.uid) return;
    setXpLogsLoading(true);
    try {
      const token = await currentUser.getIdToken?.();
      const res = await fetch(`/api/xp?userId=${encodeURIComponent(currentUser.uid)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.logs)) {
        setXpLogs(data.logs);
        setXpLogsStats(data.stats || null);
        setXpLogsLoading(false);
        return;
      }
    } catch (err) {
      console.warn('Could not fetch from /api/xp, falling back to client query:', err);
    }

    // Fallback: query client collection('xp')
    try {
      const q = query(
        collection(db, 'xp'),
        where('user_id', '==', currentUser.uid)
      );
      const snap = await getDocs(q);
      const items = [];
      let total = 0;
      let monthTotal = 0;
      const startOfNov = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));

      snap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const earned = Number(d.xp_earned || 0);
        total += earned;
        let date = null;
        if (d.claimed_at) {
          if (d.claimed_at.toDate) date = d.claimed_at.toDate();
          else if (d.claimed_at._seconds) date = new Date(d.claimed_at._seconds * 1000);
          else date = new Date(d.claimed_at);
        }
        if (date && date >= startOfNov) monthTotal += earned;

        items.push({
          id: docSnap.id,
          xp_earned: earned,
          source: d.source || 'daily_claim',
          bonus_label: d.bonus_label || (d.source === 'streak_auto' ? 'Daily Login Streak' : 'XP Award'),
          streak_day: d.streak_day || 0,
          bonus_xp: d.bonus_xp || 0,
          claimed_at: date ? date.toISOString() : null,
          claimed_at_ms: date ? date.getTime() : 0,
        });
      });

      items.sort((a, b) => (b.claimed_at_ms || 0) - (a.claimed_at_ms || 0));
      setXpLogs(items);
      setXpLogsStats({
        computedFromLogs_totalXp: total,
        computedFromLogs_thisMonthXp: monthTotal,
        totalLogEntries: items.length
      });
    } catch (e) {
      console.error('Error fetching client xp logs:', e);
    } finally {
      setXpLogsLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser || activeTab !== 'leaderboard') return;
    loadLeaderboardData(lbTab);
    loadUserXpLogs();

    const xpQ = query(collection(db, 'xp'), where('user_id', '==', currentUser.uid));
    const unsub = onSnapshot(xpQ, () => {
      loadUserXpLogs();
    }, () => {});
    return () => unsub();
  }, [currentUser, lbTab, activeTab]);

  // Save Settings
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const fixedAccountName = `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim().toUpperCase();
      const matchedChapter = chapters.find(
        (c) => c.name?.toLowerCase().trim() === settingsForm.nodeLabel?.toLowerCase().trim()
      );
      const resolvedChapterId = matchedChapter ? matchedChapter.id : null;

      const skillsArray = typeof settingsForm.skills === 'string'
        ? settingsForm.skills.split(',').map((s) => s.trim()).filter(Boolean)
        : Array.isArray(settingsForm.skills) ? settingsForm.skills : [];

      await updateDoc(doc(db, 'users', currentUser.uid), {
        phone: settingsForm.phone || '',
        country: settingsForm.country || 'Nigeria',
        state: settingsForm.state || '',
        node_label: settingsForm.nodeLabel || '',
        chapter_id: resolvedChapterId,
        bank_name: settingsForm.bankName || '',
        account_number: settingsForm.accNumber || '',
        account_name: fixedAccountName,
        x_handle: settingsForm.xHandle ? settingsForm.xHandle.trim() : '',
        twitter_handle: settingsForm.xHandle ? settingsForm.xHandle.trim() : '',
        linkedin_username: settingsForm.linkedinUsername ? settingsForm.linkedinUsername.trim() : '',
        skills: skillsArray,
        updated_at: serverTimestamp()
      });

      if (matchedChapter) {
        setMyChapter(matchedChapter);
      }

      setSettingsMsg({ type: 'success', text: 'Settings & profile updated successfully!' });
      setUserData((prev) => ({
        ...prev,
        phone: settingsForm.phone,
        country: settingsForm.country,
        state: settingsForm.state,
        node_label: settingsForm.nodeLabel,
        chapter_id: resolvedChapterId,
        bank_name: settingsForm.bankName,
        account_number: settingsForm.accNumber,
        account_name: fixedAccountName,
        x_handle: settingsForm.xHandle ? settingsForm.xHandle.trim() : '',
        twitter_handle: settingsForm.xHandle ? settingsForm.xHandle.trim() : '',
        linkedin_username: settingsForm.linkedinUsername ? settingsForm.linkedinUsername.trim() : '',
        skills: skillsArray
      }));
    } catch (err) {
      setSettingsMsg({ type: 'error', text: err.message });
    } finally {
      setSavingSettings(false);
    }
  };

  // Send Password Reset / Setup Link
  const handleSendPasswordReset = async () => {
    if (!currentUser?.email) return;
    setPwdLoading(true);
    setPwdMsg(null);
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      setPwdMsg({ type: 'success', text: `A password reset / setup link has been sent to ${currentUser.email}. Check your inbox!` });
    } catch (err) {
      setPwdMsg({ type: 'error', text: err.message });
    } finally {
      setPwdLoading(false);
    }
  };

  // Change Password
  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    setPwdLoading(true);
    setPwdMsg(null);

    if (pwdForm.newPwd.length < 8) {
      setPwdMsg({ type: 'error', text: 'Password must be at least 8 characters.' });
      setPwdLoading(false);
      return;
    }
    if (pwdForm.newPwd !== pwdForm.repeatPwd) {
      setPwdMsg({ type: 'error', text: 'New passwords do not match.' });
      setPwdLoading(false);
      return;
    }

    try {
      const cred = EmailAuthProvider.credential(currentUser.email, pwdForm.oldPwd);
      await reauthenticateWithCredential(currentUser, cred);
      await updatePassword(currentUser, pwdForm.newPwd);
      setPwdMsg({ type: 'success', text: 'Password changed successfully.' });
      setPwdForm({ oldPwd: '', newPwd: '', repeatPwd: '' });
    } catch (err) {
      let msg = err.message;
      if (err.code === 'auth/wrong-password') msg = 'Current password is incorrect.';
      setPwdMsg({ type: 'error', text: msg });
    } finally {
      setPwdLoading(false);
    }
  };

  // Handle Account Deletion Request
  const handleDeleteAccount = async () => {
    const confirmDelete = window.confirm(
      '⚠️ Are you sure you want to delete your account? This action is permanent and cannot be undone. All your course progress, certificates, and earnings will be permanently deleted.'
    );
    if (!confirmDelete) return;

    const typed = window.prompt('To confirm deletion, type DELETE in the box below:');
    if (typed !== 'DELETE') {
      alert('Account deletion was not confirmed.');
      return;
    }

    try {
      await addDoc(collection(db, 'deletion_requests'), {
        user_id: currentUser.uid,
        email: currentUser.email,
        full_name: `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim(),
        requested_at: serverTimestamp(),
        status: 'pending'
      });
      alert('Your account deletion request has been submitted. Our team will review and permanently remove your data within 48 hours.');
    } catch (e) {
      alert('Your deletion request has been noted. Please contact info@node.sofegroup.com to complete account deletion.');
    }
  };

  // Handle Withdrawal Request Trigger (checks Foundational Course Qualification first)
  const isWithdrawQualified = Boolean(
    foundationDone ||
    userData?.foundation_completed === true ||
    userData?.foundation_complete === true ||
    userData?.bypass_foundation === true
  );
  const availableToClaim = Math.max(0, walletBalance - pendingPayoutAmt);
  const activeWithdrawalReq = withdrawalRequests.find((r) => ['pending', 'approved'].includes(String(r.status || '').toLowerCase())) || null;
  const latestRejectedReq = !activeWithdrawalReq
    ? (withdrawalRequests.find((r) => String(r.status || '').toLowerCase() === 'rejected') || null)
    : null;

  const handleOpenPayoutRequest = () => {
    if (activeWithdrawalReq) {
      alert(`You already have a ${activeWithdrawalReq.status === 'approved' ? 'approved' : 'pending'} withdrawal request of ₦${Number(activeWithdrawalReq.amount || 0).toLocaleString('en-NG')}. You can submit a new request once it is processed.`);
      return;
    }
    if (!isWithdrawQualified) {
      setShowFoundationGateModal(true);
      return;
    }
    if (availableToClaim < minWithdrawal) {
      alert(`Minimum withdrawal threshold is ₦${minWithdrawal.toLocaleString('en-NG')}. Your available balance to claim is ₦${availableToClaim.toLocaleString('en-NG')}.`);
      return;
    }
    setShowPayoutModal(true);
  };

  // Handle Withdrawal Request Submission
  const handlePayoutSubmit = async (e) => {
    e.preventDefault();
    if (payoutSubmitting) return;
    if (activeWithdrawalReq) {
      setShowPayoutModal(false);
      alert('You already have a pending withdrawal request awaiting processing.');
      return;
    }
    if (!isWithdrawQualified) {
      setShowPayoutModal(false);
      setShowFoundationGateModal(true);
      return;
    }
    const amountNum = Number(payoutAmount);
    if (!amountNum || amountNum < minWithdrawal) {
      alert(`Minimum withdrawal amount is ₦${minWithdrawal.toLocaleString('en-NG')}.`);
      return;
    }
    if (amountNum > availableToClaim) {
      alert(`Insufficient available balance. Available to claim: ₦${availableToClaim.toLocaleString('en-NG')}.`);
      return;
    }
    if (payoutMethod === 'bank' && (!settingsForm.accNumber || !settingsForm.bankName)) {
      alert('Please fill and save your bank details in Settings before requesting a payout.');
      return;
    }
    if (payoutMethod === 'crypto_usdt' && !payoutNotes.trim()) {
      alert('Please enter your USDT wallet address and network in the notes field.');
      return;
    }

    setPayoutSubmitting(true);
    try {
      // Live duplicate check across Firestore before creating a new withdrawal request
      const existingSnap = await getDocs(query(collection(db, 'disbursement_requests'), where('user_id', '==', currentUser.uid), limit(50)));
      const hasOpenReq = existingSnap.docs.some((d) => ['pending', 'approved'].includes(String(d.data()?.status || '').toLowerCase()));
      if (hasOpenReq) {
        setShowPayoutModal(false);
        await loadReferralsAndCommissions(currentUser.uid, userData?.referral_code, userData);
        alert('A withdrawal request is already pending for your account.');
        return;
      }

      await addDoc(collection(db, 'disbursement_requests'), {
        user_id: currentUser.uid,
        requester_email: currentUser.email,
        amount: amountNum,
        method: payoutMethod,
        bank_name: settingsForm.bankName,
        account_number: settingsForm.accNumber,
        account_name: settingsForm.accName,
        notes: payoutNotes,
        status: 'pending',
        type: 'user_withdrawal',
        created_at: serverTimestamp()
      });

      setShowPayoutModal(false);
      setPayoutAmount('');
      setPayoutNotes('');
      setPayoutToast(`✓ Payout request submitted! Status: Pending — payouts are processed during ${payoutWindowText}.`);
      setTimeout(() => setPayoutToast(null), 6000);

      await loadReferralsAndCommissions(currentUser.uid, userData?.referral_code, userData);
    } catch (err) {
      alert('Could not submit withdrawal: ' + err.message);
    } finally {
      setPayoutSubmitting(false);
    }
  };

  // ── WORKSPACE LOGIC & LAZY LOADERS ──
  const computeWorkspaces = (u) => {
    const list = [];
    const isSuperAdminUser = ['admin@sofenode.com', 'admin@sofegroup.com', 'superadmin@sofenode.com'].includes(u?.email?.toLowerCase()) || u?.role === 'admin' || u?.admin_role === 'super_admin';
    const isProtocol = u?.account_type === 'protocol';
    const isPartner = u?.account_type === 'partner_org' || u?.role === 'partner';
    
    // Check if user has ANY admin role
    const adminRole = u?.admin_role || (u?.role === 'admin' ? 'super_admin' : null);
    const hasAdminPanel = isSuperAdminUser || ['super_admin', 'admin', 'course_manager', 'finance_admin', 'community_manager', 'social_media_manager'].includes(adminRole);
    const isTutor = !isSuperAdminUser && (u?.role === 'tutor' || u?.admin_role === 'tutor');
    const isNodeLead = !isSuperAdminUser && (!!u?.node_lead_for || u?.role === 'node_lead' || u?.is_node_lead);
    const isRegionalLead = isSuperAdminUser || u?.role === 'regional_lead' || u?.admin_role === 'regional_lead';

    // Protocol and Partner accounts only see 'Learner' if they have an assigned role (admin/tutor/node_lead/regional_lead)
    const isRestrictedExclusive = (isProtocol || isPartner) && !hasAdminPanel && !isTutor && !isNodeLead && !isRegionalLead;

    if (!isRestrictedExclusive) {
      list.push({ id: 'learner', label: 'Learner Hub', fa: 'fa-solid fa-graduation-cap', defaultTab: 'classroom' });
    }

    if (hasAdminPanel) {
      list.push({ id: 'admin', label: 'Admin Console', fa: 'fa-solid fa-bolt', defaultTab: 'admin-iframe' });
    }
    if (isProtocol && !isSuperAdminUser) {
      list.push({ id: 'protocol', label: 'Protocol Console', fa: 'fa-solid fa-globe', defaultTab: 'protocol-bounties' });
    }
    if (isPartner && !isSuperAdminUser) {
      list.push({ id: 'partner', label: 'Partner Portal', fa: 'fa-solid fa-handshake', defaultTab: 'partner-analytics' });
    }
    if (isRegionalLead) {
      list.push({ id: 'regional_lead', label: 'Regional Command', fa: 'fa-solid fa-map-location-dot', defaultTab: 'regional-analytics' });
    }
    if (isNodeLead) {
      list.push({ id: 'node_lead', label: 'Node Command', fa: 'fa-solid fa-earth-africa', defaultTab: 'node-metrics' });
    }
    if (isTutor) {
      list.push({ id: 'tutor', label: 'Tutor Desk', fa: 'fa-solid fa-chalkboard-user', defaultTab: 'tutor-queue' });
    }

    
    return list;
  };

  const handleSwitchWorkspace = (wsId) => {
    if (wsId === 'admin') {
      window.location.href = '/admin-dashboard-v2.html';
      return;
    }
    setActiveWorkspace(wsId);
    if (typeof window !== 'undefined') {
      localStorage.setItem('sofe_active_workspace', wsId);
    }
    const targetWs = computeWorkspaces(userData).find((w) => w.id === wsId);
    if (targetWs) {
      setActiveTab(targetWs.defaultTab);
    }
    loadWorkspaceData(wsId);
  };

  const loadWorkspaceData = async (wsId, uid = currentUser?.uid, u = userData) => {
    if (!uid) return;
    if (loadedWorkspacesRef.current.has(wsId)) return;
    loadedWorkspacesRef.current.add(wsId);

    if (wsId === 'protocol') {
      await loadProtocolConsoleData(uid);
    } else if (wsId === 'node_lead') {
      await loadNodeCommandData(uid, u);
    } else if (wsId === 'partner') {
      await loadPartnerPortalData(uid, u);
    } else if (wsId === 'tutor') {
      await loadTutorDeskData();
    } else if (wsId === 'regional_lead') {
      await loadChapterLeaderboard();
    }
  };

  const loadProtocolConsoleData = async (uid) => {
    setProtocolLoading(true);
    try {
      let q = query(collection(db, 'bounties'), where('created_by', '==', uid));
      let snap = await getDocs(q);
      let bounties = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

      if (bounties.length === 0) {
        const allBountiesSnap = await getDocs(query(collection(db, 'bounties'), limit(15)));
        bounties = allBountiesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      setProtocolBounties(bounties);

      const appsSnap = await getDocs(collection(db, 'bounty_applications'));
      const allApps = appsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const bountyIds = new Set(bounties.map((b) => b.id));
      const relevantApps = allApps.filter((a) => bountyIds.has(a.bounty_id) || bounties.length === 0);
      setProtocolApplicants(relevantApps.length > 0 ? relevantApps : allApps.slice(0, 15));
    } catch (e) {
      console.error('Error loading protocol data:', e);
    } finally {
      setProtocolLoading(false);
    }
  };

  const handleCreateProtocolBounty = async (e) => {
    e.preventDefault();
    if (!createBountyForm.title || !createBountyForm.reward_usd) {
      alert('Please fill in title and reward amount.');
      return;
    }
    setCreateBountySubmitting(true);
    try {
      const rewardNum = Number(createBountyForm.reward_usd);
      const docRef = await addDoc(collection(db, 'bounties'), {
        title: createBountyForm.title,
        category: createBountyForm.category || 'dev',
        reward_usd: rewardNum,
        reward: `$${rewardNum.toLocaleString()}`,
        deadline: createBountyForm.deadline || '',
        description: createBountyForm.description || '',
        requirements: createBountyForm.requirements || '',
        created_by: currentUser.uid,
        created_by_name: userData?.company_name || userData?.organization_name || `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim() || 'Protocol Partner',
        status: 'open',
        applicants_count: 0,
        created_at: serverTimestamp()
      });

      const newBounty = {
        id: docRef.id,
        title: createBountyForm.title,
        category: createBountyForm.category,
        reward_usd: rewardNum,
        reward: `$${rewardNum.toLocaleString()}`,
        deadline: createBountyForm.deadline,
        description: createBountyForm.description,
        requirements: createBountyForm.requirements,
        created_by: currentUser.uid,
        status: 'open',
        applicants_count: 0
      };

      setProtocolBounties((prev) => [newBounty, ...prev]);
      setShowCreateBountyModal(false);
      setCreateBountyForm({ title: '', category: 'dev', reward_usd: '', deadline: '', description: '', requirements: '' });
      setPayoutToast('🎯 Bounty successfully published to Sofe Talent Pool!');
      setTimeout(() => setPayoutToast(null), 5000);
    } catch (e) {
      alert('Failed to create bounty: ' + e.message);
    } finally {
      setCreateBountySubmitting(false);
    }
  };

  const loadNodeCommandData = async (uid, u) => {
    setNodeLoading(true);
    try {
      const chapterId = u?.chapter_id || u?.node_lead_for;
      let students = [];
      if (chapterId) {
        const qStudents = query(collection(db, 'users'), where('chapter_id', '==', chapterId), limit(30));
        const snap = await getDocs(qStudents);
        students = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      if (students.length === 0) {
        const snap = await getDocs(query(collection(db, 'users'), limit(20)));
        students = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      setNodeStudents(students);

      const qDisb = query(collection(db, 'disbursement_requests'), where('type', '==', 'node_treasury'), limit(25));
      const disbSnap = await getDocs(qDisb);
      setNodeDisbursements(disbSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (e) {
      console.error('Error loading node data:', e);
    } finally {
      setNodeLoading(false);
    }
  };

  const handleNodeDisbSubmit = async (e) => {
    e.preventDefault();
    const amountNum = Number(nodeDisbForm.amount);
    if (!amountNum || amountNum <= 0) {
      alert('Please enter a valid disbursement amount.');
      return;
    }
    if (amountNum > nodeTreasuryBalance) {
      alert('Requested amount exceeds chapter treasury balance.');
      return;
    }
    setNodeDisbSubmitting(true);
    try {
      await addDoc(collection(db, 'disbursement_requests'), {
        requester_uid: currentUser.uid,
        requester_name: `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim() || 'Node Lead',
        chapter_id: userData?.chapter_id || userData?.node_lead_for || '',
        chapter_name: myChapter?.name || userData?.node_label || 'Campus Node',
        amount: amountNum,
        purpose: nodeDisbForm.purpose,
        bank_name: nodeDisbForm.bankName,
        account_number: nodeDisbForm.accountNumber,
        account_name: nodeDisbForm.accountName,
        type: 'node_treasury',
        status: 'pending',
        created_at: serverTimestamp()
      });

      setShowNodeDisbModal(false);
      setNodeDisbForm({ amount: '', purpose: '', bankName: '', accountNumber: '', accountName: '' });
      setPayoutToast('✓ Chapter grant disbursement submitted to Core Council!');
      setTimeout(() => setPayoutToast(null), 5000);
      loadNodeCommandData(currentUser.uid, userData);
    } catch (e) {
      alert('Could not submit disbursement: ' + e.message);
    } finally {
      setNodeDisbSubmitting(false);
    }
  };

  const loadPartnerPortalData = async (uid, u) => {
    setPartnerLoading(true);
    try {
      let students = [];
      if (u?.referral_code) {
        const q = query(collection(db, 'users'), where('referred_by_code', '==', u.referral_code));
        const snap = await getDocs(q);
        students = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      if (students.length === 0) {
        const snap = await getDocs(query(collection(db, 'users'), limit(20)));
        students = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      setPartnerStudents(students);
    } catch (e) {
      console.error('Error loading partner data:', e);
    } finally {
      setPartnerLoading(false);
    }
  };

  const loadTutorDeskData = async () => {
    setTutorLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'submissions'), limit(30)));
      setTutorSubmissions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (e) {
      console.error('Error loading tutor data:', e);
    } finally {
      setTutorLoading(false);
    }
  };

  const handleGradeSubmission = async (e) => {
    e.preventDefault();
    if (!selectedSubForGrading) return;
    setGradingSubmitting(true);
    try {
      await updateDoc(doc(db, 'submissions', selectedSubForGrading.id), {
        status: gradePassed ? 'approved' : 'rejected',
        score: Number(gradeScore),
        feedback: gradeFeedback,
        graded_by: currentUser.uid,
        graded_at: serverTimestamp()
      });

      setTutorSubmissions((prev) =>
        prev.map((s) =>
          s.id === selectedSubForGrading.id
            ? { ...s, status: gradePassed ? 'approved' : 'rejected', score: Number(gradeScore), feedback: gradeFeedback }
            : s
        )
      );

      setShowGradingModal(false);
      setSelectedSubForGrading(null);
      setPayoutToast(`✓ Submission graded: ${gradePassed ? 'Approved' : 'Needs Revision'}`);
      setTimeout(() => setPayoutToast(null), 4000);
    } catch (e) {
      alert('Grading failed: ' + e.message);
    } finally {
      setGradingSubmitting(false);
    }
  };

  const getDockItems = () => {
    if (activeWorkspace === 'protocol') {
      return [
        { id: 'protocol-bounties', icon: <i className="fa-solid fa-bullseye" aria-hidden="true" />, label: 'Bounties' },
        { id: 'protocol-review', icon: <i className="fa-solid fa-users" aria-hidden="true" />, label: 'Review' },
        { id: 'protocol-analytics', icon: <i className="fa-solid fa-chart-column" aria-hidden="true" />, label: 'Stats' },
        { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
      ];
    }
    if (activeWorkspace === 'node_lead') {
      return [
        { id: 'node-metrics', icon: <i className="fa-solid fa-chart-column" aria-hidden="true" />, label: 'Metrics' },
        { id: 'node-roster', icon: <i className="fa-solid fa-users" aria-hidden="true" />, label: 'Roster' },
        { id: 'node-treasury', icon: <i className="fa-solid fa-sack-dollar" aria-hidden="true" />, label: 'Treasury' },
        { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
      ];
    }
    if (activeWorkspace === 'partner') {
      return [
        { id: 'partner-analytics', icon: <i className="fa-solid fa-chart-line" aria-hidden="true" />, label: 'Analytics' },
        { id: 'partner-roster', icon: <i className="fa-solid fa-users" aria-hidden="true" />, label: 'Students' },
        { id: 'partner-payouts', icon: <i className="fa-solid fa-credit-card" aria-hidden="true" />, label: 'Payouts' },
        { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
      ];
    }
    if (activeWorkspace === 'tutor') {
      return [
        { id: 'tutor-queue', icon: <i className="fa-solid fa-pen-to-square" aria-hidden="true" />, label: 'Queue' },
        { id: 'tutor-sessions', icon: <i className="fa-solid fa-calendar-days" aria-hidden="true" />, label: 'Sessions' },
        { id: 'tutor-course-settings', icon: <i className="fa-solid fa-book-open" aria-hidden="true" />, label: 'Course Settings' },
        { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
      ];
    }
    if (activeWorkspace === 'admin') {
      return [
        { id: 'admin-iframe', icon: <i className="fa-solid fa-bolt" aria-hidden="true" />, label: 'Admin' }
      ];
    }
    return [
      { id: 'classroom', icon: <i className="fa-solid fa-book-open" aria-hidden="true" />, label: 'Courses' },
      { id: 'business', icon: <i className="fa-solid fa-briefcase" aria-hidden="true" />, label: 'Business' },
      { id: 'leaderboard', icon: <i className="fa-solid fa-trophy" aria-hidden="true" />, label: 'Rank' },
      { id: 'wallet', icon: <i className="fa-solid fa-wallet" aria-hidden="true" />, label: 'Wallet' },
      { id: 'certificates', icon: <i className="fa-solid fa-graduation-cap" aria-hidden="true" />, label: 'Certs' },
      { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
    ];
  };

  // Logout
  const handleLogout = async () => {
    await signOut(auth);
    router.replace('/login');
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--black)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--white)' }}>
        <div style={{ textAlign: 'center' }}>
          <img src="/images/SofeIconTransparent.png" alt="Loading..." style={{ height: '50px', marginBottom: '1rem', animation: 'spin 1.5s infinite linear' }} />
          <p style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>Loading Sofian Dashboard...</p>
        </div>
      </div>
    );
  }

  const currentTier = XP_TIERS.slice().reverse().find((t) => xpTotal >= t.min) || XP_TIERS[0];
  const nextTier = XP_TIERS[XP_TIERS.indexOf(currentTier) + 1];
  const fullName = `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim() || userData?.email || 'Sofian';
  const isPremium = !!userData?.is_premium || userData?.account_type === 'premium';
  const isNodeLead = !!userData?.node_lead_for || userData?.role === 'node_lead';
  const isProtocol = userData?.account_type === 'protocol';
  const isPartner = userData?.account_type === 'partner_org' || userData?.role === 'partner';
  const isSuperAdminEmail = ['admin@sofenode.com', 'admin@sofegroup.com', 'superadmin@sofenode.com'].includes(userData?.email?.toLowerCase());
  const isStaffOrAdmin = isSuperAdminEmail || userData?.role === 'admin' || userData?.role === 'tutor' || !!userData?.admin_role || isNodeLead;

  const availableWorkspaces = computeWorkspaces(userData);

  const validatedRefs = referrals.filter((r) => r.foundation_complete === true).length;
  const verifiedRefs = referrals.filter((r) => r.email_verified === true || r.status === 'verified').length;
  const totalSignups = referrals.length;
  const qualifiedCount = referrals.filter((r) => r.foundation_complete === true && (r.career_enrolled === true || r.has_paid === true)).length;

  // Determine active dynamic affiliate tier & boost status (3-tier engine: Newbie, Affiliate, Ambassador)
  const effectiveAffiliate = getEffectiveAffiliateTier(userData, qualifiedCount);
  const isAmbassador = effectiveAffiliate.tier === 'LEVEL_3';
  const isAffiliate = effectiveAffiliate.tier === 'LEVEL_2' || isAmbassador;
  const activeAffiliateLevel = effectiveAffiliate.tier === 'LEVEL_3' ? 'ambassador' : (effectiveAffiliate.tier === 'LEVEL_2' ? 'affiliate' : 'newbie');

  return (
    <div className="dash-root-wrapper" style={{ minHeight: '100vh', fontFamily: 'Poppins, sans-serif' }}>
      <link rel="stylesheet" href="/css/dashboard.css" />

      {/* TOAST MESSAGE */}
      {payoutToast && (
        <div style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 9999,
          background: 'linear-gradient(135deg, rgba(13,21,38,0.98), rgba(13,21,38,0.95))',
          border: '1px solid rgba(255,138,0,0.5)',
          borderRadius: 10,
          padding: '0.9rem 1.4rem',
          color: '#FFB800',
          fontWeight: 700,
          fontSize: '0.85rem',
          boxShadow: '0 8px 32px rgba(0,0,0,0.6)'
        }}>
          {payoutToast}
        </div>
      )}

      

      {/* DASHBOARD LAYOUT */}
      <div className="dash-layout-container" style={{ display: 'flex', minHeight: '100vh', paddingTop: '85px', width: '100%', overflowX: 'hidden' }}>
        {/* SIDEBAR NAVIGATION */}
        <aside
          className={`dash-desktop-sidebar ${sidebarOpen ? 'open' : 'collapsed'}`}
          style={{
            display: activeWorkspace === 'admin' ? 'none' : 'flex',
            width: sidebarOpen ? 240 : 70,
            background: '#080E1A',
            borderRight: '1px solid rgba(20,40,255,0.15)',
            padding: '1.2rem 0.6rem',
            flexDirection: 'column',
            justifyContent: 'space-between',
            transition: 'width 0.25s ease',
            position: 'sticky',
            top: '85px',
            height: 'calc(100vh - 85px)',
            overflowY: sidebarOpen ? 'auto' : 'visible',
            flexShrink: 0,
            zIndex: 90
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: sidebarOpen ? 'space-between' : 'center', marginBottom: '1rem' }}>
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
                style={{ background: 'rgba(20,40,255,0.1)', border: '1px solid rgba(20,40,255,0.25)', color: 'var(--white, #fff)', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <span>☰</span>
              </button>
            </div>
            {/* WORKSPACE CONTEXT SWITCHER */}
            {availableWorkspaces.length > 1 && sidebarOpen && (
              <div style={{
                marginBottom: '0.6rem',
                paddingBottom: '0.6rem',
                borderBottom: '1px solid rgba(20,40,255,0.2)'
              }}>
                {sidebarOpen ? (
                  <div>
                    <div style={{ fontSize: '0.62rem', textTransform: 'uppercase', color: 'rgba(200,215,240,0.5)', fontWeight: 700, marginBottom: '0.35rem', letterSpacing: '0.05em' }}>
                      Workspace
                    </div>
                    <select
                      value={activeWorkspace}
                      onChange={(e) => handleSwitchWorkspace(e.target.value)}
                      style={{
                        width: '100%',
                        background: '#0D1526',
                        border: '1px solid rgba(20,40,255,0.4)',
                        color: '#FFB800',
                        fontWeight: 700,
                        fontSize: '0.74rem',
                        borderRadius: 6,
                        padding: '0.4rem 0.5rem',
                        outline: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      {availableWorkspaces.map((w) => (
                        <option key={w.id} value={w.id} style={{ background: 'var(--deep, #080E1A)', color: 'var(--white, #fff)' }}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <button
                    title={`Switch Workspace (Current: ${availableWorkspaces.find((w) => w.id === activeWorkspace)?.label})`}
                    onClick={() => {
                      const nextIdx = (availableWorkspaces.findIndex((w) => w.id === activeWorkspace) + 1) % availableWorkspaces.length;
                      handleSwitchWorkspace(availableWorkspaces[nextIdx].id);
                    }}
                    style={{
                      width: '100%',
                      background: 'rgba(20,40,255,0.18)',
                      border: '1px solid rgba(20,40,255,0.35)',
                      color: '#FFB800',
                      borderRadius: 6,
                      padding: '0.4rem 0',
                      fontSize: '1.05rem',
                      cursor: 'pointer',
                      textAlign: 'center'
                    }}
                  >
                    <i className={availableWorkspaces.find((w) => w.id === activeWorkspace)?.fa || 'fa-solid fa-briefcase'} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {/* DYNAMIC WORKSPACE NAV ITEMS */}
            {(activeWorkspace === 'protocol' ? [
              { id: 'protocol-bounties', icon: <i className="fa-solid fa-bullseye" aria-hidden="true" />, label: 'Active Bounties' },
              { id: 'protocol-review', icon: <i className="fa-solid fa-users" aria-hidden="true" />, label: 'Review Talent' },
              { id: 'protocol-analytics', icon: <i className="fa-solid fa-chart-column" aria-hidden="true" />, label: 'Ecosystem Reach' },
              { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
            ] : activeWorkspace === 'regional_lead' ? [
              { id: 'regional-analytics', icon: <i className="fa-solid fa-map-location-dot" aria-hidden="true" />, label: 'Regional Analytics' },
              { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
            ] : activeWorkspace === 'node_lead' ? [
              { id: 'node-metrics', icon: <i className="fa-solid fa-chart-column" aria-hidden="true" />, label: 'Chapter Overview' },
              { id: 'node-roster', icon: <i className="fa-solid fa-users" aria-hidden="true" />, label: 'Student Roster' },
              { id: 'node-treasury', icon: <i className="fa-solid fa-landmark" aria-hidden="true" />, label: 'Treasury & Grants' },
              { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
            ] : activeWorkspace === 'partner' ? [
              { id: 'partner-analytics', icon: <i className="fa-solid fa-chart-line" aria-hidden="true" />, label: 'Org Analytics' },
              { id: 'partner-roster', icon: <i className="fa-solid fa-users" aria-hidden="true" />, label: 'Sponsored Talent' },
              { id: 'partner-payouts', icon: <i className="fa-solid fa-credit-card" aria-hidden="true" />, label: 'Payout Statements' },
              { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
            ] : activeWorkspace === 'tutor' ? [
              { id: 'tutor-queue', icon: <i className="fa-solid fa-pen-to-square" aria-hidden="true" />, label: 'Grading Queue' },
              { id: 'tutor-sessions', icon: <i className="fa-solid fa-calendar-days" aria-hidden="true" />, label: 'Office Hours' },
              { id: 'tutor-course-settings', icon: <i className="fa-solid fa-book-open" aria-hidden="true" />, label: 'Course Settings' },
              { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
            ] : activeWorkspace === 'admin' ? [
              { id: 'admin-iframe', icon: <i className="fa-solid fa-bolt" aria-hidden="true" />, label: 'Admin Panels' }
            ] : [
              { id: 'classroom', icon: <i className="fa-solid fa-book-open" aria-hidden="true" />, label: 'Sofe Academy' },
              { id: 'business', icon: <i className="fa-solid fa-briefcase" aria-hidden="true" />, label: 'My Business' },
              { id: 'wallet', icon: <i className="fa-solid fa-wallet" aria-hidden="true" />, label: 'Wallet' },
              { id: 'certificates', icon: <i className="fa-solid fa-graduation-cap" aria-hidden="true" />, label: 'Certificate' },
              { id: 'leaderboard', icon: <i className="fa-solid fa-trophy" aria-hidden="true" />, label: 'Leaderboard' },
              { id: 'settings', icon: <i className="fa-solid fa-gear" aria-hidden="true" />, label: 'Settings' }
            ]).map((tab) => {
              const isActive = tab.id === 'settings'
                ? (activeTab === 'settings' || activeTab === 'profile')
                : activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id === 'settings') {
                      setSettingsSubTab('all');
                      if (typeof window !== 'undefined') window.history.replaceState(null, '', '/dashboard?tab=settings');
                    } else if (tab.id === 'classroom') {
                      if (typeof window !== 'undefined') window.history.replaceState(null, '', '/dashboard');
                    } else {
                      if (typeof window !== 'undefined') window.history.replaceState(null, '', `/dashboard?tab=${tab.id}`);
                    }
                    if (tab.id === 'leaderboard') loadLeaderboardData(lbTab);
                  }}
                  title={!sidebarOpen ? tab.label : undefined}
                  data-tooltip={tab.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.8rem',
                    padding: '0.65rem 0.8rem',
                    borderRadius: 8,
                    border: 'none',
                    background: isActive ? 'rgba(20,40,255,0.2)' : 'transparent',
                    color: isActive ? '#fff' : 'rgba(200,215,240,0.65)',
                    fontWeight: isActive ? 700 : 500,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                    overflow: sidebarOpen ? 'hidden' : 'visible',
                    whiteSpace: 'nowrap',
                    position: 'relative'
                  }}
                >
                  <span style={{ fontSize: '1.1rem' }}>{tab.icon}</span>
                  {sidebarOpen && <span>{tab.label}</span>}
                </button>
              );
            })}

            {activeWorkspace === 'learner' && (
              <Link
                href="/bounties"
                title={!sidebarOpen ? 'Bounties Board' : undefined}
                data-tooltip="Bounties Board"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.8rem',
                  padding: '0.65rem 0.8rem',
                  borderRadius: 8,
                  color: '#FFB800',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  textDecoration: 'none',
                  width: '100%',
                  overflow: sidebarOpen ? 'hidden' : 'visible',
                  whiteSpace: 'nowrap',
                  position: 'relative'
                }}
              >
                <span style={{ fontSize: '1.05rem' }}><i className="fa-solid fa-bullseye" aria-hidden="true" /></span>
                {sidebarOpen && <span>Bounties Board</span>}
              </Link>
            )}


          </div>

          <div style={{ borderTop: '1px solid rgba(200,215,240,0.1)', paddingTop: '0.8rem' }}>
            <button
              onClick={handleLogout}
              title={!sidebarOpen ? 'Logout' : undefined}
              data-tooltip="Logout"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.8rem',
                padding: '0.65rem 0.8rem',
                borderRadius: 8,
                border: 'none',
                background: 'transparent',
                color: 'rgba(255,100,100,0.8)',
                fontSize: '0.8rem',
                cursor: 'pointer',
                width: '100%',
                textAlign: 'left',
                overflow: sidebarOpen ? 'hidden' : 'visible',
                position: 'relative'
              }}
            >
              <span>↩</span>
              {sidebarOpen && <span>Logout</span>}
            </button>
          </div>
        </aside>

        {/* MAIN BODY AREA */}
        <main className="dash-content" style={{ flex: 1, padding: '2rem', overflowX: 'hidden' }}>
          {activeWorkspace !== 'admin' && activeTab === 'classroom' && (
            <>
              {/* 2026 SOFIAN WRAPPED HERO BANNER */}
              <div className="wrapped-cta-banner">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '1.1rem', color: '#FF8A00' }}><i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true" /></span>
                    <strong style={{ fontSize: '0.98rem', color: 'var(--white)' }}>
                      Your 2026 Sofian Wrapped is Ready!
                    </strong>
                    <span style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: 'rgba(16, 185, 129, 0.16)',
                      color: '#10B981',
                      border: '1px solid rgba(16, 185, 129, 0.35)',
                    }}>
                      {userData?.wrapped_2026_unboxed ? '✓ +20 XP Unboxed' : '+20 XP Unbox Bonus'}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--muted)' }}>
                    Explore your 2026 Web3 Archetype, peak WAT hour, XP streaks, quiz accuracy &amp; 9:16 story share card.
                  </p>
                </div>
                <Link
                  href="/wrapped"
                  style={{
                    background: 'linear-gradient(135deg, #FF8A00, #FF5E00)',
                    color: '#FFFFFF',
                    padding: '10px 18px',
                    borderRadius: '10px',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                    boxShadow: '0 6px 18px rgba(255, 138, 0, 0.28)',
                  }}
                >
                  Unbox 2026 Wrapped →
                </Link>
              </div>

              {/* EMAIL VERIFICATION BANNER */}
              {userData && userData.email_verified !== true && !verifyBannerDismissed && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,138,0,0.12), rgba(20,40,255,0.08))',
                  border: '1px solid rgba(255,138,0,0.38)',
                  borderRadius: 12,
                  padding: '0.9rem 1.15rem',
                  marginBottom: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}>
                  <div style={{ flex: '1 1 260px', minWidth: 220 }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#FF8A00', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <i className="fa-solid fa-envelope-circle-check" aria-hidden="true" />
                      Verify Your Email Address
                    </div>
                    <p style={{ margin: '3px 0 0', fontSize: '0.76rem', color: 'var(--muted, #94a3b8)', lineHeight: 1.45 }}>
                      Confirm <strong style={{ color: 'var(--white, #fff)' }}>{userData?.email || currentUser?.email}</strong> to unlock full rewards and credit your referrer&apos;s <strong style={{ color: '#FF8A00' }}>+5 XP</strong> bonus.
                    </p>
                    {verifyFeedback && (
                      <div style={{
                        marginTop: '0.35rem',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        color: verifyFeedback.type === 'error' ? '#f87171' : '#34d399',
                      }}>
                        {verifyFeedback.text}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={async () => {
                        if (!currentUser) return;
                        setVerifyBusy(true);
                        setVerifyFeedback(null);
                        try {
                          await sendEmailVerification(currentUser);
                          setVerifyFeedback({ type: 'ok', text: 'Verification link sent! Check your inbox and spam folder.' });
                        } catch (err) {
                          setVerifyFeedback({ type: 'error', text: err?.code === 'auth/too-many-requests' ? 'Please wait a moment before requesting another email.' : (err?.message || 'Could not send email.') });
                        } finally {
                          setVerifyBusy(false);
                        }
                      }}
                      style={{
                        background: 'rgba(200,215,240,0.08)',
                        border: '1px solid rgba(200,215,240,0.25)',
                        color: 'var(--white, #fff)',
                        borderRadius: 8,
                        padding: '0.45rem 0.85rem',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: verifyBusy ? 'wait' : 'pointer',
                      }}
                    >
                      Resend Verification Email
                    </button>
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={async () => {
                        if (!currentUser) return;
                        setVerifyBusy(true);
                        setVerifyFeedback(null);
                        try {
                          await reload(currentUser);
                          if (!currentUser.emailVerified) {
                            setVerifyFeedback({ type: 'error', text: 'Email is not verified yet. Open the link in your inbox, then click Sync Now again.' });
                            return;
                          }
                          const token = await currentUser.getIdToken(true);
                          const res = await fetch('/api/auth/sync-verification', {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${token}` },
                          });
                          const data = await res.json().catch(() => ({}));
                          if (res.ok && data?.email_verified) {
                            setUserData((prev) => (prev ? { ...prev, email_verified: true } : prev));
                            setVerifyFeedback({ type: 'ok', text: 'Email verified and synced!' });
                          } else {
                            setVerifyFeedback({ type: 'error', text: data?.error || 'Could not sync verification status.' });
                          }
                        } catch (err) {
                          setVerifyFeedback({ type: 'error', text: err?.message || 'Sync failed. Please try again.' });
                        } finally {
                          setVerifyBusy(false);
                        }
                      }}
                      style={{
                        background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                        border: 'none',
                        color: '#fff',
                        borderRadius: 8,
                        padding: '0.45rem 0.85rem',
                        fontSize: '0.74rem',
                        fontWeight: 800,
                        cursor: verifyBusy ? 'wait' : 'pointer',
                      }}
                    >
                      {verifyBusy ? 'Checking…' : "I've Verified — Sync Now"}
                    </button>
                    <button
                      type="button"
                      aria-label="Dismiss verification reminder"
                      onClick={() => setVerifyBannerDismissed(true)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--muted, #94a3b8)',
                        cursor: 'pointer',
                        fontSize: '0.95rem',
                        padding: '0.2rem 0.35rem',
                      }}
                    >
                      <i className="fa-solid fa-xmark" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* WELCOME / HERO STRIP */}
              <div className="dash-hero-card" style={{
                background: 'linear-gradient(135deg, rgba(20,40,255,0.15), rgba(8,14,26,0.9))',
                border: '1px solid rgba(20,40,255,0.25)',
                borderRadius: 12,
                padding: '1.5rem',
                marginBottom: '2rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'stretch',
                flexWrap: 'wrap',
                gap: '1.5rem'
              }}>
                <div style={{
                  flex: '1 1 360px',
                  minWidth: 280,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between'
                }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#FF8A00', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      Sofian Potal
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                      <h1 style={{ fontSize: '1.45rem', fontWeight: 800, margin: 0 }}>
                        Welcome Back, <span style={{ color: '#FF8A00' }}>{fullName}</span>!
                      </h1>
                      {userData?.is_premium && <span style={{ background: 'linear-gradient(135deg, #FF8A00, #E07800)', padding: '0.2rem 0.6rem', borderRadius: 12, fontSize: '0.65rem', fontWeight: 700, color: '#fff' }}>Premium VIP</span>}
                      {userData?.account_type === 'protocol' && <span style={{ background: '#1428FF', padding: '0.2rem 0.6rem', borderRadius: 12, fontSize: '0.65rem', fontWeight: 700, color: '#fff' }}>Protocol Partner</span>}
                      {isNodeLead && <span style={{ background: '#10b981', padding: '0.2rem 0.6rem', borderRadius: 12, fontSize: '0.65rem', fontWeight: 700, color: '#fff' }}>Node Lead</span>}
                      <WinnerMultiplierBadge type="leaderboard" count={userData?.leaderboardWinsCount || userData?.leaderboard_wins_count || 0} size="sm" />
                      <WinnerMultiplierBadge type="bounty" count={userData?.bountyWinsCount || userData?.bounty_wins_count || 0} size="sm" />
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.6)', marginTop: '0.2rem' }}>
                      {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </div>

                    {/* Below Welcome Back: Sofian ID, Referral Code & Copy Link Button */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.85rem', flexWrap: 'wrap' }}>
                      <div style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        background: 'rgba(20,40,255,0.1)',
                        border: '1px solid rgba(20,40,255,0.25)',
                        borderRadius: 6,
                        padding: '0.35rem 0.65rem',
                        fontSize: '0.74rem'
                      }}>
                        <span style={{ color: 'rgba(200,215,240,0.65)' }}>Sofian ID:</span>
                        <strong style={{ color: 'var(--white, #fff)', fontFamily: 'monospace' }}>
                          {userData?.sofian_id || currentUser.uid.slice(0, 8).toUpperCase()}
                        </strong>
                        <button
                          type="button"
                          onClick={() => handleCopyText(userData?.sofian_id || currentUser.uid.slice(0, 8).toUpperCase(), 'Sofian ID')}
                          title="Copy Sofian ID"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.82rem', padding: '0 2px', lineHeight: 1, color: '#6b8cff' }}
                        >
                          <i className="fa-regular fa-copy" aria-hidden="true" />
                        </button>
                      </div>

                      {userData?.referral_code && (
                        <div style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          background: 'rgba(255,138,0,0.1)',
                          border: '1px solid rgba(255,138,0,0.25)',
                          borderRadius: 6,
                          padding: '0.35rem 0.65rem',
                          fontSize: '0.74rem'
                        }}>
                          <span style={{ color: 'rgba(200,215,240,0.65)' }}>Referral Code:</span>
                          <strong style={{ color: '#FFB800', fontFamily: 'monospace' }}>
                            {userData.referral_code}
                          </strong>
                          <button
                            type="button"
                            onClick={() => handleCopyText(userData.referral_code, 'Referral Code')}
                            title="Copy Referral Code"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.82rem', padding: '0 2px', lineHeight: 1, color: '#FFB800' }}
                          >
                            <i className="fa-regular fa-copy" aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      {userData?.referral_code && (
                        <button
                          type="button"
                          onClick={handleCopyRef}
                          style={{
                            background: '#1428FF',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 6,
                            padding: '0.38rem 0.85rem',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            boxShadow: '0 2px 10px rgba(20,40,255,0.3)'
                          }}
                        >
                          <i className="fa-solid fa-link" aria-hidden="true" /> {copyFeedback === 'Referral Link' ? '✓ Link Copied!' : 'Copy Link'}
                        </button>
                      )}

                      <Link
                        href={`/u/${userData?.username || userData?.referral_code || currentUser?.uid || 'builder'}`}
                        target="_blank"
                        style={{
                          background: 'rgba(0, 229, 255, 0.12)',
                          border: '1px solid #00E5FF',
                          color: '#00E5FF',
                          borderRadius: 6,
                          padding: '0.38rem 0.85rem',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <i className="fa-solid fa-globe" aria-hidden="true" /> View Web3 CV <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                      </Link>

                      {/* Quick Notifications Trigger */}
                      <button
                        type="button"
                        id="dashHeroNotifBtn"
                        onClick={() => {
                          const topNavBell = document.getElementById('navBellBtn');
                          if (topNavBell) {
                            topNavBell.click();
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          } else {
                            setShowNotifDropdown(!showNotifDropdown);
                          }
                        }}
                        style={{
                          background: unreadNotifsCount > 0 ? 'rgba(255,138,0,0.12)' : 'rgba(20,40,255,0.12)',
                          border: unreadNotifsCount > 0 ? '1px solid rgba(255,138,0,0.35)' : '1px solid rgba(20,40,255,0.3)',
                          color: unreadNotifsCount > 0 ? '#FF8A00' : '#6b8cff',
                          borderRadius: 6,
                          padding: '0.38rem 0.85rem',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          position: 'relative'
                        }}
                        title="View Notifications"
                      >
                        <span><i className="fa-solid fa-bell" aria-hidden="true" /></span>
                        <span>Notifications</span>
                        {unreadNotifsCount > 0 && (
                          <span style={{
                            background: '#FF3B3B',
                            color: '#fff',
                            borderRadius: 10,
                            padding: '0.1rem 0.45rem',
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            lineHeight: 1
                          }}>
                            {unreadNotifsCount}
                          </span>
                        )}
                      </button>
                    </div>

                    {/* Under Sofian ID line: Total Balance */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginTop: '0.9rem', flexWrap: 'wrap' }}>
                      <div style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                        background: 'rgba(0,200,100,0.08)',
                        border: '1px solid rgba(0,200,100,0.25)',
                        borderRadius: 8,
                        padding: '0.45rem 0.95rem',
                        fontSize: '0.78rem'
                      }}>
                        <span style={{ color: 'rgba(200,215,240,0.7)', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.7rem', letterSpacing: '0.04em' }}>
                          Total Balance:
                        </span>
                        <strong style={{ color: '#00c864', fontSize: '1.2rem', fontWeight: 800 }}>
                          ₦{walletBalance.toLocaleString('en-NG')}
                        </strong>
                      </div>

                      <button
                        type="button"
                        onClick={() => setActiveTab('wallet')}
                        style={{
                          background: 'rgba(200,215,240,0.06)',
                          border: '1px solid rgba(200,215,240,0.18)',
                          borderRadius: 8,
                          padding: '0.45rem 0.85rem',
                          color: 'rgba(200,215,240,0.85)',
                          fontSize: '0.74rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        <span><i className="fa-solid fa-wallet" aria-hidden="true" /></span> View Wallet <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Side: XP Claiming & Streak Card */}
                <div style={{ display: 'flex', alignItems: 'stretch', flex: '0 0 auto', maxWidth: '100%' }}>
                  <div className="dash-xp-claim-card" style={{
                    background: '#0D1526',
                    border: '1px solid rgba(20,40,255,0.22)',
                    borderRadius: 10,
                    padding: '0.95rem 1.05rem',
                    position: 'relative',
                    width: 390,
                    maxWidth: '100%',
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    height: '100%'
                  }}>
                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, #FF8A00, #FFB800)', borderTopLeftRadius: 10, borderTopRightRadius: 10 }}></div>

                    {/* Sub-row 1: Tier + Total XP (Left) & Claim Button (Right) */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.65rem' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: '#FF8A00', background: 'rgba(255,138,0,0.1)', padding: '0.15rem 0.45rem', borderRadius: 4, marginBottom: '0.25rem' }}>
                          <span>{currentTier?.icon || <i className="fa-solid fa-seedling" style={{ color: '#34d399' }} aria-hidden="true" />}</span>
                          <span>{(!currentTier?.name || currentTier?.name === 'Genesis Node') ? 'Genesis Scout' : currentTier?.name}</span>
                        </div>
                        <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--white, #fff)', lineHeight: 1, display: 'flex', alignItems: 'baseline', gap: '0.25rem' }}>
                          <span>{xpTotal.toLocaleString()}</span>
                          <span style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--muted, #94a3b8)', textTransform: 'uppercase' }}>XP</span>
                        </div>
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={handleDailyClaim}
                          disabled={claimedToday}
                          title={claimedToday ? 'Claimed today (WAT)' : 'Read Featured Blog + Quiz + 30s Ad to claim +2 XP'}
                          style={{
                            background: claimedToday ? 'rgba(0,200,100,0.15)' : 'linear-gradient(135deg, #FF8A00, #E07800)',
                            border: claimedToday ? '1px solid rgba(0,200,100,0.3)' : 'none',
                            color: claimedToday ? '#00c864' : '#fff',
                            borderRadius: 6,
                            padding: '0.45rem 0.85rem',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            cursor: claimedToday ? 'default' : 'pointer',
                            whiteSpace: 'nowrap',
                            boxShadow: claimedToday ? 'none' : '0 2px 10px rgba(255,138,0,0.3)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          {claimedToday ? <><i className="fa-solid fa-check" aria-hidden="true" /> CLAIMED</> : <><i className="fa-solid fa-bolt" aria-hidden="true" /> LEARN &amp; CLAIM +2 XP</>}
                        </button>
                      </div>
                    </div>
                    {!claimedToday && (
                      <div style={{ fontSize: '0.62rem', color: 'var(--muted, #94a3b8)', marginBottom: '0.5rem' }}>
                        Daily task: read featured brief (90s) + quiz + 30s rewarded ad
                      </div>
                    )}

                    {/* Sub-row 2: Progress to next tier & Streak Counter */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.85rem',
                      background: 'rgba(200,215,240,0.03)',
                      border: '1px solid rgba(200,215,240,0.08)',
                      borderRadius: 8,
                      padding: '0.5rem 0.65rem',
                      marginBottom: '0.65rem'
                    }}>
                      {/* Progress Bar */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', color: 'rgba(200,215,240,0.7)', marginBottom: 4 }}>
                          <span style={{ fontWeight: 600 }}>to {nextTier?.name || 'Validator'}</span>
                          <span style={{ fontWeight: 700, color: '#FF8A00' }}>
                            {nextTier ? Math.min(100, Math.max(0, Math.round(((xpTotal - currentTier.min) / (nextTier.min - currentTier.min)) * 100))) : 100}%
                          </span>
                        </div>
                        <div style={{ height: 5, background: 'rgba(200,215,240,0.12)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{
                            height: '100%',
                            background: 'linear-gradient(90deg, #1428FF, #6b8cff)',
                            borderRadius: 3,
                            width: `${nextTier ? Math.min(100, Math.max(0, Math.round(((xpTotal - currentTier.min) / (nextTier.min - currentTier.min)) * 100))) : 100}%`,
                            transition: 'width 0.8s ease'
                          }}></div>
                        </div>
                      </div>

                      {/* Streak Counter */}
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        borderLeft: '1px solid rgba(200,215,240,0.12)',
                        paddingLeft: '0.75rem',
                        flexShrink: 0
                      }} title="Daily Claim Streak">
                        <span style={{ fontSize: '1.05rem', color: '#FF8A00' }}><i className="fa-solid fa-fire" aria-hidden="true" /></span>
                        <div>
                          <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#FF8A00', lineHeight: 1 }}>{dailyStreak}</div>
                          <div style={{ fontSize: '0.5rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'rgba(200,215,240,0.65)' }}>STREAK</div>
                        </div>
                      </div>
                    </div>

                    {/* XP Streak Tiers */}
                    <div>
                      <div style={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(200,215,240,0.7)', marginBottom: '0.35rem' }}>
                        XP streak Tiers
                      </div>
                      <div className="dash-streak-tiers-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
                        <div style={{ background: 'rgba(200,215,240,0.04)', border: '1px solid rgba(200,215,240,0.12)', borderRadius: 6, padding: '0.4rem 0.25rem', textAlign: 'center' }}>
                          <div style={{ fontSize: '0.52rem', fontWeight: 700, textTransform: 'uppercase', color: 'rgba(200,215,240,0.6)' }}>DAY 1–6</div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--white, #fff)', lineHeight: 1.1, marginTop: 2 }}>+2 XP</div>
                          <div style={{ fontSize: '0.5rem', color: 'rgba(200,215,240,0.5)', marginTop: 2 }}>Daily base</div>
                        </div>
                        <div style={{ background: 'rgba(200,215,240,0.04)', border: '1px solid rgba(200,215,240,0.12)', borderRadius: 6, padding: '0.4rem 0.25rem', textAlign: 'center' }}>
                          <div style={{ fontSize: '0.52rem', fontWeight: 700, textTransform: 'uppercase', color: 'rgba(200,215,240,0.6)' }}>7-DAY</div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--white, #fff)', lineHeight: 1.1, marginTop: 2 }}>+12 XP</div>
                          <div style={{ fontSize: '0.5rem', color: '#FF8A00', marginTop: 2 }}>+10 bonus</div>
                        </div>
                        <div style={{ background: 'rgba(200,215,240,0.04)', border: '1px solid rgba(200,215,240,0.12)', borderRadius: 6, padding: '0.4rem 0.25rem', textAlign: 'center' }}>
                          <div style={{ fontSize: '0.52rem', fontWeight: 700, textTransform: 'uppercase', color: 'rgba(200,215,240,0.6)' }}>30-DAY</div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--white, #fff)', lineHeight: 1.1, marginTop: 2 }}>+27 XP</div>
                          <div style={{ fontSize: '0.5rem', color: '#FF8A00', marginTop: 2 }}>+25 bonus</div>
                        </div>
                        <div style={{ background: 'rgba(200,215,240,0.04)', border: '1px solid rgba(200,215,240,0.12)', borderRadius: 6, padding: '0.4rem 0.25rem', textAlign: 'center' }}>
                          <div style={{ fontSize: '0.52rem', fontWeight: 700, textTransform: 'uppercase', color: 'rgba(200,215,240,0.6)' }}>100-DAY</div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--white, #fff)', lineHeight: 1.1, marginTop: 2 }}>+52 XP</div>
                          <div style={{ fontSize: '0.5rem', color: '#FF8A00', marginTop: 2 }}>+50 bonus</div>
                        </div>
                      </div>
                    </div>

                    {/* Word of the Day Optional Bonus (+1 XP) */}
                    {todaysWord && (
                      <div style={{
                        marginTop: '0.7rem',
                        paddingTop: '0.65rem',
                        borderTop: '1px solid rgba(200,215,240,0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        flexWrap: 'wrap'
                      }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '0.58rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#6b8cff' }}>
                            Word of the Day &middot; Optional +1 XP
                          </div>
                          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--white, #fff)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {todaysWord.word}
                          </div>
                        </div>
                        <Link
                          href="/glossary"
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            padding: '0.32rem 0.65rem',
                            borderRadius: 6,
                            textDecoration: 'none',
                            background: wordClaimedToday ? 'rgba(0,200,100,0.12)' : 'rgba(20,40,255,0.16)',
                            border: wordClaimedToday ? '1px solid rgba(0,200,100,0.3)' : '1px solid rgba(20,40,255,0.35)',
                            color: wordClaimedToday ? '#00c864' : '#6b8cff',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {wordClaimedToday ? '✓ +1 XP Claimed' : 'Learn (+1 XP) →'}
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 💎 $100 PREMIUM MEMBERSHIP BANNER (Closable & appears daily) */}
              {!isPremium ? (
                !premiumBannerDismissed && (
                  <div className="dash-premium-banner" style={{
                    background: 'linear-gradient(135deg, rgba(255,138,0,0.12), rgba(20,40,255,0.12))',
                    border: '1px solid rgba(255,138,0,0.4)',
                    borderRadius: 12,
                    padding: '1.25rem 2.8rem 1.25rem 1.5rem',
                    marginBottom: '2rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem',
                    position: 'relative'
                  }}>
                    <button
                      type="button"
                      onClick={() => {
                        const todayStr = new Date().toISOString().slice(0, 10);
                        try { localStorage.setItem('sofe_premium_banner_dismissed_date', todayStr); } catch (e) {}
                        setPremiumBannerDismissed(true);
                      }}
                      title="Dismiss for today"
                      aria-label="Close premium banner"
                      style={{
                        position: 'absolute',
                        top: 10,
                        right: 12,
                        background: 'transparent',
                        border: 'none',
                        color: 'rgba(200,215,240,0.6)',
                        fontSize: '1.15rem',
                        cursor: 'pointer',
                        padding: '0.2rem 0.45rem',
                        borderRadius: 4,
                        lineHeight: 1
                      }}
                    >
                      ✕
                    </button>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.95rem', color: '#FFB800' }}>
                        <span><i className="fa-solid fa-gem" style={{ color: '#38bdf8' }} aria-hidden="true" /></span> Become a Sofe Node Premium Member ($100 One-time)
                      </div>
                      <p className="dash-premium-subtext" style={{ fontSize: '0.78rem', color: 'rgba(200,215,240,0.8)', marginTop: '0.3rem', maxWidth: 720, lineHeight: 1.6 }}>
                        Elevate your standing in the ecosystem. As a Premium Member, you receive market insight from our research team, a VIP badge, Premium WhatsApp community, Foundational Course Access and 10% affiliate commission. (Note: Foundation course completion is still required to earn referral commissions).
                      </p>
                    </div>
                    <Link
                      href="/payment-flow?tier=premium&amount=100"
                      style={{
                        background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                        color: '#fff',
                        padding: '0.6rem 1.4rem',
                        borderRadius: 8,
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        textDecoration: 'none'
                      }}
                    >
                      Upgrade to Premium ($100) →
                    </Link>
                  </div>
                )
              ) : (
            <div style={{
              background: 'linear-gradient(135deg, rgba(0,200,100,0.08), rgba(20,40,255,0.08))',
              border: '1px solid rgba(0,200,100,0.3)',
              borderRadius: 12,
              padding: '1rem 1.5rem',
              marginBottom: '2rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.5rem', color: '#38bdf8' }}><i className="fa-solid fa-gem" aria-hidden="true" /></span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#00c864' }}>
                    Active Sofe Node Premium Member
                  </div>
                  <div className="dash-premium-subtext" style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.7)' }}>
                    Your $100 VIP membership is active. Connect directly with administrators for executive group entry.
                  </div>
                </div>
              </div>
              <a
                href={VIP_ADMIN_WA}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  background: '#25D366',
                  color: '#000',
                  padding: '0.5rem 1.2rem',
                  borderRadius: 8,
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <i className="fa-brands fa-whatsapp" aria-hidden="true" /> Contact VIP Admin on WhatsApp
              </a>
            </div>
          )}
          </>
          )}

          {activeTab === 'admin-iframe' && (
            <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 85px)' }}>
              <div className="dash-admin-console-bar" style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'linear-gradient(135deg, rgba(20,40,255,0.25), #080E1A)',
                border: '1px solid rgba(20,40,255,0.3)',
                borderRadius: '8px 8px 0 0',
                padding: '0.6rem 1.2rem',
                flexShrink: 0
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span style={{ fontSize: '1.1rem', color: '#6b8cff' }}><i className="fa-solid fa-gear" aria-hidden="true" /></span>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--white, #fff)' }}>Admin Console Mode</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.6))' }}>• All Administrative Roles</span>
                </div>
                <button
                  onClick={() => handleSwitchWorkspace('learner')}
                  style={{
                    background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                    color: '#fff',
                    border: 'none',
                    padding: '0.45rem 1.1rem',
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 10px rgba(255,138,0,0.35)'
                  }}
                >
                  <i className="fa-solid fa-graduation-cap" aria-hidden="true" /> Return to User Dashboard <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </button>
              </div>
              <iframe
                src="/admin-dashboard-v2.html"
                style={{
                  width: '100%',
                  flex: 1,
                  border: 'none',
                  background: '#04080F',
                  borderRadius: '0 0 8px 8px',
                  overflow: 'hidden'
                }}
                title="Admin Console"
              />
            </div>
          )}

          {/* TAB 1: CLASSROOM (SOFE ACADEMY) */}
          {activeTab === 'classroom' && (
            <section>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>My Enrolled Courses</h2>
                <Link href="/courses" style={{ fontSize: '0.76rem', color: '#FF8A00', textDecoration: 'none' }}>
                  Browse All Courses →
                </Link>
              </div>

              {enrolments.length === 0 ? (
                <div style={{
                  background: '#0D1526',
                  border: '1px solid rgba(20,40,255,0.18)',
                  borderRadius: 10,
                  padding: '2.5rem',
                  textAlign: 'center'
                }}>
                  <div style={{ fontSize: '2rem', marginBottom: '0.8rem', color: '#34d399' }}><i className="fa-solid fa-seedling" aria-hidden="true" /></div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Ready to begin your Web3 journey?</h3>
                  <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.8rem', maxWidth: 500, margin: '0.5rem auto 1.5rem' }}>
                    Enroll in the free Blockchain & Cryptocurrency Foundation course to unlock tracks, bounties, and affiliate commissions.
                  </p>
                  <Link
                    href="/course-view?course=foundation"
                    style={{
                      background: '#1428FF',
                      color: '#fff',
                      padding: '0.65rem 1.6rem',
                      borderRadius: 6,
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      textDecoration: 'none'
                    }}
                  >
                    Start Foundation Course (Free) →
                  </Link>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                  {enrolments.map((enrol) => {
                    const cid = enrol.course_id || 'foundation';
                    const c = coursesData[cid] || {};
                    const title = c.title || (cid === 'foundation' ? 'Blockchain & Cryptocurrency Foundation' : cid.toUpperCase());
                    const pct = enrol.progress_pct || 0;
                    const isDone = !!enrol.completed_at;
                    const deadlineInfo = getEnrolmentDeadlineInfo(enrol, c, nowTickMs);
                    const matchedVoucher = tuitionVouchers.find(
                      (v) => v.id === enrol.tuition_voucher_id || v.source_course_id === cid
                    );
                    const vStatus = matchedVoucher ? getVoucherStatusInfo(matchedVoucher, nowTickMs) : null;

                    return (
                      <div
                        key={enrol.id}
                        className="dash-card dash-table-card"
                        style={{
                          background: '#0D1526',
                          border: '1px solid rgba(20,40,255,0.2)',
                          borderRadius: 10,
                          padding: '1.25rem',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between'
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '0.5rem' }}>
                            <span style={{
                              background: 'rgba(20,40,255,0.15)',
                              color: '#6b8cff',
                              padding: '0.2rem 0.5rem',
                              borderRadius: 4,
                              fontSize: '0.64rem',
                              fontWeight: 700
                            }}>
                              {cid === 'foundation' ? '★ Foundation' : '◆ Career Track'} • {deadlineInfo.durationLabel}
                            </span>
                            {isDone && <span style={{ color: '#00c864', fontSize: '0.7rem', fontWeight: 700 }}>✓ Completed</span>}
                          </div>
                          <h3 style={{ fontSize: '0.98rem', fontWeight: 700, margin: '0.4rem 0' }}>{title}</h3>
                          <p className="dash-course-desc" style={{ color: 'rgba(200,215,240,0.65)', fontSize: '0.74rem', marginBottom: '0.75rem' }}>
                            {c.description ? c.description.slice(0, 90) + '...' : 'Comprehensive training curriculum.'}
                          </p>

                          {/* Dynamic Course-Duration Completion & 7-Day Voucher Countdown */}
                          {!isDone && deadlineInfo.isWindowOpen && (
                            <div style={{
                              marginBottom: '0.8rem',
                              padding: '0.55rem 0.7rem',
                              borderRadius: 8,
                              background: 'rgba(255,138,0,0.1)',
                              border: '1px solid rgba(255,138,0,0.32)',
                              fontSize: '0.72rem',
                              color: 'var(--orange, #FF8A00)',
                              fontWeight: 600,
                              lineHeight: 1.4
                            }}>
                              ⏱️ <strong>{deadlineInfo.countdownText}</strong> to finish on time &amp; unlock a <strong>10% Tuition Voucher</strong> for another course
                            </div>
                          )}
                          {!isDone && deadlineInfo.isWindowMissed && (
                            <div style={{
                              marginBottom: '0.8rem',
                              padding: '0.5rem 0.7rem',
                              borderRadius: 8,
                              background: 'var(--blue-dim, rgba(148,163,184,0.1))',
                              border: '1px solid var(--border, rgba(148,163,184,0.2))',
                              fontSize: '0.7rem',
                              color: 'var(--muted, rgba(200,215,240,0.65))'
                            }}>
                              <i className="fa-solid fa-hourglass-end" aria-hidden="true" /> {deadlineInfo.durationLabel} on-time bonus window closed — you still have full lifetime learning access.
                            </div>
                          )}
                          {isDone && matchedVoucher && vStatus && (
                            <div style={{
                              marginBottom: '0.8rem',
                              padding: '0.6rem 0.75rem',
                              borderRadius: 8,
                              background: vStatus.isActive ? 'rgba(16,185,129,0.12)' : 'var(--blue-dim, rgba(148,163,184,0.08))',
                              border: vStatus.isActive ? '1px solid rgba(16,185,129,0.38)' : '1px solid var(--border, rgba(148,163,184,0.22))',
                              fontSize: '0.72rem',
                              lineHeight: 1.45
                            }}>
                              <div style={{ fontWeight: 700, color: vStatus.isActive ? '#10b981' : 'var(--muted, #94a3b8)' }}>
                                {vStatus.isActive
                                  ? <><i className="fa-solid fa-graduation-cap" aria-hidden="true" /> 10% Tuition Voucher Unlocked ({matchedVoucher.code})</>
                                  : vStatus.isUsed
                                    ? `✓ 10% Tuition Voucher Redeemed (${matchedVoucher.code})`
                                    : <><i className="fa-solid fa-hourglass-end" aria-hidden="true" /> 10% Tuition Voucher Expired ({matchedVoucher.code})</>}
                              </div>
                              {vStatus.isActive && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.25rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                                  <span style={{ color: '#FF8A00', fontWeight: 700 }}>
                                    <i className="fa-solid fa-hourglass-half" aria-hidden="true" /> Expires in {vStatus.countdownText} · Next course only
                                  </span>
                                  <Link href="/courses" style={{ color: '#10b981', fontWeight: 700, textDecoration: 'underline' }}>
                                    Use 10% Off →
                                  </Link>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="dash-card-progress" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', marginBottom: '0.3rem' }}>
                            <span>Progress</span>
                            <strong>{pct}%</strong>
                          </div>
                          <div style={{ background: 'rgba(200,215,240,0.1)', height: 6, borderRadius: 3, overflow: 'hidden', marginBottom: '1rem' }}>
                            <div style={{ background: '#FF8A00', height: '100%', width: `${pct}%` }}></div>
                          </div>
                          <Link
                            href={`/course-view?course=${cid}`}
                            className="dash-continue-btn"
                            style={{
                              display: 'block',
                              textAlign: 'center',
                              background: 'rgba(20,40,255,0.15)',
                              border: '1px solid #1428FF',
                              color: '#fff',
                              borderRadius: 6,
                              padding: '0.5rem',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              textDecoration: 'none'
                            }}
                          >
                            {isDone ? 'Review Course →' : pct > 0 ? 'Continue Learning →' : 'Start Course →'}
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: MY BUSINESS (REFERRALS & COMMISSIONS) */}
          {activeTab === 'business' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Affiliate & Ambassador Business</h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem', marginTop: '0.2rem' }}>
                  Earn up to 10% direct commission on career course enrollments, plus 5% indirect commissions from your referral network.
                </p>
              </div>

              {/* Active 30-Day Leaderboard Boost Banner */}
              {effectiveAffiliate.isBoostActive && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(255,138,0,0.18) 0%, rgba(20,40,255,0.15) 100%)',
                  border: '1.5px solid rgba(255,138,0,0.5)',
                  borderRadius: 10,
                  padding: '1rem 1.25rem',
                  marginBottom: '1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  boxShadow: '0 4px 20px rgba(255,138,0,0.15)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                    <span style={{ fontSize: '1.6rem', color: '#FF8A00' }}><i className="fa-solid fa-fire" aria-hidden="true" /></span>
                    <div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#FFB800' }}>
                        Top 3 Leaderboard Boost Active: {effectiveAffiliate.ratePercent}% Direct {effectiveAffiliate.indirectRatePercent > 0 ? '+ 5% Indirect ' : ''}Affiliate Commission
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.75)', marginTop: '0.2rem' }}>
                        Your Top 3 leaderboard season placement elevated your status from {effectiveAffiliate.baseTierName} to {effectiveAffiliate.tierName}! (Expires in {effectiveAffiliate.daysRemaining} days)
                      </div>
                    </div>
                  </div>
                  <span style={{
                    background: 'rgba(255,138,0,0.25)',
                    border: '1px solid #FF8A00',
                    color: '#FFB800',
                    padding: '0.35rem 0.8rem',
                    borderRadius: 20,
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em'
                  }}>
                    <i className="fa-solid fa-bolt" aria-hidden="true" /> {effectiveAffiliate.daysRemaining} DAYS REMAINING
                  </span>
                </div>
              )}

              {/* Foundation Qualification Requirement Notice */}
              {!foundationDone && (
                <div style={{
                  background: 'rgba(255,138,0,0.08)',
                  border: '1px solid rgba(255,138,0,0.3)',
                  borderRadius: 8,
                  padding: '0.9rem 1.2rem',
                  marginBottom: '1.5rem',
                  fontSize: '0.76rem',
                  color: '#FFB800'
                }}>
                  <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> <strong>Validation Required:</strong> You must complete the Foundation Course to unlock commission payouts.
                  Your referrals will be tracked, but earnings will only activate once your account is validated.
                </div>
              )}

              {/* Referral Link Quick Copy Box */}
              <div style={{
                background: '#0D1526',
                border: '1px solid rgba(20,40,255,0.25)',
                borderRadius: 10,
                padding: '1.25rem',
                marginBottom: '1.5rem'
              }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'rgba(200,215,240,0.7)', marginBottom: '0.5rem' }}>
                  YOUR UNIQUE REFERRAL LINK
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    readOnly
                    value={typeof window !== 'undefined' ? `${window.location.origin}/signup?ref=${userData?.referral_code || ''}` : ''}
                    style={{
                      flex: 1,
                      minWidth: 260,
                      background: 'rgba(8,14,26,0.8)',
                      border: '1px solid rgba(20,40,255,0.2)',
                      borderRadius: 6,
                      padding: '0.6rem 0.8rem',
                      color: '#fff',
                      fontSize: '0.8rem'
                    }}
                  />
                  <button
                    onClick={handleCopyRef}
                    style={{
                      background: '#1428FF',
                      border: 'none',
                      color: '#fff',
                      borderRadius: 6,
                      padding: '0.6rem 1.4rem',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {copyFeedback ? '✓ Copied!' : 'Copy Link'}
                  </button>
                </div>
              </div>

              {/* 4-Stat Metric Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
                <div className="dash-card affiliate-stat-card" style={{ background: '#0D1526', border: '1px solid rgba(200,215,240,0.1)', borderRadius: 8, padding: '1rem' }}>
                  <div className="affiliate-stat-label" style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)' }}>Total Signups</div>
                  <div className="affiliate-stat-val" style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '0.3rem' }}>{totalSignups}</div>
                  <div className="affiliate-stat-sub" style={{ fontSize: '0.64rem', color: 'rgba(200,215,240,0.5)', marginTop: '0.2rem' }}>
                    {verifiedRefs} email verified
                  </div>
                </div>

                <div className="dash-card affiliate-stat-card" style={{ background: '#0D1526', border: '1px solid rgba(200,215,240,0.1)', borderRadius: 8, padding: '1rem' }}>
                  <div className="affiliate-stat-label" style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)' }}>Validated (Foundation Done)</div>
                  <div className="affiliate-stat-val" style={{ fontSize: '1.4rem', fontWeight: 800, color: '#10b981', marginTop: '0.3rem' }}>{validatedRefs}</div>
                  <div className="affiliate-stat-sub" style={{ fontSize: '0.64rem', color: 'rgba(200,215,240,0.5)', marginTop: '0.2rem' }}>
                    Eligible for commissions
                  </div>
                </div>

                <div className="dash-card affiliate-stat-card" style={{ background: '#0D1526', border: '1px solid rgba(200,215,240,0.1)', borderRadius: 8, padding: '1rem' }}>
                  <div className="affiliate-stat-label" style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)' }}>Total Commissions Earned</div>
                  <div className="affiliate-stat-val" style={{ fontSize: '1.4rem', fontWeight: 800, color: '#FF8A00', marginTop: '0.3rem' }}>
                    ₦{totalEarned.toLocaleString('en-NG')}
                  </div>
                </div>

                <div className="dash-card affiliate-stat-card" style={{ background: '#0D1526', border: '1px solid rgba(200,215,240,0.1)', borderRadius: 8, padding: '1rem' }}>
                  <div className="affiliate-stat-label" style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)' }}>Unpaid Commissions</div>
                  <div className="affiliate-stat-val" style={{ fontSize: '1.4rem', fontWeight: 800, color: '#6b8cff', marginTop: '0.3rem' }}>
                    ₦{unpaidCommissions.toLocaleString('en-NG')}
                  </div>
                </div>
              </div>

              {/* ── AFFILIATE LEVELS (from design) ── */}
              <div style={{ marginBottom: '2rem' }}>
                <h3 className="affiliate-section-heading" style={{
                  fontSize: '0.85rem',
                  fontWeight: 800,
                  marginBottom: '1rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em'
                }}>
                  Affiliate Levels
                </h3>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: '1.25rem'
                }}>
                  {/* Level 1: Newbie */}
                  <div className={`dash-card affiliate-tier-card ${effectiveAffiliate.tier === 'LEVEL_1' ? 'active' : ''}`} style={{
                    background: effectiveAffiliate.tier === 'LEVEL_1'
                      ? 'linear-gradient(135deg, rgba(255,138,0,0.08), rgba(20,40,255,0.05))'
                      : '#0D1526',
                    border: effectiveAffiliate.tier === 'LEVEL_1'
                      ? '2px solid #FF8A00'
                      : '1px solid rgba(200,215,240,0.15)',
                    borderRadius: 12,
                    padding: '1.5rem',
                    position: 'relative',
                    boxShadow: effectiveAffiliate.tier === 'LEVEL_1' ? '0 4px 20px rgba(255,138,0,0.15)' : 'none'
                  }}>
                    {effectiveAffiliate.tier === 'LEVEL_1' && (
                      <span style={{
                        position: 'absolute',
                        top: '1rem',
                        right: '1rem',
                        background: 'rgba(0,200,100,0.15)',
                        border: '1px solid rgba(0,200,100,0.3)',
                        color: '#00c864',
                        padding: '0.2rem 0.6rem',
                        borderRadius: 4,
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        letterSpacing: '0.04em'
                      }}>
                        ✓ Active
                      </span>
                    )}
                    <div className="affiliate-tier-title" style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.6rem' }}>
                      ⭐ Level 1 — Newbie
                    </div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#FF8A00', lineHeight: 1 }}>
                      5%
                    </div>
                    <div className="affiliate-tier-sub" style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.25rem', marginBottom: '1rem' }}>
                      Direct referral
                    </div>
                    <p className="affiliate-tier-desc" style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.8)', lineHeight: 1.6 }}>
                      Everyone starts here. You earn 5% commission on every successful referral — but you must complete the Foundation Course to receive payouts.
                    </p>
                  </div>

                  {/* Level 2: Affiliate */}
                  <div className={`dash-card affiliate-tier-card ${effectiveAffiliate.tier === 'LEVEL_2' ? 'active' : ''}`} style={{
                    background: effectiveAffiliate.tier === 'LEVEL_2'
                      ? 'linear-gradient(135deg, rgba(255,138,0,0.12), rgba(20,40,255,0.08))'
                      : '#0D1526',
                    border: effectiveAffiliate.tier === 'LEVEL_2'
                      ? '2px solid #FF8A00'
                      : '1px solid rgba(200,215,240,0.15)',
                    borderRadius: 12,
                    padding: '1.5rem',
                    position: 'relative',
                    opacity: (effectiveAffiliate.tier === 'LEVEL_2' || effectiveAffiliate.tier === 'LEVEL_3') ? 1 : 0.85,
                    boxShadow: effectiveAffiliate.tier === 'LEVEL_2' ? '0 4px 24px rgba(255,138,0,0.2)' : 'none'
                  }}>
                    <span style={{
                      position: 'absolute',
                      top: '1rem',
                      right: '1rem',
                      background: effectiveAffiliate.tier === 'LEVEL_2'
                        ? (effectiveAffiliate.isBoostActive ? 'rgba(255,138,0,0.2)' : 'rgba(0,200,100,0.15)')
                        : effectiveAffiliate.tier === 'LEVEL_3' ? 'rgba(0,200,100,0.12)' : 'rgba(200,215,240,0.08)',
                      border: effectiveAffiliate.tier === 'LEVEL_2'
                        ? (effectiveAffiliate.isBoostActive ? '1px solid #FF8A00' : '1px solid rgba(0,200,100,0.3)')
                        : '1px solid rgba(200,215,240,0.15)',
                      color: effectiveAffiliate.tier === 'LEVEL_2'
                        ? (effectiveAffiliate.isBoostActive ? '#FFB800' : '#00c864')
                        : effectiveAffiliate.tier === 'LEVEL_3' ? '#00c864' : 'rgba(200,215,240,0.6)',
                      padding: '0.25rem 0.65rem',
                      borderRadius: 4,
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      letterSpacing: '0.04em'
                    }}>
                      {effectiveAffiliate.tier === 'LEVEL_2'
                        ? (effectiveAffiliate.isBoostActive ? <><i className="fa-solid fa-fire" aria-hidden="true" /> Active ({effectiveAffiliate.daysRemaining}d left)</> : '✓ Active')
                        : effectiveAffiliate.tier === 'LEVEL_3' ? '✓ Achieved' : <><i className="fa-solid fa-lock" aria-hidden="true" /> Locked</>}
                    </span>
                    <div className="affiliate-tier-title" style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.6rem' }}>
                      <i className="fa-solid fa-bullseye" style={{ color: '#FF8A00' }} aria-hidden="true" /> Level 2 — Affiliate
                    </div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#FF8A00', lineHeight: 1 }}>
                      10%
                    </div>
                    <div className="affiliate-tier-sub" style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.25rem', marginBottom: '1rem' }}>
                      Direct referral
                    </div>
                    <p className="affiliate-tier-desc" style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.8)', lineHeight: 1.6 }}>
                      Refer 10 people who complete the Foundation Course and enrol in at least one Career Track course, or upgrade to Premium Membership. Commission rate doubles automatically once the milestone is reached. ({qualifiedCount}/10 qualified)
                    </p>
                  </div>

                  {/* Level 3: Ambassador */}
                  <div className={`dash-card affiliate-tier-card ${effectiveAffiliate.tier === 'LEVEL_3' ? 'active' : ''}`} style={{
                    background: effectiveAffiliate.tier === 'LEVEL_3'
                      ? 'linear-gradient(135deg, rgba(255,138,0,0.14), rgba(20,40,255,0.1))'
                      : '#0D1526',
                    border: effectiveAffiliate.tier === 'LEVEL_3'
                      ? '2px solid #FF8A00'
                      : '1px solid rgba(200,215,240,0.15)',
                    borderRadius: 12,
                    padding: '1.5rem',
                    position: 'relative',
                    opacity: effectiveAffiliate.tier === 'LEVEL_3' ? 1 : 0.8,
                    boxShadow: effectiveAffiliate.tier === 'LEVEL_3' ? '0 4px 24px rgba(255,138,0,0.25)' : 'none'
                  }}>
                    <span style={{
                      position: 'absolute',
                      top: '1rem',
                      right: '1rem',
                      background: effectiveAffiliate.tier === 'LEVEL_3'
                        ? (effectiveAffiliate.isBoostActive ? 'rgba(255,138,0,0.2)' : 'rgba(0,200,100,0.15)')
                        : 'rgba(200,215,240,0.08)',
                      border: effectiveAffiliate.tier === 'LEVEL_3'
                        ? (effectiveAffiliate.isBoostActive ? '1px solid #FF8A00' : '1px solid rgba(0,200,100,0.3)')
                        : '1px solid rgba(200,215,240,0.15)',
                      color: effectiveAffiliate.tier === 'LEVEL_3'
                        ? (effectiveAffiliate.isBoostActive ? '#FFB800' : '#00c864')
                        : 'rgba(200,215,240,0.6)',
                      padding: '0.25rem 0.65rem',
                      borderRadius: 4,
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      letterSpacing: '0.04em'
                    }}>
                      {effectiveAffiliate.tier === 'LEVEL_3'
                        ? (effectiveAffiliate.isBoostActive ? <><i className="fa-solid fa-fire" aria-hidden="true" /> Active ({effectiveAffiliate.daysRemaining}d left)</> : '✓ Active')
                        : <><i className="fa-solid fa-lock" aria-hidden="true" /> Locked</>}
                    </span>
                    <div className="affiliate-tier-title" style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.6rem' }}>
                      <i className="fa-solid fa-trophy" style={{ color: '#FFB800' }} aria-hidden="true" /> Level 3 — Ambassador
                    </div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#FF8A00', lineHeight: 1 }}>
                      10% + 5%
                    </div>
                    <div className="affiliate-tier-sub" style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.25rem', marginBottom: '1rem' }}>
                      Direct + indirect
                    </div>
                    <p className="affiliate-tier-desc" style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.8)', lineHeight: 1.6 }}>
                      For exceptional Sofians, Node Heads, and long-term contributors. By invitation only — activated by the Sofe Node team. Earn 10% on direct referrals and 5% on indirect (your referrals' referrals).
                    </p>
                  </div>
                </div>
              </div>

              {/* Commission Structure Explanation */}
              <div className="dash-card affiliate-info-card" style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.18)', borderRadius: 10, padding: '1.25rem' }}>
                <h3 className="affiliate-info-heading" style={{ fontSize: '0.92rem', fontWeight: 700, marginBottom: '0.8rem' }}>How 3-Tier Commissions Work</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', fontSize: '0.76rem', color: 'rgba(200,215,240,0.8)' }}>
                  <div className="affiliate-info-box" style={{ padding: '0.8rem', background: 'rgba(20,40,255,0.06)', borderRadius: 6, border: '1px solid rgba(20,40,255,0.15)' }}>
                    <strong className="affiliate-info-title"><i className="fa-solid fa-star" style={{ color: '#6b8cff' }} aria-hidden="true" /> Level 1: Newbie (5%)</strong>
                    <p style={{ marginTop: '0.3rem' }}>
                      Earn 5% direct commission on career track enrolments. Complete the Foundation Course to unlock immediate commission payouts.
                    </p>
                  </div>
                  <div className="affiliate-info-box" style={{ padding: '0.8rem', background: 'rgba(255,138,0,0.06)', borderRadius: 6, border: '1px solid rgba(255,138,0,0.15)' }}>
                    <strong className="affiliate-info-title"><i className="fa-solid fa-bullseye" style={{ color: '#FF8A00' }} aria-hidden="true" /> Level 2: Affiliate (10%)</strong>
                    <p style={{ marginTop: '0.3rem' }}>
                      Earn 10% direct commission once you reach 10 qualified referrals (completed Foundation + enrolled in Career Track) or upgrade to VIP Premium.
                    </p>
                  </div>
                  <div className="affiliate-info-box" style={{ padding: '0.8rem', background: 'rgba(16,185,129,0.06)', borderRadius: 6, border: '1px solid rgba(16,185,129,0.15)' }}>
                    <strong className="affiliate-info-title"><i className="fa-solid fa-trophy" style={{ color: '#10b981' }} aria-hidden="true" /> Level 3: Ambassador (10% + 5%)</strong>
                    <p style={{ marginTop: '0.3rem' }}>
                      Earn 10% on direct referrals plus a 5% network override on indirect referrals (your referrals' referrals). By invitation only.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: WALLET */}
          {activeTab === 'wallet' && (
            <section>
              {/* 3-Stat Financial Summary (Total Earned, Total Paid, Available to Claim) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="dash-card" style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 12, padding: '1.25rem' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.65))', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>
                    Total Earned (Settled)
                  </div>
                  <div style={{ fontSize: '1.7rem', fontWeight: 800, color: 'var(--white, #fff)', marginTop: '0.3rem' }}>
                    ₦{totalEarned.toLocaleString('en-NG')}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.55))', marginTop: '0.25rem' }}>
                    All leaderboard, bounty &amp; referral rewards
                  </div>
                </div>

                <div className="dash-card" style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(16,185,129,0.28)', borderRadius: 12, padding: '1.25rem' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.65))', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>
                    Total Paid
                  </div>
                  <div style={{ fontSize: '1.7rem', fontWeight: 800, color: '#10b981', marginTop: '0.3rem' }}>
                    ₦{totalPaid.toLocaleString('en-NG')}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.55))', marginTop: '0.25rem' }}>
                    Disbursed to your bank / wallet
                  </div>
                </div>

                <div className="dash-card dash-wallet-available-card" style={{ background: 'linear-gradient(135deg, rgba(20,40,255,0.2), #0D1526)', border: '1px solid rgba(255,138,0,0.4)', borderRadius: 12, padding: '1.25rem' }}>
                  <div style={{ fontSize: '0.7rem', color: '#FF8A00', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>
                    Available to Claim
                  </div>
                  <div style={{ fontSize: '1.7rem', fontWeight: 800, color: 'var(--white, #fff)', marginTop: '0.3rem' }}>
                    ₦{availableToClaim.toLocaleString('en-NG')}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: pendingPayoutAmt > 0 ? '#D97706' : 'var(--muted, rgba(200,215,240,0.6))', marginTop: '0.25rem', fontWeight: pendingPayoutAmt > 0 ? 600 : 400 }}>
                    {pendingPayoutAmt > 0 ? `⏳ ₦${pendingPayoutAmt.toLocaleString('en-NG')} pending payout` : `Min withdrawal: ₦${minWithdrawal.toLocaleString('en-NG')}`}
                  </div>
                </div>
              </div>

              {/* Referral Tuition Milestones (3 verified -> ₦5,000 · 10 verified -> 50% OFF Career Track) */}
              {(() => {
                const verifiedRefCount = referrals.filter((r) => r.email_verified === true || r.emailVerified === true || r.verified === true || r.status === 'verified' || r.foundation_complete === true).length;
                const m3Claimed = tuitionVouchers.some((v) => v.source_type === 'referral_milestone' && Number(v.source_milestone) === 3);
                const m10Claimed = tuitionVouchers.some((v) => v.source_type === 'referral_milestone' && Number(v.source_milestone) === 10);
                return (
                  <div className="dash-card" style={{
                    background: 'var(--panel, #0D1526)',
                    border: '1px solid rgba(91,140,255,0.3)',
                    borderRadius: 12,
                    padding: '1.15rem 1.35rem',
                    marginBottom: '1.1rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--white, #fff)' }}>
                          <i className="fa-solid fa-gift" style={{ color: '#FF8A00' }} aria-hidden="true" /> Referral Tuition Milestones
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--muted, rgba(200,215,240,0.68))' }}>
                          Earn non-withdrawable Career Track tuition credits as your referrals verify their email.
                        </div>
                      </div>
                      <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#5B8CFF' }}>
                        {verifiedRefCount} Verified Referral{verifiedRefCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.8rem' }}>
                      {[
                        { target: 3, reward: '₦5,000 Tuition Credit', claimed: m3Claimed },
                        { target: 10, reward: '50% OFF Career Track', claimed: m10Claimed },
                      ].map((m) => {
                        const pct = Math.min(100, Math.round((verifiedRefCount / m.target) * 100));
                        const unlocked = verifiedRefCount >= m.target;
                        return (
                          <div key={m.target} style={{ padding: '0.8rem 0.95rem', borderRadius: 10, background: 'var(--deep, #080E1A)', border: '1px solid var(--border, rgba(200,215,240,0.14))' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                              <strong style={{ fontSize: '0.8rem', color: 'var(--white, #fff)' }}>{m.target} Verified → {m.reward}</strong>
                              <span style={{ fontSize: '0.68rem', color: unlocked ? '#10b981' : 'var(--muted, #94a3b8)', fontWeight: 700 }}>{Math.min(verifiedRefCount, m.target)}/{m.target}</span>
                            </div>
                            <div style={{ height: 6, borderRadius: 99, background: 'rgba(200,215,240,0.12)', overflow: 'hidden', marginBottom: '0.55rem' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: unlocked ? '#10b981' : '#5B8CFF', transition: 'width 0.3s ease' }} />
                            </div>
                            {m.claimed ? (
                              <span style={{ fontSize: '0.7rem', color: '#10b981', fontWeight: 700 }}>✓ Claimed — see voucher below</span>
                            ) : (
                              <button
                                type="button"
                                disabled={!unlocked || claimingMilestone === m.target}
                                onClick={() => handleClaimReferralMilestone(m.target)}
                                style={{
                                  width: '100%',
                                  padding: '0.38rem 0.7rem',
                                  borderRadius: 7,
                                  border: 'none',
                                  background: unlocked ? '#10b981' : 'rgba(200,215,240,0.1)',
                                  color: unlocked ? '#03150d' : 'var(--muted, #94a3b8)',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: unlocked ? 'pointer' : 'not-allowed'
                                }}
                              >
                                {claimingMilestone === m.target ? 'Claiming…' : unlocked ? `Claim ${m.reward}` : `${m.target - verifiedRefCount} more to unlock`}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {milestoneFeedback && (
                      <div style={{ marginTop: '0.6rem', fontSize: '0.74rem', fontWeight: 600, color: milestoneFeedback.startsWith('✓') ? '#10b981' : '#FF8A00' }}>
                        {milestoneFeedback}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Non-Withdrawable Tuition Credit Vouchers Section */}
              <div className="dash-card" style={{
                background: 'var(--panel, #0D1526)',
                border: '1px solid rgba(16,185,129,0.32)',
                borderRadius: 12,
                padding: '1.15rem 1.35rem',
                marginBottom: '1.25rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: tuitionVouchers.length > 0 ? '0.85rem' : '0.35rem' }}>
                  <div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--white, #fff)', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <span><i className="fa-solid fa-graduation-cap" style={{ color: '#FF8A00' }} aria-hidden="true" /> Tuition Credit Vouchers</span>
                      <span style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        padding: '0.15rem 0.5rem',
                        borderRadius: 999,
                        background: 'rgba(255,138,0,0.14)',
                        color: '#FF8A00',
                        border: '1px solid rgba(255,138,0,0.35)'
                      }}>
                        NON-WITHDRAWABLE • ENROL IN ANOTHER COURSE ONLY
                      </span>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted, rgba(200,215,240,0.68))', marginTop: '0.2rem' }}>
                      Earned from on-time course completions (10% · 7 days) or referral milestones (₦5,000 / 50% · 30 days).
                    </div>
                  </div>
                  <Link
                    href="/courses"
                    style={{
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      color: '#10b981',
                      textDecoration: 'none',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    Browse Courses →
                  </Link>
                </div>

                {tuitionVouchers.length === 0 ? (
                  <div style={{ fontSize: '0.75rem', color: 'var(--muted, rgba(200,215,240,0.6))' }}>
                    No tuition vouchers yet — finish an enrolled course before its duration countdown ends to unlock 10% off your next course!
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '0.8rem' }}>
                    {tuitionVouchers.map((v) => {
                      const vInfo = getVoucherStatusInfo(v, nowTickMs);
                      const vMeta = getVoucherDiscountMeta(v);
                      return (
                        <div
                          key={v.id}
                          style={{
                            padding: '0.85rem 1rem',
                            borderRadius: 10,
                            background: vInfo.isActive ? 'rgba(16,185,129,0.1)' : 'var(--deep, #080E1A)',
                            border: vInfo.isActive ? '1px solid rgba(16,185,129,0.4)' : '1px solid var(--border, rgba(200,215,240,0.15))',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: '0.5rem'
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                              <strong style={{ fontSize: '0.96rem', color: vInfo.isActive ? '#10b981' : 'var(--muted, #94a3b8)' }}>
                                {vMeta.label} Tuition
                              </strong>
                              <span style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '0.15rem 0.45rem',
                                borderRadius: 6,
                                background: vInfo.isActive ? 'rgba(255,138,0,0.15)' : 'rgba(148,163,184,0.12)',
                                color: vInfo.isActive ? '#FF8A00' : 'var(--muted, #94a3b8)'
                              }}>
                                {vInfo.isActive ? <><i className="fa-solid fa-hourglass-half" aria-hidden="true" /> {vInfo.countdownText}</> : vInfo.isUsed ? '✓ Used' : <><i className="fa-solid fa-hourglass-end" aria-hidden="true" /> Expired</>}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.73rem', color: 'var(--white, #fff)', marginTop: '0.25rem', fontWeight: 600 }}>
                              Code: <span style={{ fontFamily: 'monospace', color: '#5B8CFF' }}>{v.code}</span>
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.68))', marginTop: '0.15rem' }}>
                              Unlocked by: {v.source_course_title || v.source_course_id}
                            </div>
                          </div>
                          {vInfo.isActive && (
                            <Link
                              href="/courses"
                              style={{
                                display: 'inline-block',
                                textAlign: 'center',
                                padding: '0.45rem 0.85rem',
                                borderRadius: 7,
                                background: '#10b981',
                                color: '#03150d',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                textDecoration: 'none'
                              }}
                            >
                              Redeem on Another Course →
                            </Link>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Action Bar & Payout Schedule Banner */}
              <div className="dash-card" style={{
                background: 'var(--panel, #0D1526)',
                border: '1px solid rgba(20,40,255,0.22)',
                borderRadius: 12,
                padding: '1.25rem 1.5rem',
                marginBottom: activeWithdrawalReq || latestRejectedReq ? '1rem' : '1.5rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem'
              }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--muted, rgba(200,215,240,0.8))', lineHeight: 1.6 }}>
                  <div style={{ fontWeight: 700, color: 'var(--white, #fff)', marginBottom: '0.2rem' }}>
                    <i className="fa-solid fa-calendar-days" style={{ color: '#FF8A00' }} aria-hidden="true" /> Scheduled Payout Window: <span style={{ color: '#FF8A00' }}>{payoutWindowText}</span>
                  </div>
                  <div>
                    {isWithdrawQualified ? (
                      <span style={{ color: '#10b981', fontWeight: 600 }}><i className="fa-solid fa-check" aria-hidden="true" /> Foundation Course Completed — Eligible to request withdrawals</span>
                    ) : (
                      <span style={{ color: '#D97706', fontWeight: 600 }}><i className="fa-solid fa-lock" aria-hidden="true" /> Complete the Foundational Course to unlock reward withdrawals</span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <button
                    onClick={() => {
                      const sName = `${userData?.first_name || ''} ${userData?.last_name || ''}`.trim() || currentUser?.displayName || 'Sofian Builder';
                      const refC = userData?.referral_code || 'SOFE';
                      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://node.sofegroup.com';
                      const multCount = (userData?.leaderboard_wins_count || userData?.leaderboardWinsCount || 1);
                      setEarningsModalData({
                        studentName: sName,
                        type: 'payout',
                        title: 'Verified Ecosystem Rewards',
                        subtitle: 'Sofe Node Rewards Summary',
                        amount: totalEarned || walletBalance,
                        multiplierText: `${multCount}X Top Leaderboard Winner`,
                        refCode: refC,
                        inviteUrl: `${origin}/challenge?ref=${refC}&score=95&student=${encodeURIComponent(sName)}`,
                        xpEarned: xpTotal || 25
                      });
                      setEarningsModalOpen(true);
                    }}
                    style={{
                      background: 'rgba(255,138,0,0.15)',
                      border: '1.5px solid #FF8A00',
                      color: '#FF8A00',
                      padding: '0.7rem 1.15rem',
                      borderRadius: 8,
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <i className="fa-solid fa-rocket" aria-hidden="true" /> Flex Payout Card
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenPayoutRequest}
                    disabled={Boolean(activeWithdrawalReq)}
                    title={activeWithdrawalReq ? 'You already have a withdrawal request awaiting processing.' : 'Request wallet payout'}
                    style={{
                      background: activeWithdrawalReq
                        ? 'rgba(255,138,0,0.14)'
                        : (isWithdrawQualified && availableToClaim >= minWithdrawal) ? '#10b981' : 'rgba(255,138,0,0.18)',
                      border: activeWithdrawalReq
                        ? '1px solid rgba(255,138,0,0.5)'
                        : (isWithdrawQualified && availableToClaim >= minWithdrawal) ? 'none' : '1px solid rgba(255,138,0,0.45)',
                      color: activeWithdrawalReq
                        ? '#D97706'
                        : (isWithdrawQualified && availableToClaim >= minWithdrawal) ? '#fff' : '#D97706',
                      padding: '0.7rem 1.4rem',
                      borderRadius: 8,
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: activeWithdrawalReq ? 'not-allowed' : 'pointer',
                      opacity: activeWithdrawalReq ? 0.92 : 1
                    }}
                  >
                    {activeWithdrawalReq
                      ? activeWithdrawalReq.status === 'approved'
                        ? <><i className="fa-solid fa-check" aria-hidden="true" /> Payout Approved (₦{Number(activeWithdrawalReq.amount || 0).toLocaleString('en-NG')})</>
                        : <><i className="fa-solid fa-hourglass-half" aria-hidden="true" /> Withdrawal Pending (₦{Number(activeWithdrawalReq.amount || 0).toLocaleString('en-NG')})</>
                      : 'Request Payout →'}
                  </button>
                </div>
              </div>

              {/* Active Pending / Approved Withdrawal Status Card */}
              {activeWithdrawalReq && (
                <div className="dash-card" style={{
                  background: 'rgba(255,138,0,0.08)',
                  border: '1px solid rgba(255,138,0,0.4)',
                  borderRadius: 10,
                  padding: '1rem 1.25rem',
                  marginBottom: '1.5rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem'
                }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#D97706', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span><i className={activeWithdrawalReq.status === 'approved' ? 'fa-solid fa-circle-check' : 'fa-solid fa-hourglass-half'} aria-hidden="true" /></span>
                      <span>
                        {activeWithdrawalReq.status === 'approved'
                          ? 'Withdrawal Approved — Queued for Disbursement'
                          : 'Withdrawal Request Submitted — Pending Review'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted, rgba(200,215,240,0.75))', marginTop: '0.25rem' }}>
                      Channel: <strong style={{ color: 'var(--white, #fff)' }}>
                        {activeWithdrawalReq.method === 'crypto_usdt'
                          ? `USDT (${activeWithdrawalReq.notes || 'Crypto Wallet'})`
                          : `${activeWithdrawalReq.bank_name || 'Bank'} • ${activeWithdrawalReq.account_number || ''}`}
                      </strong> · Payable during {payoutWindowText}. New requests are paused until this request is resolved.
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#D97706' }}>
                      ₦{Number(activeWithdrawalReq.amount || 0).toLocaleString('en-NG')}
                    </div>
                    <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#D97706', textTransform: 'uppercase' }}>
                      {activeWithdrawalReq.status}
                    </div>
                  </div>
                </div>
              )}

              {/* Latest Rejected Withdrawal Notice */}
              {latestRejectedReq && (
                <div className="dash-card" style={{
                  background: 'rgba(239,68,68,0.08)',
                  border: '1px solid rgba(239,68,68,0.35)',
                  borderRadius: 10,
                  padding: '0.9rem 1.25rem',
                  marginBottom: '1.5rem',
                  fontSize: '0.78rem'
                }}>
                  <div style={{ fontWeight: 700, color: '#ef4444' }}>
                    ✕ Previous Withdrawal Request (₦{Number(latestRejectedReq.amount || 0).toLocaleString('en-NG')}) Was Rejected
                  </div>
                  {latestRejectedReq.rejection_reason && (
                    <div style={{ color: 'var(--muted, rgba(200,215,240,0.8))', marginTop: '0.2rem' }}>
                      Reason: <strong style={{ color: 'var(--white, #fff)' }}>{latestRejectedReq.rejection_reason}</strong>
                    </div>
                  )}
                </div>
              )}

              {/* Transactions & Rewards History */}
              <div className="dash-card" style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(20,40,255,0.18)', borderRadius: 10, padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0, color: 'var(--white, #fff)' }}>Reward Settlements &amp; Payout History</h3>
                  <span style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.55))' }}>{transactions.length} entries</span>
                </div>
                {transactions.length === 0 ? (
                  <p style={{ color: 'var(--muted, rgba(200,215,240,0.6))', fontSize: '0.78rem', textAlign: 'center', padding: '1.5rem 0' }}>
                    No transactions yet. Complete course tasks, climb the leaderboard, or refer peers to earn.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    {transactions.map((tx) => {
                      const isDebit = tx.direction === 'debit';
                      const isPaid = tx.status === 'paid';
                      const isRejected = tx.status === 'rejected';
                      const isPending = tx.status === 'pending' || tx.status === 'approved';
                      const dtStr = tx.created_at?.toDate
                        ? tx.created_at.toDate().toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                        : tx.created_at
                          ? new Date(tx.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
                          : 'Recently';
                      return (
                        <div
                          key={tx.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '0.75rem',
                            padding: '0.85rem 1rem',
                            background: 'var(--deep, rgba(8,14,26,0.7))',
                            border: '1px solid var(--border, rgba(200,215,240,0.08))',
                            borderRadius: 8,
                            fontSize: '0.78rem'
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <strong style={{ color: 'var(--white, #fff)' }}>{tx.description || 'Reward Credit'}</strong>
                              <span style={{
                                fontSize: '0.64rem',
                                fontWeight: 700,
                                padding: '0.15rem 0.5rem',
                                borderRadius: 999,
                                background: isPaid ? 'rgba(16,185,129,0.16)' : isRejected ? 'rgba(239,68,68,0.16)' : isPending ? 'rgba(255,138,0,0.16)' : 'rgba(59,130,246,0.16)',
                                color: isPaid ? '#10b981' : isRejected ? '#ef4444' : isPending ? '#D97706' : '#2563EB',
                                border: `1px solid ${isPaid ? 'rgba(16,185,129,0.35)' : isRejected ? 'rgba(239,68,68,0.35)' : isPending ? 'rgba(255,138,0,0.35)' : 'rgba(59,130,246,0.35)'}`
                              }}>
                                {tx.statusLabel || tx.status || 'Settled'}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--muted, rgba(200,215,240,0.55))', marginTop: '0.25rem' }}>
                              {dtStr}
                              {isPending && ` · Paid during ${payoutWindowText}`}
                              {tx.payment_reference && ` · Ref: ${tx.payment_reference}`}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            {tx.proof_url && /^https?:\/\//i.test(String(tx.proof_url)) && (
                              <a
                                href={tx.proof_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  color: '#2563EB',
                                  background: 'rgba(59,130,246,0.12)',
                                  border: '1px solid rgba(59,130,246,0.3)',
                                  padding: '0.25rem 0.6rem',
                                  borderRadius: 6,
                                  textDecoration: 'none'
                                }}
                              >
                                <i className="fa-regular fa-file-lines" aria-hidden="true" /> View Proof
                              </a>
                            )}
                            <div style={{ fontWeight: 800, fontSize: '0.88rem', color: isDebit ? (isPaid ? '#10b981' : isRejected ? '#ef4444' : '#D97706') : '#10b981' }}>
                              {isDebit ? '-' : '+'}₦{Number(tx.amount || 0).toLocaleString('en-NG')}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 4: CERTIFICATES */}
          {activeTab === 'certificates' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Certificates & Credentials</h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem', marginTop: '0.2rem' }}>
                  Verify, download, and share your earned blockchain certifications on LinkedIn.
                </p>
              </div>

              {certificates.length === 0 ? (
                <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.18)', borderRadius: 10, padding: '2.5rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '2rem', marginBottom: '0.8rem', color: '#FF8A00' }}><i className="fa-solid fa-graduation-cap" aria-hidden="true" /></div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>No Certificates Earned Yet</h3>
                  <p style={{ color: 'rgba(200,215,240,0.65)', fontSize: '0.78rem', maxWidth: 450, margin: '0.5rem auto 1.5rem' }}>
                    Complete the Blockchain & Cryptocurrency Foundation course (100%) to earn your verified credential and unique certificate ID.
                  </p>
                  <Link
                    href="/course-view?course=foundation"
                    style={{
                      background: '#1428FF',
                      color: '#fff',
                      padding: '0.6rem 1.4rem',
                      borderRadius: 6,
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      textDecoration: 'none'
                    }}
                  >
                    Go to Foundation Course →
                  </Link>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                  {certificates.map((cert, idx) => (
                    <div
                      key={cert.id}
                      style={{
                        background: '#0D1526',
                        border: '1px solid rgba(20,40,255,0.25)',
                        borderRadius: 10,
                        padding: '1.25rem'
                      }}
                    >
                      <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem', color: '#FFB800' }}><i className="fa-solid fa-medal" aria-hidden="true" /></div>
                      <h3 style={{ fontSize: '0.98rem', fontWeight: 700 }}>{cert.course_title || 'Foundation Certificate'}</h3>
                      <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)', margin: '0.3rem 0 1rem' }}>
                        ID: {cert.cert_number || `SOFE-CERT-${cert.id.slice(0, 6).toUpperCase()}`}
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={() => alert('Certificate PDF generated for: ' + fullName)}
                          style={{
                            background: '#1428FF',
                            border: 'none',
                            color: '#fff',
                            borderRadius: 6,
                            padding: '0.45rem 0.9rem',
                            fontSize: '0.74rem',
                            cursor: 'pointer'
                          }}
                        >
                          ⬇ Download PDF
                        </button>
                        {(() => {
                          const certNum = cert.cert_number || cert.certificate_number || `SOFE-CERT-${cert.id.slice(0, 6).toUpperCase()}`;
                          const cTitle = cert.course_title || 'Blockchain & Cryptocurrency Foundation';
                          const origin = typeof window !== 'undefined' ? window.location.origin : 'https://node.sofegroup.com';
                          const vUrl = `${origin}/verify/${encodeURIComponent(certNum)}`;
                          const liAddUrl = `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=${encodeURIComponent(cTitle)}&organizationName=${encodeURIComponent('Sofe Node Academy')}&issueYear=2024&issueMonth=5&certId=${encodeURIComponent(certNum)}&certUrl=${encodeURIComponent(vUrl)}`;
                          return (
                            <a
                              href={liAddUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                background: '#0077B5',
                                border: 'none',
                                color: '#fff',
                                borderRadius: 6,
                                padding: '0.45rem 0.9rem',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem'
                              }}
                            >
                              <span>in</span> Add to LinkedIn (1-Click)
                            </a>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 5: LEADERBOARD */}
          {activeTab === 'leaderboard' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Monthly Sofian Leaderboard</h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem', marginTop: '0.2rem' }}>
                  Leaderboard resets on the 1st of every month. Top performers receive bounty airdrops and ambassador bonuses.
                </p>
              </div>

              {/* Subtabs: XP, Commission, Referral */}
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem' }}>
                {[
                  { id: 'xp', label: <><i className="fa-solid fa-bolt" aria-hidden="true" /> Top XP</> },
                  { id: 'commission', label: <><i className="fa-solid fa-sack-dollar" aria-hidden="true" /> Top Earners</> },
                  { id: 'referral', label: <><i className="fa-solid fa-handshake" aria-hidden="true" /> Top Ambassadors</> }
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setLbTab(t.id);
                      loadLeaderboardData(t.id);
                    }}
                    style={{
                      background: lbTab === t.id ? '#1428FF' : '#0D1526',
                      border: '1px solid rgba(20,40,255,0.25)',
                      color: lbTab === t.id ? '#fff' : 'rgba(200,215,240,0.7)',
                      borderRadius: 6,
                      padding: '0.5rem 1rem',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Top "YOUR RANK" Card matching screenshot */}
              <div className="lb-rank-card" style={{
                background: 'linear-gradient(135deg, rgba(20,40,255,0.1), rgba(255,138,0,0.08))',
                border: '1px solid rgba(200,215,240,0.18)',
                borderRadius: 14,
                padding: '1.25rem 1.5rem',
                marginBottom: '1.5rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <div style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: 'rgba(255,138,0,0.14)',
                    border: '1px solid rgba(255,138,0,0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.35rem',
                    flexShrink: 0
                  }}>
                    {userRankInfo?.icon || <i className="fa-solid fa-seedling" style={{ color: '#34d399' }} aria-hidden="true" />}
                  </div>
                  <div>
                    <div style={{ fontSize: '0.65rem', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(200,215,240,0.65)' }}>
                      YOUR RANK
                    </div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--white, #fff)', marginTop: '0.15rem' }}>
                      {xpTotal.toLocaleString()} Total XP
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.2rem' }}>
                      Rank #{userRankInfo?.rank || 1} this month · {userRankInfo?.scoreStr || `${(Number(userData?.xp_this_period ?? userData?.monthly_xp ?? 0)).toLocaleString()} XP this month`} · {(!userRankInfo?.tier || userRankInfo?.tier === 'Genesis Node') ? 'Genesis Scout' : userRankInfo?.tier}
                    </div>
                  </div>
                </div>

                <div style={{
                  background: 'rgba(255,138,0,0.14)',
                  border: '1px solid rgba(255,138,0,0.35)',
                  color: '#FF8A00',
                  padding: '0.4rem 0.95rem',
                  borderRadius: 20,
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  letterSpacing: '0.04em'
                }}>
                  TOP {userRankInfo?.percentile || 15}%
                </div>
              </div>

              {/* Main Leaderboard Table Card matching screenshot */}
              <div className="dash-card lb-table-card" style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.18)', borderRadius: 12, padding: '1.25rem 1.5rem', overflowX: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--white, #fff)', margin: 0 }}>
                    {lbTab === 'xp' ? 'Top Sofians by XP' : lbTab === 'commission' ? 'Top Sofians by Earnings' : 'Top Ambassadors by Referrals'}
                  </h3>
                  <span style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.6)', fontWeight: 600 }}>Top 20</span>
                </div>

                {lbLoading ? (
                  <div style={{ textAlign: 'center', padding: '2.5rem', color: 'rgba(200,215,240,0.5)', fontSize: '0.8rem' }}>
                    Loading leaderboard...
                  </div>
                ) : leaderboardRows.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2.5rem', color: 'rgba(200,215,240,0.5)', fontSize: '0.8rem' }}>
                    No leaderboard activity recorded yet this month.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(200,215,240,0.12)', textAlign: 'left', color: 'rgba(200,215,240,0.65)', fontSize: '0.68rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                        <th style={{ padding: '0.75rem 0.6rem', width: 45 }}>#</th>
                        <th style={{ padding: '0.75rem 0.6rem' }}>SOFIAN</th>
                        <th style={{ padding: '0.75rem 0.6rem' }}>TIER</th>
                        <th style={{ padding: '0.75rem 0.6rem', textAlign: 'right' }}>
                          {lbTab === 'xp' ? 'XP THIS MONTH' : lbTab === 'commission' ? 'EARNINGS THIS MONTH' : 'VALIDATED REFERRALS'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const topRows = leaderboardRows.slice(0, 20);
                        const myIndexInAll = leaderboardRows.findIndex((r) => r.id === currentUser?.uid || r.uid === currentUser?.uid);
                        const userInTop = myIndexInAll >= 0 && myIndexInAll < 20;
                        const userRow = myIndexInAll >= 0 ? leaderboardRows[myIndexInAll] : null;

                        return (
                          <>
                            {topRows.map((row, i) => {
                              const isMe = row.id === currentUser?.uid || row.uid === currentUser?.uid;
                              const rank = i + 1;
                              const name = `${row.first_name || ''} ${row.last_initial || ''}`.trim() || 'Sofian';
                              const avatarLetters = (row.first_name || 'S').trim().slice(0, 2).toUpperCase();

                              return (
                                <tr
                                  key={row.id || i}
                                  style={{
                                    borderBottom: '1px solid rgba(200,215,240,0.06)',
                                    background: isMe ? 'rgba(255,138,0,0.08)' : 'transparent'
                                  }}
                                >
                                  <td style={{ padding: '0.8rem 0.6rem', fontWeight: 700 }}>
                                    {rank === 1 ? <i className="fa-solid fa-medal" style={{ color: '#fbbf24' }} aria-hidden="true" /> : rank === 2 ? <i className="fa-solid fa-medal" style={{ color: '#94a3b8' }} aria-hidden="true" /> : rank === 3 ? <i className="fa-solid fa-medal" style={{ color: '#d97706' }} aria-hidden="true" /> : (
                                      <span style={{ color: '#FF8A00', fontWeight: 800 }}>{rank}</span>
                                    )}
                                  </td>
                                  <td style={{ padding: '0.8rem 0.6rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center' }}>
                                      <div style={{
                                        width: 32,
                                        height: 32,
                                        borderRadius: '50%',
                                        background: 'rgba(20,40,255,0.12)',
                                        border: '1px solid rgba(20,40,255,0.25)',
                                        color: '#6B8CFF',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: '0.72rem',
                                        fontWeight: 700,
                                        marginRight: '0.75rem',
                                        flexShrink: 0
                                      }}>
                                        {avatarLetters}
                                      </div>
                                      <span style={{ fontWeight: isMe ? 700 : 500, color: 'var(--white, #fff)' }}>{name}</span>
                                      {row && (
                                        <span style={{ marginLeft: 6 }}>
                                          <WinnerMultiplierBadge type="leaderboard" count={row.leaderboardWinsCount || row.leaderboard_wins_count || 0} size="sm" />
                                        </span>
                                      )}
                                      {isMe && (
                                        <span style={{
                                          background: '#FF8A00',
                                          color: '#fff',
                                          borderRadius: 4,
                                          padding: '2px 6px',
                                          fontSize: '0.62rem',
                                          fontWeight: 800,
                                          marginLeft: 6,
                                          letterSpacing: '0.04em'
                                        }}>
                                          YOU
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td style={{ padding: '0.8rem 0.6rem' }}>
                                    <span style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.3rem',
                                      background: 'rgba(20,40,255,0.06)',
                                      border: '1px solid rgba(20,40,255,0.22)',
                                      color: '#6B8CFF',
                                      padding: '0.22rem 0.65rem',
                                      borderRadius: 6,
                                      fontSize: '0.72rem',
                                      fontWeight: 600
                                    }}>
                                      <span>⏳</span> {(!row.tier || row.tier === 'Genesis Node') ? 'Genesis Scout' : row.tier}
                                    </span>
                                  </td>
                                  <td style={{ padding: '0.8rem 0.6rem', textAlign: 'right' }}>
                                    <span style={{ color: '#FF8A00', fontWeight: 800, fontSize: '0.82rem' }}>
                                      {lbTab === 'xp'
                                        ? `${(Number(row.xp_this_period) || 0).toLocaleString()} XP`
                                        : lbTab === 'commission'
                                        ? `₦${(Number(row.commission_this_period) || 0).toLocaleString('en-NG')}`
                                        : `${Number(row.validated_referrals_this_period) || 0} Refs`}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}

                            {!userInTop && userRow && (
                              <>
                                <tr>
                                  <td colSpan={4} style={{ textAlign: 'center', padding: '0.45rem', color: 'rgba(200,215,240,0.4)', fontSize: '0.85rem', letterSpacing: '0.2em' }}>
                                    ••••••
                                  </td>
                                </tr>
                                <tr
                                  key={userRow.id || 'my-row'}
                                  style={{
                                    borderBottom: '1px solid rgba(200,215,240,0.06)',
                                    background: 'rgba(255,138,0,0.08)'
                                  }}
                                >
                                  <td style={{ padding: '0.8rem 0.6rem', fontWeight: 700 }}>
                                    <span style={{ color: '#FF8A00', fontWeight: 800 }}>{myIndexInAll + 1}</span>
                                  </td>
                                  <td style={{ padding: '0.8rem 0.6rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center' }}>
                                      <div style={{
                                        width: 32,
                                        height: 32,
                                        borderRadius: '50%',
                                        background: 'rgba(20,40,255,0.12)',
                                        border: '1px solid rgba(20,40,255,0.25)',
                                        color: '#6B8CFF',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: '0.72rem',
                                        fontWeight: 700,
                                        marginRight: '0.75rem',
                                        flexShrink: 0
                                      }}>
                                        {(userRow.first_name || 'S').trim().slice(0, 2).toUpperCase()}
                                      </div>
                                      <span style={{ fontWeight: 700, color: 'var(--white, #fff)' }}>
                                        {`${userRow.first_name || ''} ${userRow.last_initial || ''}`.trim() || 'Sofian'}
                                      </span>
                                      <span style={{ marginLeft: 6 }}>
                                        <WinnerMultiplierBadge type="leaderboard" count={userData?.leaderboardWinsCount || userData?.leaderboard_wins_count || 0} size="sm" />
                                      </span>
                                      <span style={{
                                        background: '#FF8A00',
                                        color: '#fff',
                                        borderRadius: 4,
                                        padding: '2px 6px',
                                        fontSize: '0.62rem',
                                        fontWeight: 800,
                                        marginLeft: 6,
                                        letterSpacing: '0.04em'
                                      }}>
                                        YOU
                                      </span>
                                    </div>
                                  </td>
                                  <td style={{ padding: '0.8rem 0.6rem' }}>
                                    <span style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.3rem',
                                      background: 'rgba(20,40,255,0.06)',
                                      border: '1px solid rgba(20,40,255,0.22)',
                                      color: '#6B8CFF',
                                      padding: '0.22rem 0.65rem',
                                      borderRadius: 6,
                                      fontSize: '0.72rem',
                                      fontWeight: 600
                                    }}>
                                      <span>⏳</span> {(!userRow.tier || userRow.tier === 'Genesis Node') ? 'Genesis Scout' : userRow.tier}
                                    </span>
                                  </td>
                                  <td style={{ padding: '0.8rem 0.6rem', textAlign: 'right' }}>
                                    <span style={{ color: '#FF8A00', fontWeight: 800, fontSize: '0.82rem' }}>
                                      {lbTab === 'xp'
                                        ? `${(Number(userRow.xp_this_period) || 0).toLocaleString()} XP`
                                        : lbTab === 'commission'
                                        ? `₦${(Number(userRow.commission_this_period) || 0).toLocaleString('en-NG')}`
                                        : `${Number(userRow.validated_referrals_this_period) || 0} Refs`}
                                    </span>
                                  </td>
                                </tr>
                              </>
                            )}
                          </>
                        );
                      })()}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Inter-Campus Battle Standings */}
              {chapterLeaderboard.length > 0 && (
                <div className="dash-card lb-table-card" style={{
                  background: '#0D1526',
                  border: '1px solid rgba(20,40,255,0.28)',
                  borderRadius: 12,
                  padding: '1.25rem 1.5rem',
                  marginTop: '1.5rem',
                  overflowX: 'auto'
                }}>
                  <div style={{ marginBottom: '0.85rem' }}>
                    <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--white, #fff)', margin: 0 }}>
                      <i className="fa-solid fa-landmark" style={{ color: '#FF8A00', marginRight: 6 }} aria-hidden="true" />
                      Inter-Campus Chapter Standings (Q1 2027 Battle)
                    </h3>
                    <p style={{ color: 'rgba(200,215,240,0.65)', fontSize: '0.74rem', margin: '0.2rem 0 0' }}>
                      Ranked by verified members, Foundation graduates, paid builders, and total chapter XP.
                    </p>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(200,215,240,0.12)', textAlign: 'left', color: 'rgba(200,215,240,0.65)' }}>
                        <th style={{ padding: '0.55rem' }}>Rank</th>
                        <th style={{ padding: '0.55rem' }}>Chapter</th>
                        <th style={{ padding: '0.55rem' }}>Members</th>
                        <th style={{ padding: '0.55rem' }}>Verified</th>
                        <th style={{ padding: '0.55rem' }}>Grads</th>
                        <th style={{ padding: '0.55rem' }}>Paid</th>
                        <th style={{ padding: '0.55rem', textAlign: 'right' }}>Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {chapterLeaderboard.map((ch) => (
                        <tr key={ch.id} style={{ borderBottom: '1px solid rgba(200,215,240,0.06)' }}>
                          <td style={{ padding: '0.55rem', fontWeight: 800, color: ch.rank <= 3 ? '#FF8A00' : '#94a3b8' }}>#{ch.rank}</td>
                          <td style={{ padding: '0.55rem', fontWeight: 700, color: 'var(--white, #fff)' }}>{ch.name}</td>
                          <td style={{ padding: '0.55rem' }}>{ch.membersCount}</td>
                          <td style={{ padding: '0.55rem', color: '#10b981' }}>{ch.verifiedCount} ({ch.verifiedPct}%)</td>
                          <td style={{ padding: '0.55rem', color: '#FF8A00' }}>{ch.foundationCertifiedCount}</td>
                          <td style={{ padding: '0.55rem', color: '#a78bfa' }}>{ch.paidStudentsCount}</td>
                          <td style={{ padding: '0.55rem', textAlign: 'right', fontWeight: 800, color: '#5B8CFF' }}>{ch.score}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* XP Transaction History Ledger */}
              <div className="dash-card lb-table-card" style={{
                background: '#0D1526',
                border: '1px solid rgba(255,138,0,0.22)',
                borderRadius: 12,
                padding: '1.25rem 1.5rem',
                marginTop: '1.5rem',
                overflowX: 'auto'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--white, #fff)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span><i className="fa-solid fa-scroll" style={{ color: '#FF8A00' }} aria-hidden="true" /></span> My XP Transaction History &amp; Claims Log
                    </h3>
                    <p style={{ color: 'rgba(200,215,240,0.65)', fontSize: '0.75rem', margin: '0.25rem 0 0 0' }}>
                      Transparent itemized record of your daily login claims, milestone streaks, and bonuses.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <button
                      onClick={loadUserXpLogs}
                      disabled={xpLogsLoading}
                      style={{
                        background: 'rgba(255,138,0,0.14)',
                        border: '1px solid rgba(255,138,0,0.35)',
                        color: '#FF8A00',
                        borderRadius: 6,
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: xpLogsLoading ? 'not-allowed' : 'pointer'
                      }}
                    >
                      {xpLogsLoading ? <><i className="fa-solid fa-hourglass-half" aria-hidden="true" /> Refreshing...</> : <><i className="fa-solid fa-arrows-rotate" aria-hidden="true" /> Refresh Log</>}
                    </button>
                  </div>
                </div>

                {/* Summary Statistics */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  <div style={{ background: 'rgba(20,40,255,0.08)', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
                    <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--muted, rgba(200,215,240,0.6))', fontWeight: 700 }}>Total Verified XP</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--white, #fff)', marginTop: '0.15rem' }}>
                      {xpLogsStats?.computedFromLogs_totalXp !== undefined ? xpLogsStats.computedFromLogs_totalXp.toLocaleString() : xpTotal.toLocaleString()} XP
                    </div>
                  </div>
                  <div style={{ background: 'rgba(255,138,0,0.08)', border: '1px solid rgba(255,138,0,0.25)', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
                    <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'rgba(200,215,240,0.6)', fontWeight: 700 }}>
                      This Month ({new Date().toLocaleDateString('en-US', { month: 'short' })})
                    </div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#FF8A00', marginTop: '0.15rem' }}>
                      {xpLogsStats?.computedFromLogs_thisMonthXp !== undefined ? xpLogsStats.computedFromLogs_thisMonthXp.toLocaleString() : (Number(userData?.xp_this_period ?? userData?.monthly_xp ?? 0)).toLocaleString()} XP
                    </div>
                  </div>
                  <div style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
                    <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'rgba(200,215,240,0.6)', fontWeight: 700 }}>Claim Records</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#34d399', marginTop: '0.15rem' }}>
                      {xpLogs.length} Entries
                    </div>
                  </div>
                  <div style={{ background: 'rgba(168,85,247,0.08)', border: '1px solid rgba(168,85,247,0.25)', borderRadius: 8, padding: '0.65rem 0.85rem' }}>
                    <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'rgba(200,215,240,0.6)', fontWeight: 700 }}>Active Streak</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#c084fc', marginTop: '0.15rem' }}>
                      <i className="fa-solid fa-fire" style={{ color: '#FF8A00' }} aria-hidden="true" /> {dailyStreak} Days
                    </div>
                  </div>
                </div>

                {xpLogsLoading ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'rgba(200,215,240,0.6)', fontSize: '0.8rem' }}>
                    Loading verified XP transaction records...
                  </div>
                ) : xpLogs.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'rgba(200,215,240,0.5)', fontSize: '0.8rem' }}>
                    No XP claim transactions recorded yet. Claim daily on the dashboard to build your streak!
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(200,215,240,0.12)', textAlign: 'left', color: 'rgba(200,215,240,0.65)', fontSize: '0.68rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                        <th style={{ padding: '0.65rem 0.6rem' }}>DATE &amp; TIME</th>
                        <th style={{ padding: '0.65rem 0.6rem' }}>ACTIVITY / EVENT</th>
                        <th style={{ padding: '0.65rem 0.6rem' }}>SOURCE</th>
                        <th style={{ padding: '0.65rem 0.6rem', textAlign: 'right' }}>XP EARNED</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const groups = [];
                        const map = {};
                        xpLogs.forEach((log) => {
                          const dt = log.claimed_at ? new Date(log.claimed_at) : null;
                          const monthKey = dt && !isNaN(dt.getTime())
                            ? dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                            : 'Earlier';
                          if (!map[monthKey]) {
                            map[monthKey] = { monthKey, totalXp: 0, items: [] };
                            groups.push(map[monthKey]);
                          }
                          map[monthKey].totalXp += Number(log.xp_earned || 0);
                          map[monthKey].items.push(log);
                        });
                        return groups.map((grp) => (
                          <React.Fragment key={grp.monthKey}>
                            <tr style={{ background: 'rgba(20,40,255,0.09)', borderTop: '1px solid rgba(20,40,255,0.25)', borderBottom: '1px solid rgba(20,40,255,0.2)' }}>
                              <td className="xp-month-header" colSpan={3} style={{ padding: '0.55rem 0.65rem', fontWeight: 800, fontSize: '0.75rem', color: '#93c5fd', letterSpacing: '0.03em' }}>
                                <i className="fa-solid fa-calendar-days" aria-hidden="true" /> {grp.monthKey} <span style={{ fontWeight: 500, color: 'var(--muted, rgba(200,215,240,0.6))', marginLeft: '0.4rem' }}>({grp.items.length} entries)</span>
                              </td>
                              <td style={{ padding: '0.55rem 0.65rem', textAlign: 'right', fontWeight: 800, fontSize: '0.76rem', color: '#FF8A00' }}>
                                {grp.totalXp >= 0 ? '+' : ''}{grp.totalXp} XP
                              </td>
                            </tr>
                            {grp.items.map((log, idx) => {
                              const dateStr = log.claimed_at ? new Date(log.claimed_at).toLocaleDateString('en-NG', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              }) : '—';

                              const xpAmt = Number(log.xp_earned || 0);
                              const isDeduction = xpAmt < 0;
                              const isMilestone = !isDeduction && (log.bonus_xp > 0 || (log.bonus_label && log.bonus_label.includes('Bonus')));

                              return (
                                <tr key={log.id || `${grp.monthKey}_${idx}`} style={{ borderBottom: '1px solid rgba(200,215,240,0.06)' }}>
                                  <td style={{ padding: '0.65rem 0.6rem', color: 'var(--muted, rgba(200,215,240,0.75))', whiteSpace: 'nowrap' }}>
                                    {dateStr}
                                  </td>
                                  <td style={{ padding: '0.65rem 0.6rem', fontWeight: 600, color: 'var(--white, #fff)' }}>
                                    <span style={{ marginRight: '0.4rem', color: isDeduction ? '#f87171' : isMilestone ? '#10b981' : '#FF8A00' }}>
                                      <i className={isDeduction ? 'fa-solid fa-rotate-left' : isMilestone ? 'fa-solid fa-award' : 'fa-solid fa-bolt'} aria-hidden="true" />
                                    </span>
                                    {log.bonus_label || 'Daily Claim'}
                                    {log.streak_day ? (
                                      <span style={{ fontSize: '0.68rem', color: 'var(--muted, rgba(200,215,240,0.55))', marginLeft: '0.4rem', fontWeight: 400 }}>
                                        (Day {log.streak_day})
                                      </span>
                                    ) : null}
                                  </td>
                                  <td style={{ padding: '0.65rem 0.6rem' }}>
                                    <span style={{
                                      background: log.source === 'streak_auto' ? 'rgba(20,40,255,0.15)' : isDeduction ? 'rgba(239,68,68,0.15)' : 'rgba(168,85,247,0.15)',
                                      border: `1px solid ${log.source === 'streak_auto' ? 'rgba(20,40,255,0.3)' : isDeduction ? 'rgba(239,68,68,0.35)' : 'rgba(168,85,247,0.3)'}`,
                                      color: log.source === 'streak_auto' ? '#3b82f6' : isDeduction ? '#ef4444' : '#9333ea',
                                      borderRadius: 4,
                                      padding: '0.2rem 0.45rem',
                                      fontSize: '0.68rem',
                                      fontWeight: 600
                                    }}>
                                      {log.source === 'streak_auto' ? 'Daily Streak' : isDeduction ? 'Adjustment' : log.source || 'Standard'}
                                    </span>
                                  </td>
                                  <td style={{ padding: '0.65rem 0.6rem', textAlign: 'right' }}>
                                    <span
                                      className={!isDeduction && !isMilestone ? 'xp-log-badge-base' : ''}
                                      style={{
                                        background: isDeduction ? 'rgba(239,68,68,0.16)' : isMilestone ? 'rgba(255,138,0,0.2)' : 'rgba(200,215,240,0.08)',
                                        color: isDeduction ? '#ef4444' : isMilestone ? '#FF8A00' : 'var(--white, #fff)',
                                        border: isDeduction ? '1px solid rgba(239,68,68,0.35)' : isMilestone ? '1px solid rgba(255,138,0,0.4)' : '1px solid rgba(200,215,240,0.15)',
                                        padding: '0.25rem 0.55rem',
                                        borderRadius: 6,
                                        fontWeight: 800,
                                        fontSize: '0.78rem'
                                      }}
                                    >
                                      {xpAmt > 0 ? `+${xpAmt}` : xpAmt} XP
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </React.Fragment>
                        ));
                      })()}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          )}

          {/* TAB 6: SETTINGS & PROFILE */}
          {(activeTab === 'settings' || activeTab === 'profile') && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                  <div>
                    <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {settingsSubTab === 'profile' ? <><i className="fa-solid fa-user" aria-hidden="true" /> Personal Profile &amp; Details</> : settingsSubTab === 'settings' ? <><i className="fa-solid fa-gear" aria-hidden="true" /> Account &amp; Security Settings</> : <><i className="fa-solid fa-user" aria-hidden="true" /> Profile &amp; <i className="fa-solid fa-gear" aria-hidden="true" /> Account Settings</>}
                    </h2>
                    <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem', marginTop: '0.35rem', margin: '0.35rem 0 0 0' }}>
                      {settingsSubTab === 'profile'
                        ? 'Manage your personal details, campus node affiliation, social handles, and Nigerian bank settlement info.'
                        : settingsSubTab === 'settings'
                        ? 'Manage your login methods, connected Google account, password credentials, and security preferences.'
                        : 'Manage personal details, Nigerian bank settlement info, and security credentials.'}
                    </p>
                  </div>

                  {/* Public Web3 CV Button */}
                  <Link
                    href={`/u/${userData?.username || userData?.referral_code || currentUser?.uid || 'builder'}`}
                    target="_blank"
                    style={{
                      background: 'rgba(0, 229, 255, 0.1)',
                      border: '1px solid #00E5FF',
                      color: '#00E5FF',
                      borderRadius: 8,
                      padding: '0.5rem 1rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      boxShadow: '0 2px 10px rgba(0, 229, 255, 0.15)'
                    }}
                  >
                    <i className="fa-solid fa-globe" aria-hidden="true" /> View Public Web3 CV <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                  </Link>
                </div>

                {/* Sub-tab Pills */}
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.1rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`dash-pill-btn ${settingsSubTab === 'profile' ? 'active' : ''}`}
                    onClick={() => {
                      setSettingsSubTab('profile');
                      if (typeof window !== 'undefined') window.history.replaceState(null, '', '/dashboard?tab=profile');
                    }}
                    style={{
                      padding: '0.45rem 1rem',
                      borderRadius: 20,
                      border: settingsSubTab === 'profile' ? '1px solid #1428FF' : '1px solid var(--border, rgba(255,255,255,0.12))',
                      background: settingsSubTab === 'profile' ? 'linear-gradient(135deg, #1428FF, #001280)' : 'var(--panel, rgba(255,255,255,0.04))',
                      color: settingsSubTab === 'profile' ? '#fff' : 'var(--white, #fff)',
                      fontSize: '0.78rem',
                      fontWeight: settingsSubTab === 'profile' ? 700 : 500,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span><i className="fa-solid fa-user" aria-hidden="true" /></span> Profile Information
                  </button>
                  <button
                    type="button"
                    className={`dash-pill-btn ${settingsSubTab === 'settings' ? 'active' : ''}`}
                    onClick={() => {
                      setSettingsSubTab('settings');
                      if (typeof window !== 'undefined') window.history.replaceState(null, '', '/dashboard?tab=settings');
                    }}
                    style={{
                      padding: '0.45rem 1rem',
                      borderRadius: 20,
                      border: settingsSubTab === 'settings' ? '1px solid #FF8A00' : '1px solid var(--border, rgba(255,255,255,0.12))',
                      background: settingsSubTab === 'settings' ? 'linear-gradient(135deg, #FF8A00, #B35C00)' : 'var(--panel, rgba(255,255,255,0.04))',
                      color: settingsSubTab === 'settings' ? '#fff' : 'var(--white, #fff)',
                      fontSize: '0.78rem',
                      fontWeight: settingsSubTab === 'settings' ? 700 : 500,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span><i className="fa-solid fa-gear" aria-hidden="true" /></span> Account &amp; Security
                  </button>
                  <button
                    type="button"
                    className={`dash-pill-btn ${settingsSubTab === 'all' ? 'active' : ''}`}
                    onClick={() => {
                      setSettingsSubTab('all');
                      if (typeof window !== 'undefined') window.history.replaceState(null, '', '/dashboard?tab=settings');
                    }}
                    style={{
                      padding: '0.45rem 0.9rem',
                      borderRadius: 20,
                      border: settingsSubTab === 'all' ? '1px solid #1428FF' : '1px solid var(--border, rgba(255,255,255,0.08))',
                      background: settingsSubTab === 'all' ? 'rgba(20,40,255,0.16)' : 'var(--panel, rgba(255,255,255,0.03))',
                      color: 'var(--white, #fff)',
                      fontSize: '0.78rem',
                      fontWeight: settingsSubTab === 'all' ? 700 : 500,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    Show All
                  </button>
                </div>
              </div>

              {/* Administrative Workspace Switcher Card (for Admins) */}
              {availableWorkspaces.some((w) => w.id === 'admin') && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(20,40,255,0.12), rgba(255,138,0,0.12))',
                  border: '1px solid rgba(255,138,0,0.35)',
                  borderRadius: 10,
                  padding: '1.25rem 1.5rem',
                  marginBottom: '1.5rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '1rem'
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, fontSize: '0.95rem', color: '#FFB800' }}>
                      <span><i className="fa-solid fa-bolt" aria-hidden="true" /></span> Admin Workspace Console
                    </div>
                    <p style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.75)', marginTop: '0.25rem', margin: 0, lineHeight: 1.5 }}>
                      You have administrator access. Switch to the Admin Console to manage students, courses, disbursements, and permissions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSwitchWorkspace('admin')}
                    style={{
                      background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 8,
                      padding: '0.6rem 1.3rem',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      boxShadow: '0 4px 15px rgba(255,138,0,0.35)'
                    }}
                  >
                    <span><i className="fa-solid fa-bolt" aria-hidden="true" /></span> Switch to Admin Console <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                  </button>
                </div>
              )}

              {settingsMsg && (
                <div style={{
                  padding: '0.75rem 1rem',
                  borderRadius: 6,
                  marginBottom: '1rem',
                  fontSize: '0.78rem',
                  background: settingsMsg.type === 'success' ? 'rgba(0,200,100,0.1)' : 'rgba(255,80,80,0.1)',
                  color: settingsMsg.type === 'success' ? '#00c864' : '#ff7070',
                  border: `1px solid ${settingsMsg.type === 'success' ? 'rgba(0,200,100,0.3)' : 'rgba(255,80,80,0.3)'}`
                }}>
                  {settingsMsg.text}
                </div>
              )}

              <div style={{
                display: 'grid',
                gridTemplateColumns: settingsSubTab === 'all' ? 'repeat(auto-fit, minmax(320px, 1fr))' : '1fr',
                gap: '1.5rem'
              }}>
                {/* Profile Form */}
                {(settingsSubTab === 'profile' || settingsSubTab === 'all') && (
                  <form
                  onSubmit={handleSaveSettings}
                  style={{
                    background: '#0D1526',
                    border: '1px solid rgba(20,40,255,0.2)',
                    borderRadius: 10,
                    padding: '1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1rem'
                  }}
                >
                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, borderBottom: '1px solid rgba(200,215,240,0.1)', paddingBottom: '0.5rem' }}>
                    Personal &amp; Location Information
                  </h3>

                  {/* Registered Legal Name (Locked / Cannot be edited) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span>First Name</span>
                        <span style={{ fontSize: '0.65rem', color: 'rgba(200,215,240,0.5)' }}><i className="fa-solid fa-lock" aria-hidden="true" /></span>
                      </label>
                      <input
                        type="text"
                        value={userData?.first_name || settingsForm.firstName}
                        disabled
                        title="Registered legal name cannot be edited"
                        style={{
                          width: '100%',
                          background: 'rgba(200,215,240,0.04)',
                          border: '1px solid rgba(200,215,240,0.12)',
                          borderRadius: 6,
                          padding: '0.55rem',
                          color: 'rgba(200,215,240,0.6)',
                          fontSize: '0.78rem',
                          marginTop: 4,
                          cursor: 'not-allowed'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span>Last Name</span>
                        <span style={{ fontSize: '0.65rem', color: 'rgba(200,215,240,0.5)' }}><i className="fa-solid fa-lock" aria-hidden="true" /></span>
                      </label>
                      <input
                        type="text"
                        value={userData?.last_name || settingsForm.lastName}
                        disabled
                        title="Registered legal name cannot be edited"
                        style={{
                          width: '100%',
                          background: 'rgba(200,215,240,0.04)',
                          border: '1px solid rgba(200,215,240,0.12)',
                          borderRadius: 6,
                          padding: '0.55rem',
                          color: 'rgba(200,215,240,0.6)',
                          fontSize: '0.78rem',
                          marginTop: 4,
                          cursor: 'not-allowed'
                        }}
                      />
                    </div>
                  </div>
                  <p style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.55)', margin: '-0.3rem 0 0.2rem', lineHeight: 1.45 }}>
                    <i className="fa-solid fa-lock" aria-hidden="true" /> Registered legal name cannot be edited after onboarding. Contact <a href="mailto:info@node.sofegroup.com" style={{ color: '#FF8A00', textDecoration: 'underline' }}>info@node.sofegroup.com</a> to update.
                  </p>

                  <div>
                    <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Phone Number</label>
                    <input
                      type="text"
                      value={settingsForm.phone}
                      onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                      style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                    />
                  </div>

                  {/* Location Information: Country and State */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Country</label>
                      <input
                        type="text"
                        value={settingsForm.country || 'Nigeria'}
                        onChange={(e) => setSettingsForm({ ...settingsForm, country: e.target.value })}
                        style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>State / City</label>
                      <input
                        type="text"
                        value={settingsForm.state || ''}
                        placeholder="e.g. Lagos, Abuja, Enugu"
                        onChange={(e) => setSettingsForm({ ...settingsForm, state: e.target.value })}
                        style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                      />
                    </div>
                  </div>

                  {/* Campus Node (Selected during registration) with WhatsApp Community or Request Card */}
                  {(() => {
                    const matchedChapter = chapters.find(
                      (c) =>
                        (settingsForm.nodeLabel && c.name?.toLowerCase().trim() === settingsForm.nodeLabel?.toLowerCase().trim()) ||
                        (myChapter && c.id === myChapter.id) ||
                        (userData?.chapter_id && c.id === userData.chapter_id) ||
                        (userData?.node_label && c.name?.toLowerCase().trim() === userData.node_label?.toLowerCase().trim())
                    );
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        <div>
                          <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', display: 'block', marginBottom: 4 }}>
                            Campus Node / Institution
                          </label>
                          <select
                            value={
                              chapters.some((c) => c.name?.toLowerCase().trim() === settingsForm.nodeLabel?.toLowerCase().trim())
                                ? settingsForm.nodeLabel
                                : (showCustomCampusInput || (settingsForm.nodeLabel && settingsForm.nodeLabel !== 'online') ? '__custom__' : (settingsForm.nodeLabel === 'online' ? 'Online / Global Node' : ''))
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__custom__') {
                                setShowCustomCampusInput(true);
                                setSettingsForm({ ...settingsForm, nodeLabel: '' });
                              } else {
                                setShowCustomCampusInput(false);
                                setSettingsForm({ ...settingsForm, nodeLabel: val });
                                const matched = chapters.find((c) => c.name?.toLowerCase().trim() === val.toLowerCase().trim());
                                if (matched) setMyChapter(matched);
                              }
                            }}
                            style={{
                              width: '100%',
                              background: '#080E1A',
                              border: '1px solid rgba(20,40,255,0.25)',
                              borderRadius: 6,
                              padding: '0.55rem',
                              color: '#fff',
                              fontSize: '0.78rem',
                              marginTop: 4,
                              cursor: 'pointer'
                            }}
                          >
                            <option value="">-- Select Active Campus Node --</option>
                            <option value="Online / Global Node">Online / Global Node (Virtual)</option>
                            {chapters.filter((c) => c.active !== false).map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name} {c.state ? `(${c.state})` : ''}
                              </option>
                            ))}
                            <option value="__custom__">➕ Other / Not Listed (Type campus name)</option>
                          </select>

                          {/* Custom campus input when 'Other' selected or custom node entered */}
                          {(showCustomCampusInput || (settingsForm.nodeLabel && !chapters.some((c) => c.name?.toLowerCase().trim() === settingsForm.nodeLabel?.toLowerCase().trim()) && settingsForm.nodeLabel !== 'Online / Global Node' && settingsForm.nodeLabel !== 'online')) && (
                            <div style={{ marginTop: '0.6rem' }}>
                              <label style={{ fontSize: '0.7rem', color: '#FFB800', fontWeight: 600 }}>
                                Enter Your Campus / Institution Name:
                              </label>
                              <input
                                type="text"
                                value={settingsForm.nodeLabel}
                                onChange={(e) => setSettingsForm({ ...settingsForm, nodeLabel: e.target.value })}
                                placeholder="e.g. University of Benin, Covenant University..."
                                style={{
                                  width: '100%',
                                  background: '#080E1A',
                                  border: '1px solid rgba(255,138,0,0.35)',
                                  borderRadius: 6,
                                  padding: '0.55rem',
                                  color: '#fff',
                                  fontSize: '0.78rem',
                                  marginTop: 4
                                }}
                              />
                            </div>
                          )}
                          <span style={{ fontSize: '0.66rem', color: 'rgba(200,215,240,0.5)', marginTop: 4, display: 'block' }}>
                            Choose from existing verified chapters or type your campus to request a community chapter.
                          </span>
                        </div>

                        {/* Campus Node WhatsApp Community or Request to Start a Node */}
                        {matchedChapter && matchedChapter.whatsapp_link ? (
                          <div style={{
                            background: 'rgba(37,211,102,0.08)',
                            border: '1px solid rgba(37,211,102,0.3)',
                            borderRadius: 8,
                            padding: '0.85rem 1rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '0.75rem'
                          }}>
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#25D366', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                <i className="fa-brands fa-whatsapp" aria-hidden="true" /> {matchedChapter.name} WhatsApp Node
                              </div>
                              <p style={{ fontSize: '0.7rem', color: 'rgba(200,215,240,0.7)', margin: '0.2rem 0 0 0', lineHeight: 1.45 }}>
                                Your official university campus chapter is active. Connect with local peers and attend events.
                              </p>
                            </div>
                            <a
                              href={matchedChapter.whatsapp_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                background: '#25D366',
                                color: '#062f1a',
                                fontWeight: 700,
                                fontSize: '0.74rem',
                                padding: '0.45rem 1rem',
                                borderRadius: 20,
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                boxShadow: '0 2px 10px rgba(37,211,102,0.3)'
                              }}
                            >
                              <i className="fa-brands fa-whatsapp" aria-hidden="true" /> Join WhatsApp Node <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                            </a>
                          </div>
                        ) : (
                          <div style={{
                            background: 'rgba(255,138,0,0.08)',
                            border: '1px solid rgba(255,138,0,0.25)',
                            borderRadius: 8,
                            padding: '0.85rem 1rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '0.75rem'
                          }}>
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#FFB800', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                <i className="fa-solid fa-bullhorn" aria-hidden="true" /> No Active Node on Your Campus Yet?
                              </div>
                              <p style={{ fontSize: '0.7rem', color: 'rgba(200,215,240,0.7)', margin: '0.2rem 0 0 0', lineHeight: 1.45 }}>
                                {settingsForm.nodeLabel && settingsForm.nodeLabel.toLowerCase() !== 'online' ? `No official chapter is registered for "${settingsForm.nodeLabel}" yet.` : 'No official chapter registered for your campus yet.'} You can apply to be a Campus Node Lead and pioneer your school's node!
                              </p>
                            </div>
                            <a
                              href={`https://wa.me/2349034201114?text=${encodeURIComponent(`Hello Sofe Admin, I would like to request to start a Sofe Node chapter at my campus: ${settingsForm.nodeLabel || 'my institution'}. My name is ${fullName}.`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                                color: '#fff',
                                fontWeight: 700,
                                fontSize: '0.74rem',
                                padding: '0.45rem 1rem',
                                borderRadius: 20,
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                boxShadow: '0 2px 10px rgba(255,138,0,0.3)'
                              }}
                            >
                              <i className="fa-solid fa-rocket" aria-hidden="true" /> Request to Start a Node <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Social Profiles & Web3 Skills */}
                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, borderBottom: '1px solid rgba(200,215,240,0.1)', paddingBottom: '0.5rem', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <i className="fa-solid fa-globe" style={{ color: '#6b8cff' }} aria-hidden="true" /> Social Profiles &amp; Web3 Skills
                  </h3>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <i className="fa-brands fa-x-twitter" aria-hidden="true" /> X (Twitter) Username
                      </label>
                      <input
                        type="text"
                        placeholder="@username"
                        value={settingsForm.xHandle || ''}
                        onChange={(e) => setSettingsForm({ ...settingsForm, xHandle: e.target.value })}
                        style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <i className="fa-brands fa-linkedin" aria-hidden="true" /> LinkedIn Username / URL
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. username or in/username"
                        value={settingsForm.linkedinUsername || ''}
                        onChange={(e) => setSettingsForm({ ...settingsForm, linkedinUsername: e.target.value })}
                        style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <i className="fa-solid fa-screwdriver-wrench" aria-hidden="true" /> Skills &amp; Areas of Expertise
                    </label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Solidity, Smart Contract Auditing, Community Management, UI/UX Design, Rust, Technical Writing"
                      value={settingsForm.skills || ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, skills: e.target.value })}
                      style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4, resize: 'vertical' }}
                    />
                    <span style={{ fontSize: '0.66rem', color: 'rgba(200,215,240,0.5)', marginTop: 2, display: 'block' }}>
                      Enter skills separated by commas. These will be highlighted on your verified certificates and talent profile.
                    </span>
                  </div>

                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, borderBottom: '1px solid rgba(200,215,240,0.1)', paddingBottom: '0.5rem', marginTop: '0.5rem' }}>
                    Bank Settlement Details (NGN)
                  </h3>

                  <div>
                    <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Bank Name</label>
                    <input
                      type="text"
                      value={settingsForm.bankName}
                      placeholder="e.g. Access Bank, GTBank, Kuda, OPay, PalmPay"
                      onChange={(e) => setSettingsForm({ ...settingsForm, bankName: e.target.value })}
                      style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Account Number</label>
                      <input
                        type="text"
                        value={settingsForm.accNumber}
                        placeholder="10 digits"
                        maxLength={10}
                        onChange={(e) => setSettingsForm({ ...settingsForm, accNumber: e.target.value })}
                        style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span>Account Name</span>
                        <span style={{ fontSize: '0.65rem', color: 'rgba(200,215,240,0.5)' }}><i className="fa-solid fa-lock" aria-hidden="true" /></span>
                      </label>
                      <input
                        type="text"
                        value={fullName.toUpperCase() || 'REGISTERED ACCOUNT NAME'}
                        disabled
                        title="Auto-filled from your registered name — cannot be edited."
                        style={{
                          width: '100%',
                          background: 'rgba(200,215,240,0.04)',
                          border: '1px solid rgba(200,215,240,0.12)',
                          borderRadius: 6,
                          padding: '0.55rem',
                          color: 'rgba(200,215,240,0.6)',
                          fontSize: '0.78rem',
                          marginTop: 4,
                          cursor: 'not-allowed'
                        }}
                      />
                    </div>
                  </div>
                  <span style={{ fontSize: '0.66rem', color: 'rgba(200,215,240,0.5)', marginTop: -6, display: 'block' }}>
                    Auto-filled from your registered name — cannot be edited.
                  </span>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    style={{
                      background: '#1428FF',
                      border: 'none',
                      color: '#fff',
                      borderRadius: 6,
                      padding: '0.65rem',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      marginTop: '0.5rem'
                    }}
                  >
                    {savingSettings ? 'Saving...' : 'Save Settings'}
                  </button>
                </form>
                )}

                {/* Sign-in Methods & Password Form */}
                {(settingsSubTab === 'settings' || settingsSubTab === 'all') && (
                <div
                  style={{
                    background: '#0D1526',
                    border: '1px solid rgba(20,40,255,0.2)',
                    borderRadius: 10,
                    padding: '1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1.15rem',
                    height: 'fit-content'
                  }}
                >
                  <div>
                    <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0 }}>
                      Sign-in Methods &amp; Security
                    </h3>
                    <p style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.65)', marginTop: '0.3rem', lineHeight: 1.5 }}>
                      Manage how you sign in to Sofe Node. Add backup methods so you always have access.
                    </p>
                  </div>

                  {/* Connected Sign-In Options */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    {/* Option 1: Google Sign-in */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.75rem 0.95rem',
                      background: '#080E1A',
                      border: '1px solid rgba(20,40,255,0.2)',
                      borderRadius: 8
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.06)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <svg width="18" height="18" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                          </svg>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--white, #fff)' }}>Google Sign-In</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.6))' }}>
                            {currentUser?.providerData?.find(p => p.providerId === 'google.com')?.email || (currentUser?.providerData?.some(p => p.providerId === 'google.com') ? currentUser?.email : 'Not connected')}
                          </div>
                        </div>
                      </div>
                      <div>
                        {currentUser?.providerData?.some(p => p.providerId === 'google.com') ? (
                          <span style={{
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            padding: '0.22rem 0.55rem',
                            borderRadius: 12,
                            background: 'rgba(0,200,100,0.15)',
                            border: '1px solid rgba(0,200,100,0.35)',
                            color: '#00c864',
                            whiteSpace: 'nowrap'
                          }}>
                            ✓ Connected
                          </span>
                        ) : (
                          <span style={{
                            fontSize: '0.65rem',
                            fontWeight: 600,
                            padding: '0.22rem 0.55rem',
                            borderRadius: 12,
                            background: 'rgba(200,215,240,0.06)',
                            color: 'rgba(200,215,240,0.5)',
                            whiteSpace: 'nowrap'
                          }}>
                            Not Linked
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Option 2: Email & Password */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.75rem 0.95rem',
                      background: '#080E1A',
                      border: '1px solid rgba(20,40,255,0.2)',
                      borderRadius: 8
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: 'rgba(20,40,255,0.12)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1rem',
                          flexShrink: 0
                        }}>
                          <i className="fa-solid fa-key" style={{ color: '#FFB800' }} aria-hidden="true" />
                        </div>
                        <div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--white, #fff)' }}>Email &amp; Password</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--muted, rgba(200,215,240,0.6))' }}>
                            {currentUser?.email}
                          </div>
                        </div>
                      </div>
                      <div>
                        {currentUser?.providerData?.some(p => p.providerId === 'password') ? (
                          <span style={{
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            padding: '0.22rem 0.55rem',
                            borderRadius: 12,
                            background: 'rgba(0,200,100,0.15)',
                            border: '1px solid rgba(0,200,100,0.35)',
                            color: '#00c864',
                            whiteSpace: 'nowrap'
                          }}>
                            ✓ Active
                          </span>
                        ) : (
                          <span style={{
                            fontSize: '0.65rem',
                            fontWeight: 600,
                            padding: '0.22rem 0.55rem',
                            borderRadius: 12,
                            background: 'rgba(255,138,0,0.12)',
                            border: '1px solid rgba(255,138,0,0.3)',
                            color: '#FFB800',
                            whiteSpace: 'nowrap'
                          }}>
                            Not Set
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Password Feedback */}
                  {pwdMsg && (
                    <div style={{
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      fontSize: '0.74rem',
                      background: pwdMsg.type === 'success' ? 'rgba(0,200,100,0.12)' : 'rgba(255,80,80,0.12)',
                      color: pwdMsg.type === 'success' ? '#00c864' : '#ff7070',
                      border: `1px solid ${pwdMsg.type === 'success' ? 'rgba(0,200,100,0.3)' : 'rgba(255,80,80,0.3)'}`
                    }}>
                      {pwdMsg.text}
                    </div>
                  )}

                  {/* Password setup notice for Google-only users */}
                  {!currentUser?.providerData?.some(p => p.providerId === 'password') && (
                    <div style={{
                      background: 'rgba(20,40,255,0.06)',
                      border: '1px solid rgba(20,40,255,0.22)',
                      borderRadius: 8,
                      padding: '0.95rem'
                    }}>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#FFB800', marginBottom: '0.3rem' }}>
                        <i className="fa-solid fa-plus" aria-hidden="true" /> Add a password to your account
                      </div>
                      <p style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', lineHeight: 1.5, margin: 0 }}>
                        Currently you sign in with Google. Set a password as a backup so you can access your account even if Google is unavailable.
                      </p>
                      <button
                        type="button"
                        onClick={handleSendPasswordReset}
                        disabled={pwdLoading}
                        style={{
                          marginTop: '0.75rem',
                          background: '#1428FF',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 6,
                          padding: '0.45rem 1rem',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {pwdLoading ? 'Sending link...' : 'Send password setup link →'}
                      </button>
                    </div>
                  )}

                  {/* Change Password Form */}
                  <form onSubmit={handleUpdatePassword} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, borderTop: '1px solid rgba(200,215,240,0.1)', paddingTop: '0.85rem' }}>
                      Change Account Password
                    </div>

                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Current Password</label>
                      <input
                        type="password"
                        value={pwdForm.oldPwd}
                        onChange={(e) => setPwdForm({ ...pwdForm, oldPwd: e.target.value })}
                        placeholder="Enter current password"
                        style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                      <div>
                        <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>New Password</label>
                        <input
                          type="password"
                          value={pwdForm.newPwd}
                          onChange={(e) => setPwdForm({ ...pwdForm, newPwd: e.target.value })}
                          placeholder="Min 8 characters"
                          style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Repeat Password</label>
                        <input
                          type="password"
                          value={pwdForm.repeatPwd}
                          onChange={(e) => setPwdForm({ ...pwdForm, repeatPwd: e.target.value })}
                          placeholder="Repeat new password"
                          style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.55rem', color: '#fff', fontSize: '0.78rem', marginTop: 4 }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.3rem' }}>
                      <button
                        type="button"
                        onClick={handleSendPasswordReset}
                        disabled={pwdLoading}
                        style={{ background: 'none', border: 'none', color: '#FF8A00', fontSize: '0.72rem', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                      >
                        Forgot password? Send reset link →
                      </button>

                      <button
                        type="submit"
                        disabled={pwdLoading}
                        style={{
                          background: '#1428FF',
                          border: '1px solid #1428FF',
                          color: '#fff',
                          borderRadius: 6,
                          padding: '0.5rem 1rem',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {pwdLoading ? 'Updating...' : 'Update Password'}
                      </button>
                    </div>
                  </form>
                </div>
                )}
              </div>

              {/* Danger Zone (Delete Account - MUST BE LAST) */}
              {(settingsSubTab === 'settings' || settingsSubTab === 'all') && (
                <div style={{
                  marginTop: '2rem',
                  background: 'rgba(255,60,60,0.05)',
                  border: '1px solid rgba(255,80,80,0.3)',
                  borderRadius: 10,
                  padding: '1.5rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#ff6060', fontWeight: 800, fontSize: '0.95rem' }}>
                    <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> Danger Zone
                  </div>
                  <p style={{ fontSize: '0.78rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.4rem', lineHeight: 1.55 }}>
                    Deleting your account is permanent and cannot be undone. All your course progress, certificates, rewards, and affiliate earnings will be permanently erased.
                  </p>
                  <button
                    type="button"
                    onClick={handleDeleteAccount}
                    style={{
                      marginTop: '1rem',
                      background: 'rgba(255,60,60,0.15)',
                      border: '1px solid rgba(255,80,80,0.5)',
                      color: '#ff7070',
                      borderRadius: 6,
                      padding: '0.55rem 1.25rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <i className="fa-solid fa-trash-can" aria-hidden="true" /> Delete My Account
                  </button>
                </div>
              )}
            </section>
          )}
          {/* ═══════════════════════════════════════════ */}
          {/* ── WORKSPACE PANELS: PROTOCOL CONSOLE ── */}
          {/* ═══════════════════════════════════════════ */}

          {/* PROTOCOL TAB 1: ACTIVE BOUNTIES */}
          {activeTab === 'protocol-bounties' && (
            <section>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: '#1428FF', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    <i className="fa-solid fa-globe" aria-hidden="true" /> Protocol Talent Operations
                  </div>
                  <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Protocol Bounties Console</h2>
                  <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                    Deploy Web3 bounties, fund developer challenges, and source verified talent across Sofe Node chapters.
                  </p>
                </div>
                <button
                  onClick={() => setShowCreateBountyModal(true)}
                  style={{
                    background: 'linear-gradient(135deg, #1428FF, #0014C8)',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.2)',
                    borderRadius: 8,
                    padding: '0.65rem 1.4rem',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 4px 16px rgba(20,40,255,0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <span>+</span> Create New Bounty
                </button>
              </div>

              {/* Protocol Metrics Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
                <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 10, padding: '1.2rem' }}>
                  <div style={{ fontSize: '0.68rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Total Bounties</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--white, #fff)', marginTop: '0.3rem' }}>{protocolBounties.length}</div>
                </div>
                <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 10, padding: '1.2rem' }}>
                  <div style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 600 }}>Active / Open</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#00c864', marginTop: '0.3rem' }}>
                    {protocolBounties.filter((b) => b.status === 'open').length}
                  </div>
                </div>
                <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 10, padding: '1.2rem' }}>
                  <div style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 600 }}>Total Applicants</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#FFB800', marginTop: '0.3rem' }}>{protocolApplicants.length}</div>
                </div>
                <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 10, padding: '1.2rem' }}>
                  <div style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 600 }}>Capital Deployed</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#7096FF', marginTop: '0.3rem' }}>
                    ${protocolBounties.reduce((sum, b) => sum + (Number(b.reward_usd) || 0), 0).toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Bounties Listing */}
              <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.5rem' }}>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '1rem', borderBottom: '1px solid rgba(200,215,240,0.1)', paddingBottom: '0.6rem' }}>
                  Protocol Bounties Pool
                </h3>

                {protocolLoading ? (
                  <div style={{ textAlign: 'center', padding: '3rem', color: 'rgba(200,215,240,0.6)' }}>
                    Loading bounties...
                  </div>
                ) : protocolBounties.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '3rem 1.5rem', background: '#080E1A', borderRadius: 8 }}>
                    <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem', color: '#FF8A00' }}><i className="fa-solid fa-bullseye" aria-hidden="true" /></div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.3rem' }}>No Active Bounties Published Yet</div>
                    <p style={{ color: 'rgba(200,215,240,0.6)', fontSize: '0.78rem', maxWidth: 450, margin: '0 auto 1.25rem' }}>
                      Publish a bounty to tap into hundreds of certified smart contract developers, frontend builders, and technical researchers.
                    </p>
                    <button
                      onClick={() => setShowCreateBountyModal(true)}
                      style={{
                        background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                        border: 'none',
                        color: '#fff',
                        borderRadius: 6,
                        padding: '0.55rem 1.2rem',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      + Create First Bounty
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
                    {protocolBounties.map((b) => (
                      <div key={b.id} style={{ background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 10, padding: '1.25rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                            <span style={{
                              background: b.category === 'dev' ? 'rgba(20,40,255,0.25)' : 'rgba(255,138,0,0.2)',
                              color: b.category === 'dev' ? '#7096FF' : '#FFB800',
                              border: `1px solid ${b.category === 'dev' ? 'rgba(20,40,255,0.5)' : 'rgba(255,138,0,0.5)'}`,
                              borderRadius: 4,
                              padding: '0.15rem 0.5rem',
                              fontSize: '0.66rem',
                              fontWeight: 700,
                              textTransform: 'uppercase'
                            }}>
                              {b.category || 'General'}
                            </span>
                            <span style={{ fontSize: '0.74rem', color: b.status === 'open' ? '#00c864' : '#FFB800', fontWeight: 700 }}>
                              ● {b.status?.toUpperCase() || 'OPEN'}
                            </span>
                          </div>
                          <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.35rem' }}>{b.title}</h4>
                          <p style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.7)', lineHeight: 1.4, marginBottom: '0.75rem', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {b.description || 'No description provided.'}
                          </p>
                        </div>
                        <div style={{ borderTop: '1px solid rgba(200,215,240,0.08)', paddingTop: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontSize: '0.62rem', color: 'rgba(200,215,240,0.5)', textTransform: 'uppercase' }}>Reward</div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#00c864' }}>
                              ${(Number(b.reward_usd) || 0).toLocaleString()}
                            </div>
                          </div>
                          <button
                            onClick={() => setActiveTab('protocol-review')}
                            style={{
                              background: '#1428FF',
                              border: '1px solid #1428FF',
                              color: '#fff',
                              borderRadius: 6,
                              padding: '0.4rem 0.8rem',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Review ({protocolApplicants.filter((a) => a.bounty_id === b.id).length})
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* PROTOCOL TAB 2: REVIEW TALENT APPLICANTS */}
          {activeTab === 'protocol-review' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#1428FF', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Talent Submissions & Milestone Review
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Review Developer Deliverables</h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                  Inspect submissions, test code implementations, and approve reward disbursements.
                </p>
              </div>

              <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.5rem' }}>
                {protocolApplicants.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '3rem', color: 'rgba(200,215,240,0.6)' }}>
                    No applicant deliverables pending review at this time.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {protocolApplicants.map((app, idx) => (
                      <div key={app.id || idx} style={{ background: '#080E1A', border: '1px solid rgba(20,40,255,0.18)', borderRadius: 8, padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{app.applicant_name || app.applicant_email || 'Verified Sofian Builder'}</div>
                          <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.2rem' }}>
                            Applied for: <strong>{app.bounty_title || 'Web3 Engineering Bounty'}</strong>
                          </div>
                          {app.repo_url && (
                            <a href={app.repo_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.72rem', color: '#7096FF', textDecoration: 'underline', marginTop: '0.25rem', display: 'inline-block' }}>
                              <i className="fa-solid fa-link" aria-hidden="true" /> View GitHub / Deliverable
                            </a>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span style={{ fontSize: '0.72rem', background: 'rgba(255,138,0,0.15)', color: '#FFB800', border: '1px solid rgba(255,138,0,0.3)', borderRadius: 4, padding: '0.25rem 0.55rem', fontWeight: 600 }}>
                            {app.status || 'Under Review'}
                          </span>
                          <button
                            onClick={async () => {
                              try {
                                if (app.id) {
                                  await updateDoc(doc(db, 'bounty_applications', app.id), {
                                    status: 'approved',
                                    approved_at: serverTimestamp()
                                  });
                                }
                                const targetUid = app.applicant_uid || app.user_id;
                                if (targetUid) {
                                  const uSnap = await getDoc(doc(db, 'users', targetUid));
                                  const uD = uSnap.exists() ? uSnap.data() : {};
                                  const newWins = (Number(uD.bountyWinsCount || uD.bounty_wins_count || 0)) + 1;
                                  const rewardUsd = Number(app.reward_usd || 100);
                                  const rewardNgn = rewardUsd * 1500;

                                  await updateDoc(doc(db, 'users', targetUid), {
                                    bountyWinsCount: newWins,
                                    bounty_wins_count: newWins,
                                    wallet_balance: increment(rewardNgn),
                                    pendingCelebration: {
                                      type: 'bounty',
                                      title: app.bounty_title || 'Web3 Engineering Bounty',
                                      reward_usd: rewardUsd,
                                      reward_ngn: rewardNgn,
                                      multiplierCount: newWins,
                                      multiplierText: `${newWins}X Bounty Winner`,
                                      timestamp: Date.now()
                                    }
                                  });

                                  await addDoc(collection(db, 'notifications'), {
                                    user_id: targetUid,
                                    type: 'bounty',
                                    title: '🎯 Protocol Bounty Approved & Won!',
                                    message: `Your deliverable for "${app.bounty_title || 'Bounty'}" has been approved! You earned $${rewardUsd} (₦${rewardNgn.toLocaleString('en-NG')}) and your ${newWins}X Bounty Winner status is now active.`,
                                    read: false,
                                    created_at: serverTimestamp()
                                  });
                                }
                                setPayoutToast(`✓ Deliverable for ${app.applicant_name || 'applicant'} approved! Reward disbursed.`);
                                setTimeout(() => setPayoutToast(null), 4000);
                                setProtocolApplicants((prev) => prev.map((a) => a.id === app.id ? { ...a, status: 'approved' } : a));
                              } catch (err) {
                                alert('Error approving deliverable: ' + err.message);
                              }
                            }}
                            style={{ background: '#10b981', border: 'none', color: '#fff', borderRadius: 6, padding: '0.35rem 0.8rem', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                          >
                            ✓ Approve
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* PROTOCOL TAB 3: ECOSYSTEM ANALYTICS */}
          {activeTab === 'protocol-analytics' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#1428FF', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Ecosystem Growth & Impact
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Protocol Ecosystem Reach</h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                  Track adoption metrics, developer talent pipeline conversion, and grant efficiency across 50+ African university nodes.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.5rem' }}>
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.6rem' }}>Regional Developer Footprint</h4>
                  <p style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.7)', marginBottom: '1rem' }}>Active applicants across key African technical hubs:</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.76rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>🇳🇬 Nigeria (UNILAG, UNN, OAU, FUTA)</span>
                      <strong style={{ color: '#00c864' }}>68%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>🇰🇪 Kenya (UoN, Strathmore)</span>
                      <strong style={{ color: '#7096FF' }}>18%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>🇬🇭 Ghana (UG Legon, KNUST)</span>
                      <strong style={{ color: '#FFB800' }}>10%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span><i className="fa-solid fa-globe" aria-hidden="true" /> Other African Chapters</span>
                      <strong style={{ color: '#aaa' }}>4%</strong>
                    </div>
                  </div>
                </div>

                <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.5rem' }}>
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.6rem' }}>Completion Velocity</h4>
                  <p style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.7)', marginBottom: '1rem' }}>Average deliverable lifecycle on Sofe Node:</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.76rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Average Time to First Submission:</span>
                      <strong style={{ color: '#FFB800' }}>4.2 Days</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Acceptance & Pass Rate:</span>
                      <strong style={{ color: '#00c864' }}>92.4%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Community Bounty Retention:</span>
                      <strong style={{ color: '#7096FF' }}>84.1%</strong>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ═══════════════════════════════════════════ */}
          {/* ── WORKSPACE PANELS: NODE COMMAND ── */}
          {/* ═══════════════════════════════════════════ */}

          {/* ═══════════════════════════════════════════ */}
          {/* ── WORKSPACE PANELS: REGIONAL LEAD COMMAND ── */}
          {/* ═══════════════════════════════════════════ */}
          {activeTab === 'regional-analytics' && (() => {
            const isSuperAdminViewer =
              ['admin@sofenode.com', 'admin@sofegroup.com', 'superadmin@sofenode.com'].includes(userData?.email?.toLowerCase()) ||
              userData?.role === 'admin' ||
              userData?.admin_role === 'super_admin';
            const availableCountries = Array.from(
              new Set([
                'All Africa',
                'Nigeria',
                'Kenya',
                'Ghana',
                'South Africa',
                ...chapterLeaderboard.map((c) => String(c.country || 'Nigeria').trim()).filter(Boolean),
              ])
            );
            const regionCountry = isSuperAdminViewer
              ? (regionalCountryFilter || 'Nigeria')
              : (String(userData?.region_country || 'Nigeria').trim() || 'Nigeria');
            const scopedChapters = chapterLeaderboard.filter((c) => {
              if (!regionCountry || regionCountry.toLowerCase() === 'all africa') return true;
              return String(c.country || 'Nigeria').toLowerCase() === regionCountry.toLowerCase();
            });
            const regMembers = scopedChapters.reduce((s, c) => s + (c.membersCount || 0), 0);
            const regVerified = scopedChapters.reduce((s, c) => s + (c.verifiedCount || 0), 0);
            const regVerifiedPct = regMembers > 0 ? Math.round((regVerified / regMembers) * 100) : 0;
            const regGrads = scopedChapters.reduce((s, c) => s + (c.foundationCertifiedCount || 0), 0);
            const regPaid = scopedChapters.reduce((s, c) => s + (c.paidStudentsCount || 0), 0);
            const regTreasury = scopedChapters.reduce((s, c) => s + (c.treasury_balance || 0), 0);
            return (
              <section>
                <div style={{ marginBottom: '1.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      <i className="fa-solid fa-map-location-dot" aria-hidden="true" /> Regional Lead Command
                    </div>
                    <h2 style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '0.2rem' }}>
                      {regionCountry} Chapters Overview
                    </h2>
                    <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                      Combined performance across every Sofe Node campus chapter in {regionCountry}.
                    </p>
                  </div>
                  {isSuperAdminViewer && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <label htmlFor="regionalCountrySelect" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'rgba(200,215,240,0.75)' }}>Country:</label>
                      <select
                        id="regionalCountrySelect"
                        value={regionCountry}
                        onChange={(e) => setRegionalCountryFilter(e.target.value)}
                        style={{
                          padding: '0.45rem 0.7rem',
                          borderRadius: 8,
                          background: 'var(--panel, #0D1526)',
                          border: '1px solid rgba(16,185,129,0.4)',
                          color: 'var(--white, #fff)',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                        }}
                      >
                        {availableCountries.map((countryName) => (
                          <option key={countryName} value={countryName}>{countryName}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.85rem', marginBottom: '1.25rem' }}>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(16,185,129,0.28)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Active Chapters</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#10b981', marginTop: '0.25rem' }}>{scopedChapters.length} <span style={{ fontSize: '0.76rem', opacity: 0.7 }}>/ 10</span></div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Total Members</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#5B8CFF', marginTop: '0.25rem' }}>{regMembers}</div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Email Verified</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#10b981', marginTop: '0.25rem' }}>{regVerified} <span style={{ fontSize: '0.76rem', opacity: 0.8 }}>({regVerifiedPct}%)</span></div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(255,138,0,0.25)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Foundation Grads</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#FF8A00', marginTop: '0.25rem' }}>{regGrads}</div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(167,139,250,0.3)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Paid Students</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#a78bfa', marginTop: '0.25rem' }}>{regPaid}</div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Combined Treasury</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#F59E0B', marginTop: '0.25rem' }}>₦{regTreasury.toLocaleString('en-NG')}</div>
                  </div>
                </div>

                <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 12, padding: '1.15rem 1.3rem', marginBottom: '1.25rem' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.75rem' }}>Q1 2027 National Targets ({regionCountry})</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1rem' }}>
                    {[
                      { label: 'Active Chapters', val: scopedChapters.length, target: 10, color: '#10b981' },
                      { label: 'Total Members', val: regMembers, target: 5000, color: '#5B8CFF' },
                      { label: 'Paying Students', val: regPaid, target: 200, color: '#a78bfa' },
                    ].map((t) => (
                      <div key={t.label}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '0.3rem' }}>
                          <span>{t.label}</span>
                          <strong>{t.val.toLocaleString()} / {t.target.toLocaleString()}</strong>
                        </div>
                        <div style={{ height: 7, borderRadius: 99, background: 'rgba(200,215,240,0.12)', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, Math.round((t.val / t.target) * 100))}%`, height: '100%', background: t.color }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(255,138,0,0.28)', borderRadius: 12, padding: '1.2rem 1.3rem', overflowX: 'auto' }}>
                  <div style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: '0.75rem' }}>
                    <i className="fa-solid fa-trophy" style={{ color: '#FF8A00', marginRight: 6 }} aria-hidden="true" />
                    All {regionCountry} Node Chapters Performance
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(200,215,240,0.12)', textAlign: 'left', color: 'rgba(200,215,240,0.65)' }}>
                        <th style={{ padding: '0.55rem' }}>Rank</th>
                        <th style={{ padding: '0.55rem' }}>Chapter</th>
                        <th style={{ padding: '0.55rem' }}>Members</th>
                        <th style={{ padding: '0.55rem' }}>Verified</th>
                        <th style={{ padding: '0.55rem' }}>Grads</th>
                        <th style={{ padding: '0.55rem' }}>Paid</th>
                        <th style={{ padding: '0.55rem' }}>Treasury</th>
                        <th style={{ padding: '0.55rem', textAlign: 'right' }}>Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scopedChapters.length === 0 ? (
                        <tr><td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: 'rgba(200,215,240,0.6)' }}>No chapters found for {regionCountry} yet.</td></tr>
                      ) : scopedChapters.map((ch) => (
                        <tr key={ch.id} style={{ borderBottom: '1px solid rgba(200,215,240,0.06)' }}>
                          <td style={{ padding: '0.55rem', fontWeight: 800, color: ch.rank <= 3 ? '#FF8A00' : '#94a3b8' }}>#{ch.rank}</td>
                          <td style={{ padding: '0.55rem', fontWeight: 700, color: 'var(--white, #fff)' }}>{ch.name}</td>
                          <td style={{ padding: '0.55rem' }}>{ch.membersCount}</td>
                          <td style={{ padding: '0.55rem', color: '#10b981' }}>{ch.verifiedCount} ({ch.verifiedPct}%)</td>
                          <td style={{ padding: '0.55rem', color: '#FF8A00' }}>{ch.foundationCertifiedCount}</td>
                          <td style={{ padding: '0.55rem', color: '#a78bfa' }}>{ch.paidStudentsCount}</td>
                          <td style={{ padding: '0.55rem', color: '#F59E0B' }}>₦{(ch.treasury_balance || 0).toLocaleString('en-NG')}</td>
                          <td style={{ padding: '0.55rem', textAlign: 'right', fontWeight: 800, color: '#5B8CFF' }}>{ch.score}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}

          {/* NODE TAB 1: CHAPTER METRICS */}
          {activeTab === 'node-metrics' && (() => {
            const mySlug = myChapter?.slug || myChapter?.id || userData?.node_lead_for || 'default';
            const myStats = chapterLeaderboard.find((c) => c.id === myChapter?.id || c.slug === mySlug) || null;
            const totalMembers = myStats ? myStats.membersCount : nodeStudents.length;
            const verifiedCount = myStats ? myStats.verifiedCount : nodeStudents.filter((s) => s.email_verified === true || s.emailVerified === true).length;
            const verifiedPct = totalMembers > 0 ? Math.round((verifiedCount / totalMembers) * 100) : 0;
            const gradsCount = myStats ? myStats.foundationCertifiedCount : nodeStudents.filter((s) => s.foundation_complete).length;
            const paidCount = myStats ? myStats.paidStudentsCount : nodeStudents.filter((s) => s.career_enrolled).length;
            const joinUrl = `https://node.sofegroup.com/join/${encodeURIComponent(mySlug)}`;
            const cvSlug = userData?.username || userData?.referral_code || currentUser?.uid || 'builder';
            return (
              <section>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1.35rem' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      <i className="fa-solid fa-globe" aria-hidden="true" /> Campus Node Command
                    </div>
                    <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>
                      Chapter Overview: <span style={{ color: '#FF8A00' }}>{myChapter?.name || userData?.node_label || 'Campus Node'}</span>
                      {myStats?.rank ? (
                        <span style={{ fontSize: '0.72rem', marginLeft: 8, padding: '0.18rem 0.55rem', borderRadius: 999, background: 'rgba(245,158,11,0.16)', color: '#F59E0B', border: '1px solid rgba(245,158,11,0.38)', verticalAlign: 'middle' }}>
                          Rank #{myStats.rank}/{chapterLeaderboard.length}
                        </span>
                      ) : null}
                    </h2>
                    <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                      Live Q1 2027 growth tracking — your leadership stats sync automatically to your public Web3 CV.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => handleCopyText(joinUrl, 'Chapter Join Link')}
                      style={{ background: '#FF8A00', border: 'none', color: '#040810', borderRadius: 8, padding: '0.48rem 0.9rem', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      <i className="fa-solid fa-link" aria-hidden="true" /> Copy Join Link
                    </button>
                    <Link
                      href={`/u/${encodeURIComponent(cvSlug)}`}
                      style={{ background: 'rgba(20,40,255,0.15)', border: '1px solid rgba(91,140,255,0.45)', color: '#5B8CFF', borderRadius: 8, padding: '0.48rem 0.9rem', fontSize: '0.74rem', fontWeight: 700, textDecoration: 'none' }}
                    >
                      <i className="fa-solid fa-id-badge" aria-hidden="true" /> View on Web3 CV
                    </Link>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.85rem', marginBottom: '1.25rem' }}>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(255,138,0,0.25)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Members Onboarded</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--white, #fff)', marginTop: '0.25rem' }}>{totalMembers}</div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(16,185,129,0.25)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Email Verified</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#10b981', marginTop: '0.25rem' }}>{verifiedCount} <span style={{ fontSize: '0.78rem', opacity: 0.8 }}>({verifiedPct}%)</span></div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(255,138,0,0.25)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Foundation Certified</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#00c864', marginTop: '0.25rem' }}>{gradsCount}</div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(167,139,250,0.3)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Paid Students</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#a78bfa', marginTop: '0.25rem' }}>{paidCount}</div>
                  </div>
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(255,138,0,0.25)', borderRadius: 10, padding: '1rem' }}>
                    <div style={{ fontSize: '0.66rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Chapter Treasury</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#FFB800', marginTop: '0.25rem' }}>₦{nodeTreasuryBalance.toLocaleString('en-NG')}</div>
                  </div>
                </div>

                {/* Q1 2027 Chapter Sprint Targets */}
                <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 12, padding: '1.15rem 1.3rem', marginBottom: '1.25rem' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.75rem' }}>Q1 2027 Chapter Target Progress</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '0.3rem' }}>
                        <span>Members Target</span>
                        <strong>{totalMembers} / 500</strong>
                      </div>
                      <div style={{ height: 7, borderRadius: 99, background: 'rgba(200,215,240,0.12)', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(100, Math.round((totalMembers / 500) * 100))}%`, height: '100%', background: '#5B8CFF' }} />
                      </div>
                    </div>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '0.3rem' }}>
                        <span>Paying Students Target</span>
                        <strong>{paidCount} / 20</strong>
                      </div>
                      <div style={{ height: 7, borderRadius: 99, background: 'rgba(200,215,240,0.12)', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(100, Math.round((paidCount / 20) * 100))}%`, height: '100%', background: '#10b981' }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Inter-Campus Battle Leaderboard */}
                {chapterLeaderboard.length > 0 && (
                  <div style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(255,138,0,0.28)', borderRadius: 12, padding: '1.2rem 1.3rem', overflowX: 'auto' }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: '0.75rem' }}>
                      <i className="fa-solid fa-trophy" style={{ color: '#FF8A00', marginRight: 6 }} aria-hidden="true" />
                      Inter-Campus Battle Leaderboard
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(200,215,240,0.12)', textAlign: 'left', color: 'rgba(200,215,240,0.65)' }}>
                          <th style={{ padding: '0.55rem' }}>Rank</th>
                          <th style={{ padding: '0.55rem' }}>Chapter</th>
                          <th style={{ padding: '0.55rem' }}>Members</th>
                          <th style={{ padding: '0.55rem' }}>Verified</th>
                          <th style={{ padding: '0.55rem' }}>Grads</th>
                          <th style={{ padding: '0.55rem' }}>Paid</th>
                          <th style={{ padding: '0.55rem', textAlign: 'right' }}>Score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {chapterLeaderboard.map((ch) => {
                          const isMine = ch.id === myChapter?.id || ch.slug === mySlug;
                          return (
                            <tr key={ch.id} style={{ borderBottom: '1px solid rgba(200,215,240,0.06)', background: isMine ? 'rgba(255,138,0,0.1)' : undefined }}>
                              <td style={{ padding: '0.55rem', fontWeight: 800, color: ch.rank <= 3 ? '#FF8A00' : '#94a3b8' }}>#{ch.rank}</td>
                              <td style={{ padding: '0.55rem', fontWeight: 700, color: 'var(--white, #fff)' }}>
                                {ch.name} {isMine && <span style={{ fontSize: '0.6rem', color: '#FF8A00', fontWeight: 800, marginLeft: 4 }}>YOUR NODE</span>}
                              </td>
                              <td style={{ padding: '0.55rem' }}>{ch.membersCount}</td>
                              <td style={{ padding: '0.55rem', color: '#10b981' }}>{ch.verifiedCount} ({ch.verifiedPct}%)</td>
                              <td style={{ padding: '0.55rem', color: '#FF8A00' }}>{ch.foundationCertifiedCount}</td>
                              <td style={{ padding: '0.55rem', color: '#a78bfa' }}>{ch.paidStudentsCount}</td>
                              <td style={{ padding: '0.55rem', textAlign: 'right', fontWeight: 800, color: '#5B8CFF' }}>{ch.score}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })()}

          {/* NODE TAB 2: STUDENT ROSTER */}
          {activeTab === 'node-roster' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Chapter Directory
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Chapter Student Roster</h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                  Track student enrolment, learning velocity, and milestone progress.
                </p>
              </div>

              <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.25rem', overflowX: 'auto' }}>
                {nodeStudents.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'rgba(200,215,240,0.6)' }}>
                    No students currently mapped to this chapter.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(200,215,240,0.1)', textAlign: 'left', color: 'rgba(200,215,240,0.6)' }}>
                        <th style={{ padding: '0.65rem' }}>Student</th>
                        <th style={{ padding: '0.65rem' }}>Email</th>
                        <th style={{ padding: '0.65rem' }}>Status</th>
                        <th style={{ padding: '0.65rem' }}>Level</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nodeStudents.map((st, i) => (
                        <tr key={st.id || i} style={{ borderBottom: '1px solid rgba(200,215,240,0.06)' }}>
                          <td style={{ padding: '0.65rem', fontWeight: 600 }}>{`${st.first_name || ''} ${st.last_name || ''}`.trim() || 'Sofian Student'}</td>
                          <td style={{ padding: '0.65rem', color: 'rgba(200,215,240,0.7)' }}>{st.email || '—'}</td>
                          <td style={{ padding: '0.65rem' }}>
                            <span style={{
                              background: st.foundation_complete ? 'rgba(0,200,100,0.15)' : 'rgba(255,138,0,0.15)',
                              color: st.foundation_complete ? '#00c864' : '#FFB800',
                              border: `1px solid ${st.foundation_complete ? 'rgba(0,200,100,0.3)' : 'rgba(255,138,0,0.3)'}`,
                              borderRadius: 4,
                              padding: '0.15rem 0.5rem',
                              fontSize: '0.66rem',
                              fontWeight: 700
                            }}>
                              {st.foundation_complete ? '✓ Certified' : 'Learning'}
                            </span>
                          </td>
                          <td style={{ padding: '0.65rem', color: '#7096FF' }}>{st.xp_total || 0} XP</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          )}

          {/* NODE TAB 3: CHAPTER TREASURY */}
          {activeTab === 'node-treasury' && (
            <section>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Financial Management
                  </div>
                  <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Chapter Treasury & Grants</h2>
                  <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                    Request chapter operational budgets, venue rentals, and event disbursements.
                  </p>
                </div>
                <button
                  onClick={() => setShowNodeDisbModal(true)}
                  style={{
                    background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 8,
                    padding: '0.65rem 1.4rem',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 4px 16px rgba(255,138,0,0.35)'
                  }}
                >
                  + Request Node Grant
                </button>
              </div>

              <div style={{ background: '#0D1526', border: '1px solid rgba(255,138,0,0.25)', borderRadius: 12, padding: '1.5rem', marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 600 }}>Available Treasury Balance</div>
                <div style={{ fontSize: '2rem', fontWeight: 800, color: '#00c864', marginTop: '0.4rem' }}>
                  ₦{nodeTreasuryBalance.toLocaleString('en-NG')}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.3rem' }}>
                  Allocated by Sofe Core Council for {myChapter?.name || userData?.node_label || 'Campus Node'} activities.
                </div>
              </div>

              <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.5rem' }}>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.8rem', borderBottom: '1px solid rgba(200,215,240,0.1)', paddingBottom: '0.5rem' }}>
                  Disbursement Requests History
                </h3>
                {nodeDisbursements.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'rgba(200,215,240,0.5)', fontSize: '0.78rem' }}>
                    No disbursement requests filed yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {nodeDisbursements.map((d, idx) => (
                      <div key={d.id || idx} style={{ background: '#080E1A', border: '1px solid rgba(200,215,240,0.08)', borderRadius: 8, padding: '0.85rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{d.purpose || 'Chapter Grant'}</div>
                          <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)' }}>To: {d.bank_name} ({d.account_number})</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 800, color: '#00c864', fontSize: '0.9rem' }}>₦{(Number(d.amount) || 0).toLocaleString('en-NG')}</div>
                          <span style={{ fontSize: '0.66rem', color: d.status === 'approved' ? '#00c864' : '#FFB800', fontWeight: 700 }}>
                            {d.status?.toUpperCase() || 'PENDING'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ═══════════════════════════════════════════ */}
          {/* ── WORKSPACE PANELS: PARTNER PORTAL ── */}
          {/* ═══════════════════════════════════════════ */}

          {/* PARTNER TAB 1: COHORT ANALYTICS */}
          {activeTab === 'partner-analytics' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#00c864', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <i className="fa-solid fa-handshake" aria-hidden="true" /> Enterprise &amp; Partner Operations
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>
                  Partner Cohort: <span style={{ color: '#00c864' }}>{userData?.organization_name || userData?.company_name || 'Organization Portal'}</span>
                </h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                  Monitor sponsored students, completion milestones, and institutional impact metrics.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
                <div className="dash-card dash-partner-stat-box" style={{ background: 'var(--panel, #0D1526)', border: '1px solid rgba(0,200,100,0.25)', borderRadius: 10, padding: '1.2rem' }}>
                  <div style={{ fontSize: '0.68rem', color: 'var(--muted, rgba(200,215,240,0.6))', textTransform: 'uppercase', fontWeight: 600 }}>Sponsored Scholars</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--white, #fff)', marginTop: '0.3rem' }}>{partnerStudents.length}</div>
                </div>
                <div className="dash-card dash-partner-stat-box" style={{ background: '#0D1526', border: '1px solid rgba(0,200,100,0.25)', borderRadius: 10, padding: '1.2rem' }}>
                  <div style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 600 }}>Completion Rate</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#00c864', marginTop: '0.3rem' }}>
                    {partnerStudents.length > 0 ? Math.round((partnerStudents.filter((s) => s.foundation_complete).length / partnerStudents.length) * 100) : 0}%
                  </div>
                </div>
                <div className="dash-card dash-partner-stat-box" style={{ background: '#0D1526', border: '1px solid rgba(0,200,100,0.25)', borderRadius: 10, padding: '1.2rem' }}>
                  <div style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 600 }}>Career Placements</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#FFB800', marginTop: '0.3rem' }}>
                    {partnerStudents.filter((s) => s.career_enrolled).length}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* PARTNER TAB 2: SPONSORED ROSTER */}
          {activeTab === 'partner-roster' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#00c864', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Talent Cohort
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Sponsored Learners Directory</h2>
              </div>
              <div className="dash-card dash-table-card" style={{ background: '#0D1526', border: '1px solid rgba(0,200,100,0.25)', borderRadius: 12, padding: '1.25rem', overflowX: 'auto' }}>
                {partnerStudents.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'rgba(200,215,240,0.6)' }}>
                    No students currently mapped under your organization's cohort.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(200,215,240,0.1)', textAlign: 'left', color: 'rgba(200,215,240,0.6)' }}>
                        <th style={{ padding: '0.65rem' }}>Scholar</th>
                        <th style={{ padding: '0.65rem' }}>Email</th>
                        <th style={{ padding: '0.65rem' }}>Foundation</th>
                        <th style={{ padding: '0.65rem' }}>Progress</th>
                      </tr>
                    </thead>
                    <tbody>
                      {partnerStudents.map((st, idx) => (
                        <tr key={st.id || idx} style={{ borderBottom: '1px solid rgba(200,215,240,0.06)' }}>
                          <td style={{ padding: '0.65rem', fontWeight: 600 }}>{`${st.first_name || ''} ${st.last_name || ''}`.trim() || 'Sponsored Scholar'}</td>
                          <td style={{ padding: '0.65rem', color: 'rgba(200,215,240,0.7)' }}>{st.email || '—'}</td>
                          <td style={{ padding: '0.65rem' }}>
                            <span style={{ color: st.foundation_complete ? '#00c864' : '#FFB800', fontWeight: 700 }}>
                              {st.foundation_complete ? '✓ Completed' : 'In Progress'}
                            </span>
                          </td>
                          <td style={{ padding: '0.65rem', color: '#7096FF' }}>{st.xp_total || 0} XP</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          )}

          {/* PARTNER TAB 3: PAYOUT STATEMENTS */}
          {activeTab === 'partner-payouts' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#00c864', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Institutional Billing
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Sponsorship Financial Statements</h2>
              </div>
              <div style={{ background: '#0D1526', border: '1px solid rgba(0,200,100,0.25)', borderRadius: 12, padding: '1.5rem', textAlign: 'center' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem', color: '#00c864' }}><i className="fa-solid fa-credit-card" aria-hidden="true" /></div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.3rem' }}>Institutional Grants Paid to Date</div>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                  All invoices and corporate CSR documentation are reconciled automatically upon milestone verification.
                </p>
              </div>
            </section>
          )}

          {/* ═══════════════════════════════════════════ */}
          {/* ── WORKSPACE PANELS: TUTOR DESK ── */}
          {/* ═══════════════════════════════════════════ */}

          {/* TUTOR TAB 1: GRADING QUEUE */}
          {activeTab === 'tutor-queue' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Academy Instruction
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Assignment & Project Grading Queue</h2>
                <p style={{ color: 'rgba(200,215,240,0.7)', fontSize: '0.78rem' }}>
                  Review code deliverables, issue milestone badges, and guide learners.
                </p>
              </div>

              <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.25rem' }}>
                {tutorSubmissions.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'rgba(200,215,240,0.6)' }}>
                    No student submissions waiting in queue.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {tutorSubmissions.map((sub, idx) => (
                      <div key={sub.id || idx} style={{ background: '#080E1A', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 8, padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{sub.student_name || sub.user_email || 'Student Submission'}</div>
                          <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.2rem' }}>
                            Course: <strong>{sub.course_id || 'Web3 Foundation'}</strong> • Task: {sub.task_id || 'Milestone Assessment'}
                          </div>
                          {sub.link && (
                            <a href={sub.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.72rem', color: '#7096FF', textDecoration: 'underline', marginTop: '0.25rem', display: 'inline-block' }}>
                              <i className="fa-solid fa-link" aria-hidden="true" /> View Student Submission Link
                            </a>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <span style={{ fontSize: '0.72rem', color: sub.status === 'approved' ? '#00c864' : '#FFB800', fontWeight: 700 }}>
                            ● {sub.status?.toUpperCase() || 'PENDING'}
                          </span>
                          <button
                            onClick={() => {
                              setSelectedSubForGrading(sub);
                              setShowGradingModal(true);
                            }}
                            style={{
                              background: '#1428FF',
                              border: 'none',
                              color: '#fff',
                              borderRadius: 6,
                              padding: '0.4rem 0.9rem',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            Grade Deliverable
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TUTOR TAB 2: OFFICE HOURS */}
          {activeTab === 'tutor-sessions' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Mentorship Schedule
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>Office Hours & Live Mentoring</h2>
              </div>
              <div style={{ background: '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.5rem' }}>
                <p style={{ fontSize: '0.78rem', color: 'rgba(200,215,240,0.8)', marginBottom: '1rem' }}>
                  Your registered tutor mentoring slots for Sofe Academy students:
                </p>
                <div style={{ background: '#080E1A', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 8, padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>Weekly Smart Contract Q&A</div>
                    <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)' }}>Wednesdays & Fridays • 4:00 PM - 6:00 PM WAT</div>
                  </div>
                  <button
                    onClick={() => alert('Live classroom link copied to clipboard!')}
                    style={{ background: 'rgba(20,40,255,0.2)', border: '1px solid #1428FF', color: '#7096FF', borderRadius: 6, padding: '0.4rem 0.8rem', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Open Live Room
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* TUTOR TAB 3: COURSE SETTINGS & AI KNOWLEDGE BASE */}
          {activeTab === 'tutor-course-settings' && (
            <section>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Tutor Desk • Course Settings
                </div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.2rem' }}>
                  Course Knowledge Base &amp; AI Configuration
                </h2>
                <p style={{ fontSize: '0.78rem', color: isLight ? '#555' : 'rgba(200,215,240,0.7)', marginTop: '0.2rem' }}>
                  Provide the course curriculum text, transcripts, and study guides. The Sofe AI Tutor uses this 1M-token context window knowledge base to answer student questions and generate practice questions.
                </p>
              </div>

              <div style={{ background: isLight ? '#F8FAFF' : '#0D1526', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 12, padding: '1.5rem' }}>
                <div style={{ marginBottom: '1.25rem' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem', color: isLight ? '#0A0F24' : '#fff' }}>
                    Select Course:
                  </label>
                  <select
                    value={tutorSelectedCourse}
                    onChange={(e) => {
                      setTutorSelectedCourse(e.target.value);
                      loadCourseKnowledgeBase(e.target.value);
                    }}
                    style={{
                      padding: '0.6rem 0.85rem',
                      borderRadius: 8,
                      border: '1px solid rgba(20,40,255,0.3)',
                      background: isLight ? '#fff' : '#080E1A',
                      color: isLight ? '#0A0F24' : '#fff',
                      fontSize: '0.82rem',
                      outline: 'none',
                      minWidth: 280,
                    }}
                  >
                    <option value="foundation">Blockchain &amp; Cryptocurrency Foundation</option>
                    <option value="solana-dev">Solana Developer Track</option>
                    <option value="smart-contracts">Advanced Smart Contracts (Solidity)</option>
                    <option value="defi-engineering">DeFi Engineering &amp; Protocols</option>
                  </select>
                </div>

                <div style={{ marginBottom: '1.25rem' }}>
                  <label
                    htmlFor="course-ai-kb-input"
                    style={{
                      display: 'block',
                      fontSize: '0.82rem',
                      fontWeight: 800,
                      marginBottom: '0.5rem',
                      color: isLight ? '#0A0F24' : '#fff',
                    }}
                  >
                    Course AI Knowledge Base (Paste transcripts/text here)
                  </label>
                  <textarea
                    id="course-ai-kb-input"
                    value={courseKbText}
                    onChange={(e) => setCourseKbText(e.target.value)}
                    placeholder="Paste full lesson scripts, curriculum transcripts, notes, and technical definitions here..."
                    rows={16}
                    disabled={kbLoading}
                    style={{
                      width: '100%',
                      padding: '0.85rem 1rem',
                      borderRadius: 8,
                      border: '1px solid rgba(20,40,255,0.25)',
                      background: isLight ? '#FFFFFF' : '#080E1A',
                      color: isLight ? '#0A0F24' : '#EEF4FF',
                      fontSize: '0.8rem',
                      lineHeight: 1.6,
                      fontFamily: 'monospace',
                      outline: 'none',
                      resize: 'vertical',
                      boxSizing: 'border-box',
                    }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem' }}>
                    <span style={{ fontSize: '0.7rem', color: isLight ? '#666' : 'rgba(200,215,240,0.6)' }}>
                      {courseKbText.length.toLocaleString()} characters • Injected directly into Meta Muse Spark 1M-token context window
                    </span>
                  </div>
                </div>

                {kbSuccessMsg && (
                  <div
                    style={{
                      padding: '0.65rem 1rem',
                      borderRadius: 6,
                      background: 'rgba(0,200,100,0.12)',
                      border: '1px solid #00c864',
                      color: '#00c864',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      marginBottom: '1rem',
                    }}
                  >
                    ✓ {kbSuccessMsg}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSaveCourseKnowledgeBase}
                  disabled={kbSaving || kbLoading}
                  style={{
                    background: kbSaving ? 'rgba(20,40,255,0.5)' : '#1428FF',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '0.7rem 1.6rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: kbSaving ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 14px rgba(20,40,255,0.3)',
                  }}
                >
                  {kbSaving ? 'Saving to Firestore...' : <><i className="fa-solid fa-floppy-disk" aria-hidden="true" /> Save AI Knowledge Base</>}
                </button>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* FOUNDATIONAL COURSE QUALIFICATION GATE MODAL */}
      {showFoundationGateModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            background: 'var(--panel, #0D1526)',
            border: '1px solid rgba(255,138,0,0.4)',
            borderRadius: 14,
            padding: '1.85rem',
            width: '100%',
            maxWidth: 460,
            textAlign: 'center',
            color: 'var(--white, #fff)'
          }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem', color: '#FF8A00' }}><i className="fa-solid fa-graduation-cap" aria-hidden="true" /></div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--white, #fff)', marginBottom: '0.5rem' }}>
              Complete Foundational Course to Withdraw
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--muted, rgba(200,215,240,0.8))', lineHeight: 1.6, marginBottom: '1.25rem' }}>
              Your settled rewards (<strong style={{ color: '#10b981' }}>₦{walletBalance.toLocaleString('en-NG')}</strong>) are safely stored in your wallet. To qualify for cash withdrawals, please complete the <strong>Blockchain &amp; Cryptocurrency Foundation Course</strong> first.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setShowFoundationGateModal(false)}
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: '1px solid var(--border, rgba(200,215,240,0.2))',
                  color: 'var(--muted, rgba(200,215,240,0.75))',
                  borderRadius: 8,
                  padding: '0.7rem',
                  fontSize: '0.8rem',
                  cursor: 'pointer'
                }}
              >
                Close
              </button>
              <Link
                href="/course-view?course=foundation"
                style={{
                  flex: 1,
                  background: 'linear-gradient(135deg, #FF8A00, #E07800)',
                  color: '#fff',
                  borderRadius: 8,
                  padding: '0.7rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  textDecoration: 'none'
                }}
              >
                Go to Foundation →
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* WITHDRAWAL REQUEST MODAL */}
      {showPayoutModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            background: 'var(--panel, #0D1526)',
            border: '1px solid var(--border, rgba(20,40,255,0.3))',
            borderRadius: 12,
            padding: '1.75rem',
            width: '100%',
            maxWidth: 460,
            color: 'var(--white, #fff)'
          }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--white, #fff)', marginBottom: '0.4rem' }}>Request Wallet Withdrawal</h3>
            <p style={{ fontSize: '0.76rem', color: 'var(--muted, rgba(200,215,240,0.75))', marginBottom: '0.65rem', lineHeight: 1.5 }}>
              Funds will be disbursed to your saved settlement account: <strong>{settingsForm.bankName || 'Not Set'} ({settingsForm.accNumber || 'No Account'})</strong>
            </p>
            <div style={{
              background: 'rgba(255,138,0,0.1)',
              border: '1px solid rgba(255,138,0,0.3)',
              borderRadius: 8,
              padding: '0.6rem 0.8rem',
              fontSize: '0.72rem',
              color: '#D97706',
              marginBottom: '1rem'
            }}>
              <i className="fa-solid fa-calendar-days" aria-hidden="true" /> Payout Schedule: Requests go into <strong>Pending</strong> and are usually paid during <strong>{payoutWindowText}</strong>.
            </div>

            <form onSubmit={handlePayoutSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--muted, rgba(200,215,240,0.7))' }}>Amount (NGN)</label>
                <input
                  type="number"
                  min={minWithdrawal}
                  max={availableToClaim}
                  required
                  placeholder={`Min ₦${minWithdrawal.toLocaleString('en-NG')} (Available ₦${availableToClaim.toLocaleString('en-NG')})`}
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  style={{ width: '100%', background: 'var(--deep, #080E1A)', border: '1px solid var(--border, rgba(20,40,255,0.25))', borderRadius: 6, padding: '0.6rem', color: 'var(--white, #fff)', fontSize: '0.85rem', marginTop: 4 }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--muted, rgba(200,215,240,0.7))' }}>Settlement Channel</label>
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value)}
                  style={{ width: '100%', background: 'var(--deep, #080E1A)', border: '1px solid var(--border, rgba(20,40,255,0.25))', borderRadius: 6, padding: '0.6rem', color: 'var(--white, #fff)', fontSize: '0.8rem', marginTop: 4 }}
                >
                  <option value="bank">Nigerian Bank Account (Direct Transfer)</option>
                  <option value="crypto_usdt">USDT TRC-20 / BEP-20 (Crypto)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--muted, rgba(200,215,240,0.7))' }}>Notes / Wallet Address (if crypto)</label>
                <input
                  type="text"
                  placeholder="Optional notes or wallet address"
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                  style={{ width: '100%', background: 'var(--deep, #080E1A)', border: '1px solid var(--border, rgba(20,40,255,0.25))', borderRadius: 6, padding: '0.6rem', color: 'var(--white, #fff)', fontSize: '0.8rem', marginTop: 4 }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.8rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowPayoutModal(false)}
                  style={{
                    flex: 1,
                    background: 'transparent',
                    border: '1px solid var(--border, rgba(200,215,240,0.2))',
                    color: 'var(--muted, rgba(200,215,240,0.7))',
                    borderRadius: 6,
                    padding: '0.65rem',
                    fontSize: '0.78rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={payoutSubmitting}
                  style={{
                    flex: 1,
                    background: '#10b981',
                    border: 'none',
                    color: '#fff',
                    borderRadius: 6,
                    padding: '0.65rem',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {payoutSubmitting ? 'Submitting...' : 'Confirm Withdrawal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ── CREATE BOUNTY MODAL (PROTOCOL PORTAL) ── */}
      {showCreateBountyModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.8)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            background: '#0D1526',
            border: '1px solid rgba(20,40,255,0.4)',
            borderRadius: 12,
            padding: '1.75rem',
            width: '100%',
            maxWidth: 520,
            maxHeight: '90vh',
            overflowY: 'auto'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Publish Protocol Bounty</h3>
              <button
                onClick={() => setShowCreateBountyModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'rgba(200,215,240,0.6)', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <p style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.7)', marginBottom: '1.25rem' }}>
              Sofe builders across 50+ African university nodes will be alerted once published.
            </p>

            <form onSubmit={handleCreateProtocolBounty} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Bounty Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Build an Escrow Smart Contract in Solidity"
                  value={createBountyForm.title}
                  onChange={(e) => setCreateBountyForm({ ...createBountyForm, title: e.target.value })}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.85rem', marginTop: 4 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Category</label>
                  <select
                    value={createBountyForm.category}
                    onChange={(e) => setCreateBountyForm({ ...createBountyForm, category: e.target.value })}
                    style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                  >
                    <option value="dev">Smart Contract / Dev</option>
                    <option value="frontend">Frontend / DApp</option>
                    <option value="security">Security & Audit</option>
                    <option value="design">UI/UX Design</option>
                    <option value="content">Technical Writing</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Reward (USD) *</label>
                  <input
                    type="number"
                    required
                    min="50"
                    placeholder="e.g. 500"
                    value={createBountyForm.reward_usd}
                    onChange={(e) => setCreateBountyForm({ ...createBountyForm, reward_usd: e.target.value })}
                    style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Submission Deadline</label>
                <input
                  type="date"
                  value={createBountyForm.deadline}
                  onChange={(e) => setCreateBountyForm({ ...createBountyForm, deadline: e.target.value })}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Description & Objectives</label>
                <textarea
                  rows="3"
                  placeholder="Detail the scope of the deliverable..."
                  value={createBountyForm.description}
                  onChange={(e) => setCreateBountyForm({ ...createBountyForm, description: e.target.value })}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Requirements / Acceptance Criteria</label>
                <textarea
                  rows="2"
                  placeholder="e.g. GitHub repository with 100% test coverage and live testnet deployment"
                  value={createBountyForm.requirements}
                  onChange={(e) => setCreateBountyForm({ ...createBountyForm, requirements: e.target.value })}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.8rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateBountyModal(false)}
                  style={{ flex: 1, background: 'transparent', border: '1px solid rgba(200,215,240,0.2)', color: 'rgba(200,215,240,0.7)', borderRadius: 6, padding: '0.65rem', fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBountySubmitting}
                  style={{ flex: 1, background: '#1428FF', border: 'none', color: '#fff', borderRadius: 6, padding: '0.65rem', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  {createBountySubmitting ? 'Deploying...' : 'Deploy Bounty'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── NODE DISBURSEMENT REQUEST MODAL ── */}
      {showNodeDisbModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.8)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            background: '#0D1526',
            border: '1px solid rgba(255,138,0,0.4)',
            borderRadius: 12,
            padding: '1.75rem',
            width: '100%',
            maxWidth: 480
          }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '0.4rem' }}>Request Chapter Grant</h3>
            <p style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.7)', marginBottom: '1.25rem' }}>
              Available chapter balance: <strong>₦{nodeTreasuryBalance.toLocaleString('en-NG')}</strong>
            </p>

            <form onSubmit={handleNodeDisbSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Amount (NGN) *</label>
                <input
                  type="number"
                  required
                  min="5000"
                  max={nodeTreasuryBalance}
                  placeholder={`Max ₦${nodeTreasuryBalance.toLocaleString('en-NG')}`}
                  value={nodeDisbForm.amount}
                  onChange={(e) => setNodeDisbForm({ ...nodeDisbForm, amount: e.target.value })}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.85rem', marginTop: 4 }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Purpose / Event Logistics *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Venue sound system & refreshments for Saturday meetup"
                  value={nodeDisbForm.purpose}
                  onChange={(e) => setNodeDisbForm({ ...nodeDisbForm, purpose: e.target.value })}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Bank Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Access Bank"
                    value={nodeDisbForm.bankName}
                    onChange={(e) => setNodeDisbForm({ ...nodeDisbForm, bankName: e.target.value })}
                    style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Account Number</label>
                  <input
                    type="text"
                    required
                    placeholder="10-digit number"
                    value={nodeDisbForm.accountNumber}
                    onChange={(e) => setNodeDisbForm({ ...nodeDisbForm, accountNumber: e.target.value })}
                    style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Account Name</label>
                <input
                  type="text"
                  required
                  placeholder="Account holder name"
                  value={nodeDisbForm.accountName}
                  onChange={(e) => setNodeDisbForm({ ...nodeDisbForm, accountName: e.target.value })}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.8rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowNodeDisbModal(false)}
                  style={{ flex: 1, background: 'transparent', border: '1px solid rgba(200,215,240,0.2)', color: 'rgba(200,215,240,0.7)', borderRadius: 6, padding: '0.65rem', fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={nodeDisbSubmitting}
                  style={{ flex: 1, background: '#FF8A00', border: 'none', color: '#fff', borderRadius: 6, padding: '0.65rem', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  {nodeDisbSubmitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── TUTOR GRADING MODAL ── */}
      {showGradingModal && selectedSubForGrading && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.8)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            background: '#0D1526',
            border: '1px solid rgba(20,40,255,0.4)',
            borderRadius: 12,
            padding: '1.75rem',
            width: '100%',
            maxWidth: 480
          }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '0.4rem' }}>Grade Student Assessment</h3>
            <p style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.7)', marginBottom: '1.25rem' }}>
              Student: <strong>{selectedSubForGrading.student_name || selectedSubForGrading.user_email}</strong> • Task: <strong>{selectedSubForGrading.task_id || 'Milestone'}</strong>
            </p>

            <form onSubmit={handleGradeSubmission} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Outcome</label>
                  <select
                    value={gradePassed ? 'passed' : 'failed'}
                    onChange={(e) => setGradePassed(e.target.value === 'passed')}
                    style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                  >
                    <option value="passed">Approved / Pass</option>
                    <option value="failed">Needs Revision</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Score (0-100)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={gradeScore}
                    onChange={(e) => setGradeScore(e.target.value)}
                    style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.7)' }}>Tutor Feedback / Notes</label>
                <textarea
                  rows="3"
                  placeholder="Provide constructive feedback to help the learner improve..."
                  value={gradeFeedback}
                  onChange={(e) => setGradeFeedback(e.target.value)}
                  style={{ width: '100%', background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem', color: '#fff', fontSize: '0.8rem', marginTop: 4 }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.8rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowGradingModal(false)}
                  style={{ flex: 1, background: 'transparent', border: '1px solid rgba(200,215,240,0.2)', color: 'rgba(200,215,240,0.7)', borderRadius: 6, padding: '0.65rem', fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={gradingSubmitting}
                  style={{ flex: 1, background: '#10b981', border: 'none', color: '#fff', borderRadius: 6, padding: '0.65rem', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  {gradingSubmitting ? 'Saving...' : 'Submit Grade'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── VERIFIED EARNINGS & PROOF OF WORK FLEX MODAL ── */}
      {earningsModalOpen && earningsModalData && (
        <VerifiedEarningsModal
          isOpen={earningsModalOpen}
          onClose={() => setEarningsModalOpen(false)}
          eventData={earningsModalData}
        />
      )}

      {/* ── MOBILE FLOATING BOTTOM DOCK WITH TRACKING PILL ── */}
      <div className="dash-mobile-dock">
        {getDockItems().map((item) => {
          const isActive = item.id === 'settings'
            ? (activeTab === 'settings' || activeTab === 'profile')
            : activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                if (item.id === 'settings') {
                  setSettingsSubTab('all');
                  if (typeof window !== 'undefined') window.history.replaceState(null, '', '/dashboard?tab=settings');
                } else if (item.id === 'classroom') {
                  if (typeof window !== 'undefined') window.history.replaceState(null, '', '/dashboard');
                } else {
                  if (typeof window !== 'undefined') window.history.replaceState(null, '', `/dashboard?tab=${item.id}`);
                }
                if (item.id === 'leaderboard') loadLeaderboardData(lbTab);
              }}
              className={`dash-dock-item ${isActive ? 'active' : ''}`}
            >
              <span className="dash-dock-icon">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
