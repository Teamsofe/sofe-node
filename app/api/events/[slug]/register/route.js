import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifySignedInUser, sanitizeUntrustedText } from '@/lib/aiEditorialAdapter';
import {
  calculateTicketFees,
  NGN_PER_USD_ESTIMATE,
  normalizeRegistrationConfig,
  toIsoString,
} from '@/lib/eventsHelper';
import {
  generateTicketCode,
  signTicketPayload,
} from '@/lib/eventsServer';

export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) {
      return NextResponse.json(
        {
          success: false,
          error: 'Create or sign in to a free Sofe Node account to claim your event ticket & QR pass.',
        },
        { status: 401 }
      );
    }

    const slug = decodeURIComponent(String(params?.slug || '')).trim().toLowerCase();
    const evRef = adminDb.collection('events').doc(slug);
    const evDoc = await evRef.get();
    if (!evDoc.exists) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }
    const ev = evDoc.data() || {};
    if (ev.status !== 'published') {
      return NextResponse.json({ success: false, error: 'Registration is closed for this event.' }, { status: 409 });
    }

    // Check if user already holds a non-rejected ticket for this event
    const existingSnap = await adminDb
      .collection('event_tickets')
      .where('event_slug', '==', slug)
      .where('user_id', '==', actor.uid)
      .get();

    const activeExisting = existingSnap.docs.find((d) => d.data()?.status !== 'rejected');
    if (activeExisting) {
      const td = activeExisting.data() || {};
      return NextResponse.json({
        success: true,
        already_registered: true,
        ticket: {
          id: activeExisting.id,
          ticket_code: td.ticket_code || '',
          qr_token: td.qr_token || '',
          tier_id: td.tier_id || '',
          tier_name: td.tier_name || 'General Admission',
          unit_price_ngn: Number(td.unit_price_ngn || 0),
          platform_fee_ngn: Number(td.platform_fee_ngn || 0),
          total_paid_ngn: Number(td.total_paid_ngn || 0),
          payment_method: td.payment_method || 'free',
          status: td.status || 'confirmed',
          checked_in: Boolean(td.checked_in),
          checked_in_at: toIsoString(td.checked_in_at),
          user_name: td.user_name || '',
          user_email: td.user_email || '',
          created_at: toIsoString(td.created_at),
        },
      });
    }

    const body = await request.json().catch(() => ({}));
    const tiers = Array.isArray(ev.ticket_tiers) && ev.ticket_tiers.length > 0
      ? ev.ticket_tiers
      : [{ id: 'general', name: 'General Admission', price_ngn: 0, capacity: 0 }];

    const requestedTierId = String(body.tier_id || tiers[0].id || 'general');
    const selectedTier = tiers.find((t) => String(t.id) === requestedTierId) || tiers[0];
    const tierCap = Math.max(0, Number(selectedTier.capacity || 0));

    // Check tier capacity if capped
    if (tierCap > 0) {
      const tierSnap = await adminDb
        .collection('event_tickets')
        .where('event_slug', '==', slug)
        .get();
      const soldCount = tierSnap.docs.filter((d) => {
        const td = d.data() || {};
        return td.status !== 'rejected' && String(td.tier_id) === String(selectedTier.id);
      }).length;
      if (soldCount >= tierCap) {
        return NextResponse.json(
          { success: false, error: `${selectedTier.name} is sold out.` },
          { status: 409 }
        );
      }
    }

    // Apply optional promo code discount
    let unitPrice = Math.max(0, Math.round(Number(selectedTier.price_ngn || 0)));
    let promoApplied = '';
    const enteredPromo = String(body.promo_code || '').trim().toUpperCase();
    if (
      unitPrice > 0 &&
      enteredPromo &&
      ev.promo_code?.code &&
      enteredPromo === String(ev.promo_code.code).toUpperCase() &&
      Number(ev.promo_code.discount_percent || 0) > 0
    ) {
      const pct = Math.min(100, Math.max(0, Number(ev.promo_code.discount_percent)));
      unitPrice = Math.max(0, Math.round(unitPrice * (1 - pct / 100)));
      promoApplied = enteredPromo;
    }

    const fees = calculateTicketFees(unitPrice, ev.fee_mode || 'pass', ev.organizer_plan || 'starter');
    const userRef = adminDb.collection('users').doc(actor.uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const attendeeName =
      sanitizeUntrustedText(body.attendee_name, 100) ||
      `${userData.first_name || ''} ${userData.last_name || ''}`.trim() ||
      userData.username ||
      actor.email.split('@')[0] ||
      'Sofian Attendee';
    const attendeeEmail = (userData.email || actor.email || '').toLowerCase();

    const refCode = sanitizeUntrustedText(body.ref_code || '', 32).toUpperCase();
    const chapterSlug = sanitizeUntrustedText(body.chapter_slug || ev.chapter_slug || userData.node_slug || '', 60).toLowerCase();

    const ticketRef = adminDb.collection('event_tickets').doc();
    const ticketCode = generateTicketCode();
    const qrToken = signTicketPayload({
      ticketId: ticketRef.id,
      eventSlug: slug,
      ticketCode,
      uid: actor.uid,
    });
    const nowIso = new Date().toISOString();

    // Validate registration questions (Phone, ETH, SOL, custom questions)
    const regCfg = normalizeRegistrationConfig(ev.registration_config);
    const rawAnswers = body.registration_answers && typeof body.registration_answers === 'object' ? body.registration_answers : {};
    const registrationAnswers = {};
    const phoneVal = sanitizeUntrustedText(rawAnswers.phone || body.phone || userData.phone || '', 40);
    const ethVal = sanitizeUntrustedText(rawAnswers.eth_address || body.eth_address || '', 80);
    const solVal = sanitizeUntrustedText(rawAnswers.sol_address || body.sol_address || '', 80);

    if (regCfg.phone === 'required' && !phoneVal) {
      return NextResponse.json({ success: false, error: 'Phone / WhatsApp number is required.' }, { status: 400 });
    }
    if (regCfg.eth_address === 'required' && !ethVal) {
      return NextResponse.json({ success: false, error: 'ETH / EVM wallet address is required.' }, { status: 400 });
    }
    if (regCfg.sol_address === 'required' && !solVal) {
      return NextResponse.json({ success: false, error: 'Solana wallet address is required.' }, { status: 400 });
    }
    if (phoneVal) registrationAnswers.phone = phoneVal;
    if (ethVal) registrationAnswers.eth_address = ethVal;
    if (solVal) registrationAnswers.sol_address = solVal;

    for (const q of regCfg.custom_questions || []) {
      const rawVal = rawAnswers[q.id];
      if (q.type === 'checkbox' || q.type === 'terms') {
        const checked = Boolean(rawVal === true || rawVal === 'true' || rawVal === 'Yes');
        if (q.required && !checked) {
          return NextResponse.json({ success: false, error: `Please complete: "${q.label}"` }, { status: 400 });
        }
        registrationAnswers[q.id] = checked ? 'Yes' : 'No';
      } else if (Array.isArray(rawVal)) {
        const joined = rawVal.map((x) => sanitizeUntrustedText(x, 120)).filter(Boolean).join(', ');
        if (q.required && !joined) {
          return NextResponse.json({ success: false, error: `Please answer: "${q.label}"` }, { status: 400 });
        }
        registrationAnswers[q.id] = joined;
      } else {
        const cleanVal = sanitizeUntrustedText(rawVal || '', 600);
        if (q.required && !cleanVal) {
          return NextResponse.json({ success: false, error: `Please answer: "${q.label}"` }, { status: 400 });
        }
        registrationAnswers[q.id] = cleanVal;
      }
    }

    let paymentMethod = 'free';
    let status = ev.require_approval ? 'pending_approval' : 'confirmed';
    let paymentReference = sanitizeUntrustedText(body.payment_reference || '', 140);
    let cryptoUsdAmount = 0;

    if (fees.buyerTotalNgn > 0) {
      const requestedMethod = String(body.payment_method || 'crypto').toLowerCase();

      if (requestedMethod === 'paystack') {
        return NextResponse.json(
          { success: false, error: 'Paystack instant split checkout is activating soon. Please complete your order with Crypto (USDT/USDC) for now.' },
          { status: 503 }
        );
      }

      if (requestedMethod === 'wallet') {
        if (!ev.is_sofe_community_event) {
          return NextResponse.json(
            { success: false, error: 'Sofe Wallet payment is only available for official Sofe Node Community Events. Please pay with Crypto (USDT/USDC).' },
            { status: 400 }
          );
        }
        paymentMethod = 'wallet';
        try {
          await adminDb.runTransaction(async (tx) => {
            const freshUser = await tx.get(userRef);
            const currentBal = Number(freshUser.data()?.wallet_balance || 0);
            if (currentBal < fees.buyerTotalNgn) {
              throw new Error(`INSUFFICIENT_WALLET:${currentBal}`);
            }
            tx.update(userRef, {
              wallet_balance: currentBal - fees.buyerTotalNgn,
            });
            const txLogRef = adminDb.collection('wallet_transactions').doc();
            tx.set(txLogRef, {
              user_id: actor.uid,
              type: 'debit',
              amount_ngn: fees.buyerTotalNgn,
              category: 'event_ticket',
              description: `Event Ticket: ${ev.title} (${selectedTier.name})`,
              event_slug: slug,
              ticket_code: ticketCode,
              created_at: FieldValue.serverTimestamp(),
            });
          });
          status = ev.require_approval ? 'pending_approval' : 'confirmed';
          paymentReference = paymentReference || `WALLET-${ticketCode}`;
        } catch (txErr) {
          if (String(txErr?.message || '').startsWith('INSUFFICIENT_WALLET:')) {
            const bal = Number(String(txErr.message).split(':')[1] || 0);
            return NextResponse.json(
              {
                success: false,
                error: `Insufficient Sofe Wallet balance (₦${bal.toLocaleString('en-NG')}). Ticket total is ₦${fees.buyerTotalNgn.toLocaleString('en-NG')}.`,
              },
              { status: 400 }
            );
          }
          throw txErr;
        }
      } else {
        // Default for paid external events: Crypto (USDT/USDC) with TX hash verification
        paymentMethod = 'crypto';
        cryptoUsdAmount = Number((fees.buyerTotalNgn / NGN_PER_USD_ESTIMATE).toFixed(2));
        status = 'pending_payment';
        if (!paymentReference || paymentReference.length < 8) {
          return NextResponse.json(
            { success: false, error: 'Please paste your on-chain Crypto transaction hash / TX signature so your ticket can be confirmed.' },
            { status: 400 }
          );
        }
      }
    }

    const ticketDoc = {
      ticket_code: ticketCode,
      qr_token: qrToken,
      event_slug: slug,
      event_title: String(ev.title || 'Event'),
      event_start_at: ev.start_at || nowIso,
      event_cover_image: String(ev.cover_image || ''),
      event_city: String(ev.city || ''),
      user_id: actor.uid,
      user_name: attendeeName,
      user_email: attendeeEmail,
      phone: phoneVal,
      eth_address: ethVal,
      sol_address: solVal,
      registration_answers: registrationAnswers,
      tier_id: String(selectedTier.id),
      tier_name: String(selectedTier.name),
      unit_price_ngn: fees.unitPriceNgn,
      platform_fee_ngn: fees.platformFeeNgn,
      total_paid_ngn: fees.buyerTotalNgn,
      host_net_ngn: fees.hostNetNgn,
      crypto_usd_amount: cryptoUsdAmount,
      crypto_network: paymentMethod === 'crypto' ? String(ev.crypto_payout_wallet?.network || 'Solana') : '',
      crypto_token: paymentMethod === 'crypto' ? String(ev.crypto_payout_wallet?.token || 'USDT') : '',
      host_payout_wallet: paymentMethod === 'crypto' ? String(ev.crypto_payout_wallet?.address || '') : '',
      payout_status:
        paymentMethod === 'crypto'
          ? (ev.organizer_plan === 'pro' ? 'direct_pro' : 'queued_split')
          : paymentMethod === 'wallet'
            ? 'internal_community'
            : 'free',
      promo_applied: promoApplied,
      payment_method: paymentMethod,
      payment_reference: paymentReference,
      status,
      checked_in: false,
      checked_in_at: null,
      ref_code: refCode,
      chapter_slug: chapterSlug,
      created_at: nowIso,
    };

    await ticketRef.set(ticketDoc);

    if (status === 'confirmed') {
      await evRef.update({
        rsvp_count: FieldValue.increment(1),
        revenue_ngn: FieldValue.increment(fees.hostNetNgn),
        platform_fees_ngn: FieldValue.increment(fees.platformFeeNgn),
        updated_at: nowIso,
      });
    }

    return NextResponse.json(
      {
        success: true,
        already_registered: false,
        ticket: {
          id: ticketRef.id,
          ...ticketDoc,
        },
        meeting_url: status === 'confirmed' ? String(ev.meeting_url || '') : '',
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/events/[slug]/register] Error:', err?.message || err);
    return NextResponse.json({ success: false, error: 'Registration failed. Please try again.' }, { status: 500 });
  }
}
