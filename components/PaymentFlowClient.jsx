'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  auth,
  db,
  storage,
  onAuthStateChanged,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  addDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  ref,
  uploadBytes,
  functions,
  httpsCallable
} from '@/lib/firebase';
import { getEffectiveAffiliateTier } from '@/lib/affiliateTiers';
import { getVoucherStatusInfo, isVoucherEligibleForCourse, computeVoucherDiscount, getVoucherDiscountMeta } from '@/lib/tuitionVouchers';

const FALLBACK_PAYMENT_COURSES = {
  'smart-contract-developer': {
    id: 'smart-contract-developer',
    title: 'Smart Contract Development',
    description: 'Learn to write, audit, and deploy secure smart contracts on leading blockchain networks to power decentralized applications.',
    tier: 'track',
    price: 200000
  },
  'smart-contract-development': {
    id: 'smart-contract-developer',
    title: 'Smart Contract Development',
    description: 'Learn to write, audit, and deploy secure smart contracts on leading blockchain networks to power decentralized applications.',
    tier: 'track',
    price: 200000
  },
  'foundation': {
    id: 'foundation',
    title: 'Blockchain & Cryptocurrency Foundation',
    description: 'Master the fundamentals of Web3, wallets, and smart contracts.',
    tier: 'foundation',
    price: 50000
  }
};

export default function PaymentFlowClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const courseIdParam = searchParams.get('course') || searchParams.get('id');
  const tierParam = searchParams.get('tier'); // 'premium' for $100 VIP badge
  const paymentIdParam = searchParams.get('payment_id');
  const cryptoOrderParam = searchParams.get('crypto_order');
  const cryptoStatusParam = searchParams.get('crypto_status');
  const installmentParam = searchParams.get('installment'); // '2' for 2nd 50% balance
  const isPremiumCheckout = tierParam === 'premium' || courseIdParam === 'premium';

  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [course, setCourse] = useState(null);
  const [settings, setSettings] = useState({});
  const [paymentPlanMode, setPaymentPlanMode] = useState('full'); // 'full' | 'installment_1_of_2'
  const [existingInstallmentBalance, setExistingInstallmentBalance] = useState(0);

  // Payment state
  const [selectedMethod, setSelectedMethod] = useState('crypto'); // 'crypto' | 'bank' | 'paystack' (coming soon)
  const [useWallet, setUseWallet] = useState(false);
  const [pendingWithdrawals, setPendingWithdrawals] = useState(0);
  const [pendingCryptoOrder, setPendingCryptoOrder] = useState(null);
  const [cryptoNotice, setCryptoNotice] = useState(null);
  const [discountCode, setDiscountCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null);
  const [discountMsg, setDiscountMsg] = useState(null);
  const [tuitionVouchers, setTuitionVouchers] = useState([]);
  const [selectedVoucherId, setSelectedVoucherId] = useState(null);
  const [proofFile, setProofFile] = useState(null);
  const [proofUploading, setProofUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const VIP_ADMIN_WA = 'https://wa.me/2349034201114?text=Hello%20Admin,%20I%20have%20paid%20my%20$100%20Sofe%20Node%20Premium%20Membership%20fee.%20Please%20verify%20and%20add%20me%20to%20the%20VIP%20executive%20group.';

  const discountParam = searchParams.get('discount') || searchParams.get('code');

  useEffect(() => {
    if (discountParam) {
      const code = discountParam.trim().toUpperCase();
      setDiscountCode(code);
      if (code === 'CHALLENGE20') {
        setAppliedDiscount({ code: 'CHALLENGE20', type: 'percentage', value: 20 });
        setDiscountMsg({ type: 'success', text: '✓ 24-Hour 20% Challenge Discount Applied (20% off)!' });
      } else {
        getDocs(query(collection(db, 'discount_codes'), where('code', '==', code), where('status', '==', 'active')))
          .then((snap) => {
            if (!snap.empty) {
              const dData = snap.docs[0].data();
              setAppliedDiscount({ id: snap.docs[0].id, ...dData });
              setDiscountMsg({ type: 'success', text: `✓ Discount applied (${dData.type === 'percentage' ? `${dData.value}% off` : `₦${dData.value} off`})` });
            }
          })
          .catch(() => {});
      }
    }
  }, [discountParam]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        const nextUrl = encodeURIComponent(window.location.pathname + window.location.search);
        router.replace(`/login?next=${nextUrl}`);
        return;
      }
      setCurrentUser(user);
      await loadProfileAndProduct(user);
    });

    return () => unsub();
  }, [courseIdParam, isPremiumCheckout, router]);

  // Listen for live settlement when returning from Sofe Group Crypto Checkout
  useEffect(() => {
    if (!currentUser || (!cryptoOrderParam && !paymentIdParam)) return;
    if (cryptoStatusParam === 'cancelled') {
      setCryptoNotice({
        type: 'warning',
        text: `Crypto checkout (${cryptoOrderParam || paymentIdParam}) was cancelled. You can retry with Crypto or pay via Bank Transfer below.`
      });
      return;
    }

    const handlePaySnapshotData = (id, pData) => {
      if (!pData) return;
      if (pData.status === 'confirmed') {
        setPendingCryptoOrder(null);
        setSuccessData({
          title: pData.payment_type === 'premium'
            ? 'Sofe Node Premium Activated!'
            : 'Payment Confirmed — Enrolment Activated!',
          isPremium: pData.payment_type === 'premium',
          message: pData.payment_type === 'premium'
            ? 'Your crypto payment has been confirmed on-chain and your Premium Membership is now active! Connect with our VIP admin on WhatsApp to join the private mastermind group.'
            : 'Your crypto payment has been verified and your course access is now active in your Student Dashboard.'
        });
      } else if (pData.status === 'failed') {
        setPendingCryptoOrder(null);
        setCryptoNotice({
          type: 'error',
          text: `Payment ${pData.reference || cryptoOrderParam} did not complete (${pData.gateway_status || 'failed'}). Please try again or use Bank Transfer.`
        });
      } else if (pData.status === 'pending_approval') {
        setPendingCryptoOrder(null);
        setSuccessData({
          title: 'Payment Received — Under Manual Review',
          isPremium: pData.payment_type === 'premium',
          message: `We detected a transfer for ${pData.reference || cryptoOrderParam} (${pData.gateway_status || 'under verification'}). Our team will verify and activate your access shortly.`
        });
      } else {
        setPendingCryptoOrder({ id, ...pData });
      }
    };

    if (paymentIdParam) {
      const unsubPay = onSnapshot(doc(db, 'payments', paymentIdParam), (docSnap) => {
        if (docSnap.exists()) {
          handlePaySnapshotData(docSnap.id, docSnap.data());
        }
      }, (err) => {
        console.warn('Payment status listener note:', err.message);
      });
      return () => unsubPay();
    }

    const qPay = query(
      collection(db, 'payments'),
      where('user_id', '==', currentUser.uid)
    );
    const unsubPay = onSnapshot(qPay, (snap) => {
      const matched = snap.docs.find((d) => d.data().reference === cryptoOrderParam);
      if (matched) {
        handlePaySnapshotData(matched.id, matched.data());
      }
    }, (err) => {
      console.warn('Payment query listener note:', err.message);
    });

    return () => unsubPay();
  }, [currentUser, paymentIdParam, cryptoOrderParam, cryptoStatusParam]);

  const loadProfileAndProduct = async (user) => {
    try {
      try {
        const uSnap = await getDoc(doc(db, 'users', user.uid));
        if (uSnap.exists()) setUserProfile(uSnap.data());
      } catch (e) {}

      try {
        const drSnap = await getDocs(query(collection(db, 'disbursement_requests'), where('user_id', '==', user.uid)));
        const openWithdrawals = drSnap.docs.reduce((sum, d) => {
          const dr = d.data();
          const st = String(dr.status || '').toLowerCase();
          return (st === 'pending' || st === 'approved') ? sum + Number(dr.amount_ngn || dr.amount || 0) : sum;
        }, 0);
        setPendingWithdrawals(openWithdrawals);
      } catch (e) {}

      try {
        const setSnap = await getDoc(doc(db, 'settings', 'platform'));
        if (setSnap.exists()) setSettings(setSnap.data());
      } catch (e) {}

      try {
        const vSnap = await getDocs(query(collection(db, 'tuition_vouchers'), where('user_id', '==', user.uid)));
        setTuitionVouchers(vSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {}

      if (!isPremiumCheckout && courseIdParam && installmentParam === '2') {
        try {
          const enSnap = await getDoc(doc(db, 'enrolments', `${user.uid}_${courseIdParam}`));
          if (enSnap.exists()) {
            setExistingInstallmentBalance(Math.max(0, Number(enSnap.data()?.installment_balance_ngn || 0)));
          }
        } catch (e) {}
      }

      if (isPremiumCheckout) {
        setCourse({
          id: 'premium_membership',
          title: 'Sofe Node Premium Membership ($100 VIP)',
          description: 'Lifetime VIP status, distinguished badge, exclusive executive mastermind WhatsApp group, and prioritized career bounties.',
          tier: 'executive',
          price: 150000 // ~$100 in NGN equivalent
        });
      } else if (courseIdParam) {
        let found = null;
        try {
          const cSnap = await getDoc(doc(db, 'courses', courseIdParam));
          if (cSnap.exists()) {
            found = { id: cSnap.id, ...cSnap.data() };
          } else {
            const qSnap = await getDocs(query(collection(db, 'courses'), where('slug', '==', courseIdParam)));
            if (!qSnap.empty) {
              found = { id: qSnap.docs[0].id, ...qSnap.docs[0].data() };
            }
          }
        } catch (e) {}

        if (!found && FALLBACK_PAYMENT_COURSES[courseIdParam]) {
          found = FALLBACK_PAYMENT_COURSES[courseIdParam];
        }

        if (found) {
          setCourse(found);
        } else {
          // Default fallback
          setCourse({
            id: courseIdParam,
            title: courseIdParam.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(' '),
            description: 'Comprehensive Web3 career track curriculum with industry certification and mentorship.',
            tier: 'track',
            price: 200000
          });
        }
      } else {
        // Default to Foundation
        let fPrice = 50000;
        try {
          const fDoc = await getDoc(doc(db, 'courses', 'foundation'));
          if (fDoc.exists() && fDoc.data().price !== undefined) {
            fPrice = Number(fDoc.data().price);
          }
        } catch (e) {}

        setCourse({
          id: 'foundation',
          title: 'Blockchain & Cryptocurrency Foundation',
          description: 'Master the fundamentals of Web3, wallets, and smart contracts.',
          tier: 'foundation',
          price: fPrice
        });
      }
    } catch (err) {
      console.error('Error loading checkout:', err);
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Discount code application
  const handleApplyDiscount = async () => {
    const code = discountCode.trim().toUpperCase();
    if (!code) return;

    if (code === 'CHALLENGE20') {
      setSelectedVoucherId(null);
      setAppliedDiscount({ code: 'CHALLENGE20', type: 'percentage', value: 20 });
      setDiscountMsg({ type: 'success', text: '✓ 24-Hour 20% Challenge Discount Applied (20% off)!' });
      return;
    }

    if (code.startsWith('TUITION10-') || code.startsWith('REF5K-') || code.startsWith('REF50-')) {
      const matchedV = tuitionVouchers.find((v) => String(v.code || '').toUpperCase() === code);
      if (!matchedV) {
        setDiscountMsg({ type: 'error', text: 'Tuition voucher code not found on your account.' });
        setAppliedDiscount(null);
        setSelectedVoucherId(null);
        return;
      }
      const check = isVoucherEligibleForCourse(matchedV, course?.id, isPremiumCheckout);
      if (!check.ok) {
        setDiscountMsg({ type: 'error', text: check.reason });
        setAppliedDiscount(null);
        setSelectedVoucherId(null);
        return;
      }
      const vMeta = getVoucherDiscountMeta(matchedV);
      setSelectedVoucherId(matchedV.id);
      setAppliedDiscount({
        id: matchedV.id,
        voucherId: matchedV.id,
        isTuitionVoucher: true,
        code: matchedV.code,
        type: vMeta.type,
        value: vMeta.value,
      });
      setDiscountMsg({ type: 'success', text: `✓ Tuition Credit Voucher Applied (${matchedV.code} · ${vMeta.label})!` });
      return;
    }

    try {
      const snap = await getDocs(query(collection(db, 'discount_codes'), where('code', '==', code), where('status', '==', 'active')));
      if (snap.empty) {
        setDiscountMsg({ type: 'error', text: 'Invalid or expired discount code.' });
        setAppliedDiscount(null);
        return;
      }

      const dData = snap.docs[0].data();
      setSelectedVoucherId(null);
      setAppliedDiscount({ id: snap.docs[0].id, ...dData });
      setDiscountMsg({ type: 'success', text: `✓ Discount applied (${dData.type === 'percentage' ? `${dData.value}% off` : `₦${dData.value} off`})` });
    } catch (e) {
      setDiscountMsg({ type: 'error', text: 'Error verifying discount code.' });
    }
  };

  const eligibleVouchers = tuitionVouchers.filter(
    (v) => isVoucherEligibleForCourse(v, course?.id, isPremiumCheckout).ok
  );
  const activeIneligibleVouchers = tuitionVouchers.filter((v) => {
    const st = getVoucherStatusInfo(v);
    return st.isActive && !isVoucherEligibleForCourse(v, course?.id, isPremiumCheckout).ok;
  });
  const selectedVoucherObj = selectedVoucherId
    ? tuitionVouchers.find((v) => v.id === selectedVoucherId)
    : null;

  const toggleApplyTuitionVoucher = (voucher) => {
    if (!voucher) return;
    if (selectedVoucherId === voucher.id) {
      setSelectedVoucherId(null);
      setAppliedDiscount(null);
      setDiscountMsg(null);
      return;
    }
    const check = isVoucherEligibleForCourse(voucher, course?.id, isPremiumCheckout);
    if (!check.ok) {
      setDiscountMsg({ type: 'error', text: check.reason });
      return;
    }
    const vMeta = getVoucherDiscountMeta(voucher);
    setDiscountCode('');
    setSelectedVoucherId(voucher.id);
    setAppliedDiscount({
      id: voucher.id,
      voucherId: voucher.id,
      isTuitionVoucher: true,
      code: voucher.code,
      type: vMeta.type,
      value: vMeta.value,
    });
    setDiscountMsg({
      type: 'success',
      text: `✓ Tuition Credit Voucher Applied (${voucher.code} · ${vMeta.label} · expires in ${check.countdownText})`,
    });
  };

  // Proof file upload to Firebase Storage
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('File too large. Max size is 5MB.');
      return;
    }
    setProofFile(file);
  };

  // Calculate net amount paid (NGN + USD equivalent from admin platform rate)
  const usdRate = Number(settings?.usd_to_ngn_rate) > 0 ? Number(settings.usd_to_ngn_rate) : 1500;
  const originalPrice = course?.price || 0;
  const isFoundationCourse = course?.id === 'foundation' || course?.tier === 'foundation';
  const isInstallmentEligible = !isPremiumCheckout && !isFoundationCourse && originalPrice >= 20000;
  const isSplit2 = isInstallmentEligible && installmentParam === '2' && existingInstallmentBalance > 0;
  const isSplit1 = isInstallmentEligible && !isSplit2 && paymentPlanMode === 'installment_1_of_2';
  const activePaymentPlan = isSplit2 ? 'installment_2_of_2' : isSplit1 ? 'installment_1_of_2' : 'full';

  let discountAmount = 0;
  if (!isSplit2 && appliedDiscount && originalPrice > 0) {
    if (appliedDiscount.isTuitionVoucher && selectedVoucherObj) {
      discountAmount = computeVoucherDiscount(selectedVoucherObj, originalPrice).amount;
    } else if (appliedDiscount.type === 'percentage') {
      discountAmount = Math.round((originalPrice * appliedDiscount.value) / 100);
    } else {
      discountAmount = Math.min(appliedDiscount.value, originalPrice);
    }
  }
  const fullNetCoursePrice = Math.max(0, originalPrice - discountAmount);
  const netPaid = isSplit2
    ? existingInstallmentBalance
    : isSplit1
      ? Math.ceil(fullNetCoursePrice / 2)
      : fullNetCoursePrice;
  const installmentBalanceRemaining = isSplit1 ? Math.max(0, fullNetCoursePrice - netPaid) : 0;
  const baseUsd = isPremiumCheckout
    ? 100
    : Number(course?.price_usd) > 0
      ? Number(course.price_usd)
      : Number((originalPrice / usdRate).toFixed(2));
  const netUsd = netPaid === 0
    ? 0
    : Math.max(
        1,
        Number(
          (originalPrice > 0 ? baseUsd * (netPaid / originalPrice) : baseUsd).toFixed(2)
        )
      );
  const discountUsd = Number(Math.max(0, baseUsd - netUsd).toFixed(2));

  // Wallet balance & partial split calculations
  const rawWalletBalance = Math.max(0, Number(userProfile?.wallet_balance || 0));
  const availableWallet = Math.max(0, rawWalletBalance - pendingWithdrawals);
  const walletApplied = useWallet && netPaid > 0 ? Math.min(availableWallet, netPaid) : 0;
  const remainingNgn = Math.max(0, netPaid - walletApplied);
  const remainingUsd = remainingNgn === 0
    ? 0
    : Math.max(
        1,
        Number(
          (originalPrice > 0 ? baseUsd * (remainingNgn / originalPrice) : baseUsd).toFixed(2)
        )
      );
  const walletUsd = Number(Math.max(0, netUsd - remainingUsd).toFixed(2));
  const isFullWalletCoverage = walletApplied > 0 && remainingNgn === 0;

  // Handle Free Enrolment Directly (originalPrice is 0 or 100% discount applied)
  const handleFreeEnrol = async (codeOverride = null) => {
    setSubmitting(true);
    try {
      const activeCode = codeOverride || appliedDiscount?.code || null;
      let cloudSuccess = false;
      try {
        const enrolFn = httpsCallable(functions, 'enrolFreeCourse');
        await enrolFn({ courseId: course.id, discountCode: activeCode });
        cloudSuccess = true;
      } catch (cloudErr) {
        console.warn('enrolFreeCourse Cloud Function fallback:', cloudErr.message);
      }

      // If Cloud Function did not execute or succeeded, ensure client records are synced
      if (!cloudSuccess) {
        const tier = course.tier || 'track';
        const includesFoundation = (tier === 'track' && course.includes_foundation !== false);
        const mainStatus = (tier === 'track' && includesFoundation) ? 'locked_pending_foundation' : 'active';

        // 1. Set main course enrolment
        await setDoc(doc(db, 'enrolments', `${currentUser.uid}_${course.id}`), {
          user_id: currentUser.uid,
          user_email: currentUser.email,
          course_id: course.id,
          course_title: course.title,
          tier: tier,
          status: mainStatus,
          progress_pct: 0,
          enrolled_at: serverTimestamp(),
          updated_at: serverTimestamp(),
          discount_code: activeCode,
          discount_percent: 100,
          granted_via: activeCode ? '100pct_discount' : 'free_course'
        }, { merge: true });

        // 2. Set foundation enrolment
        if (includesFoundation || course.id === 'foundation') {
          await setDoc(doc(db, 'enrolments', `${currentUser.uid}_foundation`), {
            user_id: currentUser.uid,
            user_email: currentUser.email,
            course_id: 'foundation',
            course_title: 'Blockchain & Cryptocurrency Foundation',
            tier: 'foundation',
            status: 'active',
            progress_pct: 0,
            enrolled_at: serverTimestamp(),
            updated_at: serverTimestamp(),
            discount_code: activeCode,
            granted_via: activeCode ? '100pct_discount' : 'free_course'
          }, { merge: true });
        }

        // 3. Record confirmed payment
        await addDoc(collection(db, 'payments'), {
          user_id: currentUser.uid,
          user_email: currentUser.email,
          course_id: course.id,
          course_title: course.title,
          is_premium: isPremiumCheckout,
          original_amount: originalPrice,
          discount_amount: discountAmount,
          discount_code: activeCode,
          discount_percent: 100,
          amount: 0,
          method: activeCode ? 'discount_code' : 'free_enrolment',
          reference: `SOFE_FREE_${Date.now()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          payment_type: 'enrolment',
          status: 'confirmed',
          created_at: serverTimestamp(),
          updated_at: serverTimestamp()
        });

        // 4. Update user document
        const userUpdates = { updated_at: serverTimestamp() };
        if (course.id === 'foundation' || includesFoundation) {
          userUpdates.foundation_enrolled = true;
        }
        if (tier === 'track' && course.id !== 'foundation') {
          userUpdates.career_enrolled = true;
        }
        await updateDoc(doc(db, 'users', currentUser.uid), userUpdates);

        // 5. Increment discount code usage if applicable
        if (appliedDiscount?.id) {
          try {
            await updateDoc(doc(db, 'discount_codes', appliedDiscount.id), {
              uses_count: increment(1),
              updated_at: serverTimestamp()
            });
          } catch(e) {}
        }
      }

      setSuccessData({
        title: 'Enrolment Activated!',
        message: 'You now have full access to your learning curriculum and the foundational course.'
      });
    } catch (err) {
      alert('Error activating free course: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Payment (Wallet, Crypto Checkout, Bank Transfer, Paystack, or 100% Free / Discount)
  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (netPaid === 0) {
      return handleFreeEnrol();
    }

    if (isFullWalletCoverage) {
      setSubmitting(true);
      setCryptoNotice(null);
      try {
        const walletCheckoutFn = httpsCallable(functions, 'completeWalletCheckout');
        const res = await walletCheckoutFn({
          mode: 'wallet_full',
          courseId: course.id,
          isPremium: isPremiumCheckout,
          discountCode: appliedDiscount?.isTuitionVoucher ? null : (appliedDiscount?.code || null),
          tuitionVoucherId: selectedVoucherObj?.id || null,
          paymentPlan: activePaymentPlan
        });
        const deductedAmt = Number(res?.data?.walletApplied ?? walletApplied);
        setUserProfile((prev) => prev ? { ...prev, wallet_balance: Math.max(0, rawWalletBalance - deductedAmt) } : prev);
        setSuccessData({
          title: isPremiumCheckout ? 'Sofe Node Premium Activated!' : 'Wallet Payment Confirmed — Enrolment Activated!',
          isPremium: isPremiumCheckout,
          message: isPremiumCheckout
            ? `₦${deductedAmt.toLocaleString('en-NG')} was deducted from your Sofe Wallet and your Premium Membership is now active! Connect with our VIP admin on WhatsApp to join the private mastermind group.`
            : `₦${deductedAmt.toLocaleString('en-NG')} was deducted from your Sofe Wallet. Your course access is now active in your Student Dashboard.`
        });
      } catch (err) {
        console.error('Full wallet checkout failed:', err);
        alert('Could not complete wallet payment: ' + (err.message || 'Please try again.'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (selectedMethod === 'crypto') {
      setSubmitting(true);
      setCryptoNotice(null);
      try {
        const initCryptoFn = httpsCallable(functions, 'initCryptoCheckout');
        const res = await initCryptoFn({
          courseId: course.id,
          isPremium: isPremiumCheckout,
          discountCode: appliedDiscount?.isTuitionVoucher ? null : (appliedDiscount?.code || null),
          tuitionVoucherId: selectedVoucherObj?.id || null,
          paymentPlan: activePaymentPlan,
          returnOrigin: window.location.origin,
          useWallet: walletApplied > 0
        });
        const checkoutUrl = res?.data?.checkoutUrl;
        if (!checkoutUrl) {
          throw new Error('Could not initialize crypto checkout session.');
        }
        window.location.href = checkoutUrl;
      } catch (err) {
        console.error('Crypto checkout init failed:', err);
        alert('Could not start crypto checkout: ' + (err.message || 'Please try again or use Bank Transfer.'));
        setSubmitting(false);
      }
      return;
    }

    // Paystack is currently unavailable
    if (selectedMethod !== 'bank') {
      alert('Card payments via Paystack are currently unavailable. Please pay with Crypto or Bank Transfer.');
      return;
    }

    if (!proofFile) {
      alert('Please select and upload your payment transfer proof receipt.');
      return;
    }

    setSubmitting(true);
    try {
      let proofUrl = null;
      if (proofFile) {
        setProofUploading(true);
        const storageRef = ref(storage, `payment_proofs/${currentUser.uid}_${Date.now()}_${proofFile.name}`);
        const snap = await uploadBytes(storageRef, proofFile);
        proofUrl = snap.ref.fullPath;
        setProofUploading(false);
      }

      if (walletApplied > 0) {
        const walletCheckoutFn = httpsCallable(functions, 'completeWalletCheckout');
        const res = await walletCheckoutFn({
          mode: 'bank_wallet',
          courseId: course.id,
          isPremium: isPremiumCheckout,
          discountCode: appliedDiscount?.isTuitionVoucher ? null : (appliedDiscount?.code || null),
          tuitionVoucherId: selectedVoucherObj?.id || null,
          paymentPlan: activePaymentPlan,
          proofUrl
        });
        const appliedNgn = Number(res?.data?.walletApplied ?? walletApplied);
        const cashDueNgn = Number(res?.data?.remainingNgn ?? remainingNgn);
        setSuccessData({
          title: 'Payment received — awaiting verification',
          isPremium: isPremiumCheckout,
          message: isPremiumCheckout
            ? `Your transfer proof (₦${cashDueNgn.toLocaleString('en-NG')}) + Sofe Wallet reservation (₦${appliedNgn.toLocaleString('en-NG')}) has been recorded. Your Premium Membership activates once our team verifies the transfer.`
            : `We've received your transfer proof for the remaining ₦${cashDueNgn.toLocaleString('en-NG')} alongside ₦${appliedNgn.toLocaleString('en-NG')} from your Sofe Wallet. Your enrolment activates once verified.`
        });
        return;
      }

      const reference = `SOFE_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

      // 1. Record in payments table (status: 'pending_approval' until admin confirms)
      await addDoc(collection(db, 'payments'), {
        user_id: currentUser.uid,
        user_email: currentUser.email,
        course_id: course.id,
        course_title: course.title,
        is_premium: isPremiumCheckout,
        original_amount: originalPrice,
        discount_amount: discountAmount,
        amount: netPaid,
        full_net_amount: fullNetCoursePrice,
        payment_plan: activePaymentPlan,
        installment_stage: isSplit2 ? 2 : isSplit1 ? 1 : null,
        installment_balance_ngn: installmentBalanceRemaining,
        method: selectedMethod,
        reference: reference,
        proof_url: proofUrl,
        discount_code: appliedDiscount?.code || null,
        tuition_voucher_id: selectedVoucherObj?.id || null,
        tuition_voucher_code: selectedVoucherObj?.code || null,
        // Pending until an admin confirms the transfer. On confirmation the server grants
        // access: grantCourseAccessOnPaymentApproval (courses) / grantPremiumOnPaymentApproval (VIP)
        payment_type: isPremiumCheckout ? 'premium' : 'enrolment',
        status: 'pending_approval',
        created_at: serverTimestamp()
      });

      // 2. Student may create ONLY a pending enrolment doc in enrolments (access locked until admin confirms)
      if (!isPremiumCheckout && course?.id) {
        await setDoc(doc(db, 'enrolments', `${currentUser.uid}_${course.id}`), {
          user_id: currentUser.uid,
          user_email: currentUser.email,
          course_id: course.id,
          course_title: course.title,
          tier: course.tier || 'track',
          status: 'pending',
          progress_pct: 0,
          enrolled_at: serverTimestamp(),
          updated_at: serverTimestamp()
        }, { merge: true });
      }

      // 4. Commission logic
      if (userProfile?.referred_by && netPaid > 0) {
        try {
          const refSnap = await getDoc(doc(db, 'users', userProfile.referred_by));
          if (refSnap.exists()) {
            const refData = refSnap.data();
            const refTierInfo = getEffectiveAffiliateTier(refData);
            const directRate = refTierInfo.rate;
            const directAmt = Math.round(netPaid * directRate);

            await addDoc(collection(db, 'commissions'), {
              user_id: userProfile.referred_by,
              payer_uid: currentUser.uid,
              payer_email: currentUser.email,
              course_id: course.id,
              net_paid: netPaid,
              rate: directRate,
              amount: directAmt,
              tier: refTierInfo.tier.toLowerCase(),
              description: `${Math.round(directRate * 100)}% Direct commission from ${currentUser.email} on ${course.title} (${refTierInfo.tierName})`,
              status: 'pending',
              created_at: serverTimestamp()
            });
          }
        } catch (commErr) {
          console.warn('Commission recording note:', commErr);
        }
      }

      setSuccessData({
        title: 'Payment received — awaiting verification',
        isPremium: isPremiumCheckout,
        message: isPremiumCheckout
          ? 'Your $100 VIP payment proof has been recorded. Your Premium Membership will be activated once our team verifies the transfer. Meanwhile, connect with our VIP admin on WhatsApp to join the private mastermind group.'
          : "We've received your transfer proof. Your enrolment will be activated once our team verifies the payment — you'll see it in your dashboard."
      });
    } catch (err) {
      console.error('Payment submission failed:', err);
      alert('Error submitting payment: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--white, #fff)' }}>
        <p>Initializing secure checkout...</p>
      </div>
    );
  }

  return (
    <div className="payment-root-wrapper" style={{ background: '#040810', color: '#c8d7f0', minHeight: '100vh', fontFamily: 'Poppins, sans-serif', padding: '7.5rem 1.5rem 4rem' }}>
      <div style={{ maxWidth: 960, margin: '0 auto' }}>
        {/* SUCCESS STATE */}
        {successData ? (
          <div className="payment-card" style={{
            background: '#0a1628',
            border: '1px solid rgba(20,40,255,0.25)',
            borderRadius: 16,
            padding: '3rem 2rem',
            textAlign: 'center'
          }}>
            <div style={{ fontSize: '3rem', marginBottom: '1rem', color: successData.isPremium ? '#38bdf8' : '#10b981' }}>
              <i className={successData.isPremium ? 'fa-solid fa-gem' : 'fa-solid fa-circle-check'} aria-hidden="true" />
            </div>
            <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--white, #fff)', marginBottom: '0.6rem' }}>
              {successData.title}
            </h2>
            <p style={{ color: 'rgba(200,215,240,0.8)', fontSize: '0.9rem', maxWidth: 520, margin: '0 auto 2rem', lineHeight: 1.6 }}>
              {successData.message}
            </p>

            {successData.isPremium && (
              <div style={{ marginBottom: '2rem' }}>
                <a
                  href={VIP_ADMIN_WA}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: '#25D366',
                    color: '#000',
                    padding: '0.75rem 1.8rem',
                    borderRadius: 8,
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem'
                  }}
                >
                  <i className="fa-brands fa-whatsapp" aria-hidden="true" /> Contact VIP Admin on WhatsApp <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </a>
              </div>
            )}

            <div>
              <Link
                href="/dashboard"
                style={{
                  background: '#1428FF',
                  color: '#fff',
                  padding: '0.65rem 1.6rem',
                  borderRadius: 6,
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  textDecoration: 'none'
                }}
              >
                Go to Student Dashboard →
              </Link>
            </div>
          </div>
        ) : (
          /* CHECKOUT FORM */
          <div>
            <div style={{ marginBottom: '1.75rem' }}>
              <Link
                href="/academy"
                className="payment-back-btn"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  background: 'rgba(20,40,255,0.08)',
                  border: '1px solid rgba(200,215,240,0.2)',
                  borderRadius: 6,
                  padding: '0.45rem 1rem',
                  fontSize: '0.78rem',
                  color: 'var(--white, #fff)',
                  textDecoration: 'none',
                  fontWeight: 500,
                  transition: 'all 0.2s'
                }}
              >
                ← Back to academy
              </Link>
            </div>

            <h1 style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--white, #fff)', marginBottom: '0.35rem' }}>
              Complete your enrolment
            </h1>
            <p style={{ color: 'var(--muted, #94a3b8)', fontSize: '0.9rem', marginBottom: '2rem' }}>
              Pay with your Sofe Wallet Balance (full or partial), Cryptocurrency (instant activation), or Bank Transfer.
            </p>

            {pendingCryptoOrder && (
              <div className="payment-card" style={{
                background: 'rgba(20,40,255,0.12)',
                border: '1px solid rgba(59,130,246,0.4)',
                borderRadius: 12,
                padding: '1.25rem 1.5rem',
                marginBottom: '1.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap'
              }}>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--white, #fff)', fontSize: '0.95rem', marginBottom: '0.2rem' }}>
                    ⏳ Confirming Blockchain Settlement ({pendingCryptoOrder.reference})
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'rgba(200,215,240,0.8)' }}>
                    Amount: <strong>${Number(pendingCryptoOrder.amount_usd || netUsd).toFixed(2)} USD</strong> (₦{Number(pendingCryptoOrder.amount || netPaid).toLocaleString('en-NG')}) · This page updates automatically once settled.
                  </div>
                </div>
                <Link href="/dashboard" style={{ background: '#1428FF', color: '#fff', padding: '0.55rem 1rem', borderRadius: 6, fontSize: '0.78rem', fontWeight: 600, textDecoration: 'none' }}>
                  Go to Dashboard →
                </Link>
              </div>
            )}

            {cryptoNotice && (
              <div
                className={cryptoNotice.type === 'error' ? 'payment-notice-err' : 'payment-notice-warn'}
                style={{
                  background: cryptoNotice.type === 'error' ? 'rgba(239,68,68,0.12)' : 'rgba(255,138,0,0.12)',
                  border: `1px solid ${cryptoNotice.type === 'error' ? 'rgba(239,68,68,0.4)' : 'rgba(255,138,0,0.4)'}`,
                  color: cryptoNotice.type === 'error' ? '#fca5a5' : '#fdba74',
                  borderRadius: 10,
                  padding: '0.9rem 1.15rem',
                  fontSize: '0.82rem',
                  marginBottom: '1.5rem'
                }}
              >
                {cryptoNotice.text}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '2.5rem', alignItems: 'start' }}>
              {/* LEFT: PAYMENT METHOD & FORM */}
              <div>
                <form onSubmit={handleSubmitPayment} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  {/* 2-Part Split Payment Toggle (Career Tracks ONLY — strictly disabled for Foundation & VIP) */}
                  {isInstallmentEligible && !isSplit2 && (
                    <div className="payment-card" style={{ background: '#080E1A', border: '1px solid rgba(20,40,255,0.28)', borderRadius: 12, padding: '1rem 1.15rem' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--white, #fff)', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <i className="fa-solid fa-layer-group" style={{ color: '#FF8A00' }} aria-hidden="true" />
                        <span>Choose Your Tuition Plan</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.7rem' }}>
                        <button
                          type="button"
                          onClick={() => setPaymentPlanMode('full')}
                          style={{
                            textAlign: 'left',
                            padding: '0.8rem 0.9rem',
                            borderRadius: 10,
                            cursor: 'pointer',
                            border: paymentPlanMode === 'full' ? '2px solid #10b981' : '1px solid rgba(200,215,240,0.18)',
                            background: paymentPlanMode === 'full' ? 'rgba(16,185,129,0.1)' : 'transparent',
                            color: 'var(--white, #fff)',
                          }}
                        >
                          <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>Full Tuition (100%)</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--muted, #94a3b8)', marginTop: '0.18rem' }}>
                            ₦{fullNetCoursePrice.toLocaleString('en-NG')} · All modules unlocked
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentPlanMode('installment_1_of_2')}
                          style={{
                            textAlign: 'left',
                            padding: '0.8rem 0.9rem',
                            borderRadius: 10,
                            cursor: 'pointer',
                            border: paymentPlanMode === 'installment_1_of_2' ? '2px solid #FF8A00' : '1px solid rgba(200,215,240,0.18)',
                            background: paymentPlanMode === 'installment_1_of_2' ? 'rgba(255,138,0,0.1)' : 'transparent',
                            color: 'var(--white, #fff)',
                          }}
                        >
                          <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>2-Part Split (50% / 50%)</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--muted, #94a3b8)', marginTop: '0.18rem' }}>
                            ₦{Math.ceil(fullNetCoursePrice / 2).toLocaleString('en-NG')} now · Unlocks Modules 1–3
                          </div>
                        </button>
                      </div>
                      {isSplit1 && (
                        <div style={{ marginTop: '0.6rem', fontSize: '0.72rem', color: '#FF8A00' }}>
                          Remaining 50% balance (<strong>₦{installmentBalanceRemaining.toLocaleString('en-NG')}</strong>) is due anytime before starting Module 4.
                        </div>
                      )}
                    </div>
                  )}

                  {isSplit2 && (
                    <div className="payment-card" style={{ background: 'rgba(255,138,0,0.1)', border: '1px solid rgba(255,138,0,0.4)', borderRadius: 12, padding: '1rem 1.15rem', fontSize: '0.8rem' }}>
                      <strong style={{ color: '#FF8A00' }}>2nd &amp; Final Installment Payment</strong>
                      <div style={{ color: 'var(--muted, rgba(200,215,240,0.8))', marginTop: '0.2rem' }}>
                        Pay your remaining balance of <strong>₦{existingInstallmentBalance.toLocaleString('en-NG')}</strong> to unlock Module 4 through Final Certification.
                      </div>
                    </div>
                  )}

                  {originalPrice > 0 && netPaid > 0 && (
                    <div
                      className="payment-card"
                      style={{
                        background: useWallet && availableWallet > 0 ? 'rgba(16,185,129,0.08)' : '#080E1A',
                        border: useWallet && availableWallet > 0 ? '1px solid rgba(16,185,129,0.45)' : '1px solid rgba(200,215,240,0.18)',
                        borderRadius: 12,
                        padding: '1rem 1.15rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--white, #fff)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            <i className="fa-solid fa-wallet" style={{ color: '#FF8A00' }} aria-hidden="true" />
                            <span>Pay with Sofe Wallet Balance</span>
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--muted, rgba(200,215,240,0.75))', marginTop: '0.2rem' }}>
                            Available balance: <strong style={{ color: availableWallet > 0 ? '#10b981' : 'var(--muted, rgba(200,215,240,0.6))' }}>₦{availableWallet.toLocaleString('en-NG')}</strong>
                            {pendingWithdrawals > 0 && (
                              <span style={{ color: '#D97706' }}> (₦{pendingWithdrawals.toLocaleString('en-NG')} locked in pending payout)</span>
                            )}
                          </div>
                        </div>

                        <label
                          className={`payment-wallet-toggle ${useWallet && availableWallet > 0 ? 'applied' : ''}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            cursor: availableWallet > 0 ? 'pointer' : 'not-allowed',
                            opacity: availableWallet > 0 ? 1 : 0.6,
                            background: useWallet && availableWallet > 0 ? '#10b981' : 'var(--blue-dim, rgba(255,255,255,0.06))',
                            border: useWallet && availableWallet > 0 ? '1px solid #10b981' : '1px solid var(--border, rgba(200,215,240,0.2))',
                            color: useWallet && availableWallet > 0 ? '#03150d' : 'var(--white, #fff)',
                            borderRadius: 8,
                            padding: '0.45rem 0.85rem',
                            fontSize: '0.78rem',
                            fontWeight: 700
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={useWallet && availableWallet > 0}
                            disabled={availableWallet <= 0}
                            onChange={(e) => setUseWallet(e.target.checked)}
                            style={{ accentColor: '#03150d', cursor: availableWallet > 0 ? 'pointer' : 'not-allowed' }}
                          />
                          <span>{useWallet && availableWallet > 0 ? 'Wallet Applied' : 'Apply Wallet'}</span>
                        </label>
                      </div>

                      {walletApplied > 0 && (
                        <div style={{
                          marginTop: '0.75rem',
                          paddingTop: '0.7rem',
                          borderTop: '1px solid rgba(200,215,240,0.12)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '0.5rem',
                          fontSize: '0.78rem'
                        }}>
                          <span style={{ color: '#10b981', fontWeight: 600 }}>
                            ✓ Using ₦{walletApplied.toLocaleString('en-NG')} from wallet
                          </span>
                          <span style={{ color: remainingNgn === 0 ? '#10b981' : '#FF8A00', fontWeight: 700 }}>
                            {remainingNgn === 0
                              ? 'Remaining to Pay: ₦0 (Covered 100%!)'
                              : `Remaining Balance to Pay: ₦${remainingNgn.toLocaleString('en-NG')} ($${remainingUsd.toFixed(2)} USD)`}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {originalPrice > 0 && !isFullWalletCoverage && (
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--white, #fff)', display: 'block', marginBottom: '0.6rem' }}>
                        {walletApplied > 0 ? 'Pay remaining balance with' : 'Payment method'}
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.85rem' }}>
                        <button
                          type="button"
                          onClick={() => setSelectedMethod('crypto')}
                          className={`payment-method-card ${selectedMethod === 'crypto' ? 'active' : ''}`}
                          style={{
                            background: selectedMethod === 'crypto' ? 'rgba(20,40,255,0.16)' : '#080E1A',
                            border: selectedMethod === 'crypto' ? '2px solid #FF8A00' : '1px solid rgba(200,215,240,0.15)',
                            borderRadius: 12,
                            padding: '1.15rem 0.85rem',
                            textAlign: 'center',
                            cursor: 'pointer',
                            transition: 'all 0.2s'
                          }}
                        >
                          <div style={{ fontSize: '1.5rem', marginBottom: '0.3rem', color: '#FF8A00' }}><i className="fa-solid fa-coins" aria-hidden="true" /></div>
                          <div className="method-title" style={{ fontWeight: 700, fontSize: '0.84rem', color: '#fff' }}>Pay Securely with Crypto</div>
                          <div className="method-sub" style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.2rem' }}>100+ coins · Instant access</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedMethod('bank')}
                          className={`payment-method-card ${selectedMethod === 'bank' ? 'active' : ''}`}
                          style={{
                            background: selectedMethod === 'bank' ? 'rgba(20,40,255,0.16)' : '#080E1A',
                            border: selectedMethod === 'bank' ? '2px solid #FF8A00' : '1px solid rgba(200,215,240,0.15)',
                            borderRadius: 12,
                            padding: '1.15rem 0.85rem',
                            textAlign: 'center',
                            cursor: 'pointer',
                            transition: 'all 0.2s'
                          }}
                        >
                          <div style={{ fontSize: '1.5rem', marginBottom: '0.3rem', color: '#6b8cff' }}><i className="fa-solid fa-building-columns" aria-hidden="true" /></div>
                          <div className="method-title" style={{ fontWeight: 700, fontSize: '0.84rem', color: '#fff' }}>Bank Transfer</div>
                          <div className="method-sub" style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.7)', marginTop: '0.2rem' }}>Send &amp; upload receipt</div>
                        </button>
                        <button
                          type="button"
                          disabled
                          aria-disabled="true"
                          title="Card payments via Paystack are coming soon"
                          className="payment-method-card"
                          style={{
                            background: '#080E1A',
                            border: '1px solid rgba(200,215,240,0.15)',
                            borderRadius: 12,
                            padding: '1.15rem 0.85rem',
                            textAlign: 'center',
                            cursor: 'not-allowed',
                            opacity: 0.45,
                            transition: 'all 0.2s'
                          }}
                        >
                          <div style={{ fontSize: '1.5rem', marginBottom: '0.3rem', color: '#94a3b8' }}><i className="fa-solid fa-credit-card" aria-hidden="true" /></div>
                          <div className="method-title" style={{ fontWeight: 700, fontSize: '0.84rem', color: '#fff' }}>Card / Bank App</div>
                          <div className="method-sub" style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.65)', marginTop: '0.2rem' }}>Paystack — Coming soon</div>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Full Wallet Coverage Info Panel */}
                  {isFullWalletCoverage && (
                    <div className="payment-card" style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.35)', borderRadius: 10, padding: '1.2rem', fontSize: '0.84rem' }}>
                      <div style={{ color: '#10b981', fontWeight: 700, marginBottom: '0.35rem', fontSize: '0.92rem' }}><i className="fa-solid fa-wallet" aria-hidden="true" /> Paying 100% with Sofe Wallet</div>
                      <p style={{ color: 'rgba(200,215,240,0.85)', fontSize: '0.78rem', lineHeight: 1.55, margin: '0 0 0.5rem' }}>
                        Your Sofe Wallet balance covers the full cost (₦{walletApplied.toLocaleString('en-NG')}). Click below to deduct this amount and activate immediately.
                      </p>
                      <div style={{ fontSize: '0.76rem', color: 'rgba(200,215,240,0.7)' }}>
                        Wallet balance after payment: <strong style={{ color: 'var(--white, #fff)' }}>₦{(availableWallet - walletApplied).toLocaleString('en-NG')}</strong>
                      </div>
                    </div>
                  )}

                  {/* Crypto Checkout Info Panel */}
                  {selectedMethod === 'crypto' && remainingNgn > 0 && (
                    <div className="payment-card" style={{ background: '#080E1A', border: '1px solid rgba(20,40,255,0.28)', borderRadius: 10, padding: '1.2rem', fontSize: '0.82rem' }}>
                      <div style={{ color: '#FF8A00', fontWeight: 700, marginBottom: '0.45rem', fontSize: '0.9rem' }}>Sofe Group Crypto Checkout</div>
                      <p style={{ color: 'rgba(200,215,240,0.8)', fontSize: '0.78rem', lineHeight: 1.55, margin: '0 0 0.7rem' }}>
                        Pay with USDT, BTC, ETH, SOL, TON, or 100+ supported digital assets through Sofe Group Payment Checkout. {walletApplied > 0 ? `Your ₦${walletApplied.toLocaleString('en-NG')} wallet balance will be deducted alongside settlement.` : 'Your enrolment activates automatically upon confirmation.'}
                      </p>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', paddingTop: '0.6rem', borderTop: '1px solid rgba(200,215,240,0.1)' }}>
                        <span style={{ color: '#10b981', fontWeight: 700, fontSize: '0.92rem' }}>
                          {walletApplied > 0 ? 'Remaining Due: ' : 'Amount Due: '}${remainingUsd.toFixed(2)} USD <span style={{ color: 'rgba(200,215,240,0.65)', fontWeight: 500, fontSize: '0.78rem' }}>(₦{remainingNgn.toLocaleString('en-NG')})</span>
                        </span>
                        <span style={{ fontSize: '0.68rem', color: 'rgba(200,215,240,0.55)' }}>
                          Rate: ₦{usdRate.toLocaleString('en-NG')}/$1
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Bank Account Details */}
                  {selectedMethod === 'bank' && remainingNgn > 0 && (
                    <div className="payment-card" style={{ background: '#080E1A', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 10, padding: '1.2rem', fontSize: '0.82rem' }}>
                      <div style={{ color: '#FF8A00', fontWeight: 700, marginBottom: '0.5rem', fontSize: '0.9rem' }}>Transfer Settlement Details</div>
                      <div style={{ marginBottom: '0.3rem' }}>Bank: <strong>{settings.bank_name || 'Access Bank / GTBank'}</strong></div>
                      <div style={{ marginBottom: '0.3rem' }}>Account Number: <strong style={{ color: '#FF8A00', fontSize: '0.95rem' }}>{settings.bank_account_number || '0123456789'}</strong></div>
                      <div style={{ marginBottom: '0.5rem' }}>Account Name: <strong>{settings.bank_account_name || 'Sofe Group Limited'}</strong></div>
                      <div style={{ color: '#10b981', fontWeight: 700, fontSize: '0.9rem' }}>
                        Pay Exactly: ₦{remainingNgn.toLocaleString('en-NG')} <span style={{ color: 'rgba(200,215,240,0.65)', fontWeight: 500, fontSize: '0.78rem' }}>(~${remainingUsd.toFixed(2)} USD)</span>
                      </div>
                      {walletApplied > 0 && (
                        <div style={{ marginTop: '0.4rem', fontSize: '0.74rem', color: '#8DA6FF' }}>
                          + ₦{walletApplied.toLocaleString('en-NG')} will be deducted from your Sofe Wallet once our team confirms your transfer.
                        </div>
                      )}
                    </div>
                  )}

                  {netPaid === 0 && originalPrice > 0 && (
                    <div className="payment-card" style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 10, padding: '1.2rem', fontSize: '0.85rem' }}>
                      <div style={{ color: '#10b981', fontWeight: 700, marginBottom: '0.3rem', fontSize: '0.92rem' }}><i className="fa-solid fa-award" aria-hidden="true" /> 100% Full Scholarship Applied</div>
                      <div style={{ color: 'rgba(200,215,240,0.85)', fontSize: '0.78rem' }}>
                        Your discount code covers the entire tuition fee. No payment or bank transfer receipt is required. Click below to activate your enrolment immediately.
                      </div>
                    </div>
                  )}

                  {/* 10% Tuition Completion Voucher Selector (Non-Withdrawable • Another Course Only) */}
                  {originalPrice > 0 && (eligibleVouchers.length > 0 || activeIneligibleVouchers.length > 0) && (
                    <div
                      className="payment-card"
                      style={{
                        background: selectedVoucherObj ? 'rgba(16,185,129,0.1)' : '#080E1A',
                        border: selectedVoucherObj ? '1px solid rgba(16,185,129,0.45)' : '1px solid rgba(255,138,0,0.3)',
                        borderRadius: 12,
                        padding: '1rem 1.15rem'
                      }}
                    >
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--white, #fff)', marginBottom: '0.35rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <span><i className="fa-solid fa-graduation-cap" style={{ color: '#FF8A00' }} aria-hidden="true" /> Tuition Credit Vouchers</span>
                        <span style={{ fontSize: '0.66rem', color: '#FF8A00', fontWeight: 700 }}>NON-WITHDRAWABLE · COURSE ENROLMENT ONLY</span>
                      </div>

                      {eligibleVouchers.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          {eligibleVouchers.map((v) => {
                            const info = getVoucherStatusInfo(v);
                            const vMeta = getVoucherDiscountMeta(v);
                            const isSelected = selectedVoucherId === v.id;
                            return (
                              <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
                                <div style={{ fontSize: '0.74rem', color: 'var(--muted, rgba(200,215,240,0.78))' }}>
                                  <strong>{v.code}</strong> ({vMeta.label}) · From {v.source_course_title || v.source_course_id} · <span style={{ color: '#FF8A00', fontWeight: 700 }}><i className="fa-solid fa-hourglass-half" aria-hidden="true" /> {info.countdownText}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => toggleApplyTuitionVoucher(v)}
                                  style={{
                                    background: isSelected ? '#10b981' : '#FF8A00',
                                    color: isSelected ? '#03150d' : '#000',
                                    border: 'none',
                                    borderRadius: 8,
                                    padding: '0.45rem 0.9rem',
                                    fontSize: '0.76rem',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                  }}
                                >
                                  {isSelected ? `✓ ${vMeta.shortLabel} Applied (Remove)` : `Apply ${vMeta.label}`}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.74rem', color: 'var(--muted, rgba(200,215,240,0.72))' }}>
                          Your active Tuition Credit Voucher applies to eligible Career Track courses (not the same completed course or VIP membership).
                        </div>
                      )}
                    </div>
                  )}

                  {/* Discount Code Input */}
                  {originalPrice > 0 && (
                    <div>
                      <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--white, #fff)', display: 'block', marginBottom: '0.5rem' }}>
                        Have a discount code?
                      </label>
                      <div style={{ display: 'flex', gap: '0.6rem' }}>
                        <input
                          type="text"
                          placeholder="Enter code (e.g., EARLYBIRD)"
                          value={discountCode}
                          onChange={(e) => setDiscountCode(e.target.value)}
                          style={{
                            flex: 1,
                            background: 'var(--deep, #080E1A)',
                            border: '1px solid var(--border, rgba(200,215,240,0.2))',
                            borderRadius: 8,
                            padding: '0.75rem 1rem',
                            color: 'var(--white, #fff)',
                            fontSize: '0.82rem'
                          }}
                        />
                        <button
                          type="button"
                          onClick={handleApplyDiscount}
                          style={{
                            background: '#FF8A00',
                            border: 'none',
                            color: '#000',
                            borderRadius: 8,
                            padding: '0.75rem 1.4rem',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Apply
                        </button>
                      </div>
                      {discountMsg && (
                        <div style={{ marginTop: '0.5rem', fontSize: '0.74rem', color: discountMsg.type === 'success' ? '#10b981' : '#EF4444' }}>
                          {discountMsg.text}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Proof Upload (Only required if remainingNgn > 0 for Bank Transfer) */}
                  {selectedMethod === 'bank' && remainingNgn > 0 && (
                    <div>
                      <label style={{ fontSize: '0.78rem', color: 'rgba(200,215,240,0.8)', display: 'block', marginBottom: '0.4rem' }}>
                        Upload Payment Proof (Receipt Screenshot / PDF)
                      </label>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleFileUpload}
                        style={{ fontSize: '0.8rem', color: 'rgba(200,215,240,0.8)' }}
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    style={{
                      width: '100%',
                      background: '#FF8A00',
                      color: '#000',
                      border: 'none',
                      borderRadius: 8,
                      padding: '1rem',
                      fontSize: '0.95rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      marginTop: '0.5rem',
                      boxShadow: '0 4px 16px rgba(255,138,0,0.35)',
                      letterSpacing: '0.5px'
                    }}
                  >
                    {submitting
                      ? isFullWalletCoverage
                        ? 'Activating via Wallet...'
                        : selectedMethod === 'crypto'
                          ? 'Redirecting to Sofe Group Checkout...'
                          : 'Processing Payment...'
                      : netPaid === 0
                        ? 'Activate Free Enrolment →'
                        : isFullWalletCoverage
                          ? `Pay ₦${walletApplied.toLocaleString('en-NG')} with Wallet & Activate →`
                          : selectedMethod === 'crypto'
                            ? `Pay $${remainingUsd.toFixed(2)} Securely with Crypto →`
                            : `Complete Bank Transfer (₦${remainingNgn.toLocaleString('en-NG')}) →`}
                  </button>

                  <div style={{ textAlign: 'center', fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                    <i className="fa-solid fa-lock" aria-hidden="true" />
                    <span>
                      {isFullWalletCoverage
                        ? 'Instant verification via Sofe Wallet'
                        : selectedMethod === 'crypto'
                          ? 'Secured by Sofe Group Payment Checkout'
                          : 'Secure payment verification by Sofe Node'}
                    </span>
                  </div>
                </form>
              </div>

              {/* RIGHT: ORDER SUMMARY */}
              <div className="payment-card" style={{ background: '#080E1A', border: '1px solid rgba(200,215,240,0.15)', borderRadius: 16, padding: '2rem' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#fff', marginBottom: '1.25rem' }}>Order summary</h3>

                <div className="payment-summary-box" style={{ background: 'rgba(20,40,255,0.08)', border: '1px solid rgba(20,40,255,0.2)', borderRadius: 10, padding: '1.25rem', marginBottom: '1.5rem' }}>
                  <div style={{ display: 'inline-block', background: 'rgba(255,138,0,0.15)', color: '#FF8A00', borderRadius: 4, padding: '0.2rem 0.5rem', fontSize: '0.68rem', fontWeight: 700, marginBottom: '0.6rem' }}>
                    ◆ {course?.tier === 'foundation' ? 'FOUNDATION (SUBSIDIZED)' : course?.tier === 'executive' ? 'EXECUTIVE' : 'CAREER TRACK'}
                  </div>
                  <div className="summary-title" style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', marginBottom: '0.4rem' }}>{course?.title}</div>
                  <div className="summary-desc" style={{ fontSize: '0.78rem', color: 'rgba(200,215,240,0.7)', lineHeight: 1.6, marginBottom: '0.8rem' }}>
                    {course?.description}
                  </div>
                  <div style={{ background: 'rgba(20,40,255,0.12)', border: '1px solid rgba(20,40,255,0.25)', borderRadius: 6, padding: '0.6rem 0.8rem', fontSize: '0.74rem', color: '#8DA6FF' }}>
                    {course?.tier === 'foundation'
                      ? '✓ Subsidized course access — verified on-chain certificate upon completion.'
                      : course?.includes_foundation !== false
                      ? '✓ Foundation Course included in payment — unlocks automatically upon enrolment.'
                      : '✓ Specialized Career Track curriculum with capstone project.'}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: 'rgba(200,215,240,0.85)', marginBottom: '0.8rem', gap: '1rem' }}>
                  <span>{course?.title}</span>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <strong>₦{originalPrice.toLocaleString('en-NG')}</strong>
                    <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)' }}>${baseUsd.toFixed(2)} USD</div>
                  </div>
                </div>

                {discountAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: '#10b981', marginBottom: '0.8rem', gap: '1rem' }}>
                    <span>Discount:</span>
                    <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <strong>-₦{discountAmount.toLocaleString('en-NG')}</strong>
                      <div style={{ fontSize: '0.72rem' }}>-${discountUsd.toFixed(2)} USD</div>
                    </div>
                  </div>
                )}

                {walletApplied > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: '#8DA6FF', marginBottom: '0.8rem', gap: '1rem' }}>
                    <span>Sofe Wallet Applied:</span>
                    <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <strong>-₦{walletApplied.toLocaleString('en-NG')}</strong>
                      <div style={{ fontSize: '0.72rem' }}>-${walletUsd.toFixed(2)} USD</div>
                    </div>
                  </div>
                )}

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  borderTop: '1px solid rgba(200,215,240,0.15)',
                  paddingTop: '1rem',
                  marginTop: '1rem',
                  fontSize: '1.25rem',
                  fontWeight: 800,
                  color: '#FF8A00'
                }}>
                  <span>{walletApplied > 0 ? 'Remaining Due' : 'Total'}</span>
                  <div style={{ textAlign: 'right' }}>
                    <div>₦{remainingNgn.toLocaleString('en-NG')}</div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#10b981' }}>
                      ${remainingUsd.toFixed(2)} USD
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: '1.5rem', fontSize: '0.75rem', color: 'rgba(200,215,240,0.6)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <i className="fa-solid fa-gem" style={{ color: '#38bdf8' }} aria-hidden="true" />
                  <span>Lifetime access — learn at your own pace, no expiry.</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
