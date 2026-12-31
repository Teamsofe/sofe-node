import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifySignedInUser, sanitizeUntrustedText } from '@/lib/aiEditorialAdapter';
import {
  EVENT_CATEGORIES,
  isTopSofeEvent,
  normalizeEventCover,
  normalizeRegistrationConfig,
  sanitizePublicEvent,
  slugifyEventTitle,
} from '@/lib/eventsHelper';
import { randomShortCode } from '@/lib/eventsServer';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const scope = (searchParams.get('scope') || 'upcoming').toLowerCase();
    const category = (searchParams.get('category') || '').trim().toLowerCase();
    const city = (searchParams.get('city') || '').trim().toLowerCase();
    const priceType = (searchParams.get('priceType') || 'all').toLowerCase();
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const snap = await adminDb.collection('events').limit(200).get();
    const nowMs = Date.now();
    // Treat events starting within the last 6 hours as still upcoming/live
    const liveCutoffMs = nowMs - 6 * 60 * 60 * 1000;

    let events = snap.docs
      .map((d) => sanitizePublicEvent(d.id, d.data() || {}))
      .filter((ev) => ev.status === 'published' && ev.visibility !== 'private');

    if (scope === 'upcoming') {
      events = events.filter((ev) => {
        const t = ev.end_at ? new Date(ev.end_at).getTime() : ev.start_at ? new Date(ev.start_at).getTime() : 0;
        return t === 0 || t >= liveCutoffMs;
      });
      events.sort((a, b) => {
        const aTop = isTopSofeEvent(a);
        const bTop = isTopSofeEvent(b);
        if (aTop !== bTop) return aTop ? -1 : 1;
        return new Date(a.start_at || 0).getTime() - new Date(b.start_at || 0).getTime();
      });
    } else if (scope === 'past') {
      events = events.filter((ev) => {
        const t = ev.end_at ? new Date(ev.end_at).getTime() : ev.start_at ? new Date(ev.start_at).getTime() : 0;
        return t > 0 && t < liveCutoffMs;
      });
      events.sort((a, b) => new Date(b.start_at || 0).getTime() - new Date(a.start_at || 0).getTime());
    } else {
      events.sort((a, b) => new Date(b.start_at || 0).getTime() - new Date(a.start_at || 0).getTime());
    }

    if (category && category !== 'all') {
      events = events.filter((ev) => ev.category.toLowerCase() === category);
    }
    if (city && city !== 'all') {
      events = events.filter((ev) => ev.city.toLowerCase().includes(city));
    }
    if (priceType === 'free') {
      events = events.filter((ev) => ev.is_free || ev.min_price_ngn <= 0);
    } else if (priceType === 'paid') {
      events = events.filter((ev) => !ev.is_free);
    }
    if (search) {
      events = events.filter((ev) =>
        `${ev.title} ${ev.tagline} ${ev.description} ${ev.city} ${ev.venue_name} ${ev.host_name} ${ev.category}`
          .toLowerCase()
          .includes(search)
      );
    }

    const availableCities = Array.from(
      new Set(
        snap.docs
          .map((d) => String(d.data()?.city || '').trim())
          .filter(Boolean)
      )
    ).sort();

    return NextResponse.json({
      success: true,
      events,
      cities: availableCities,
      categories: EVENT_CATEGORIES,
    });
  } catch (err) {
    console.error('[GET /api/events] Error:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Failed to load events.' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const actor = await verifySignedInUser(request);
    if (!actor) {
      return NextResponse.json(
        { success: false, error: 'Sign in with a free Sofe Node account to host an event.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const title = sanitizeUntrustedText(body.title, 140);
    if (!title || title.length < 4) {
      return NextResponse.json({ success: false, error: 'Event title must be at least 4 characters.' }, { status: 400 });
    }

    const startDate = new Date(body.start_at || '');
    if (Number.isNaN(startDate.getTime())) {
      return NextResponse.json({ success: false, error: 'Please provide a valid event start date & time.' }, { status: 400 });
    }
    const endDateRaw = body.end_at ? new Date(body.end_at) : null;
    const endDate = endDateRaw && !Number.isNaN(endDateRaw.getTime()) && endDateRaw > startDate
      ? endDateRaw
      : new Date(startDate.getTime() + 2 * 60 * 60 * 1000);

    const venueType = ['physical', 'online', 'hybrid'].includes(body.venue_type)
      ? body.venue_type
      : 'physical';
    const category = EVENT_CATEGORIES.includes(body.category) ? body.category : 'Meetup';

    // Load host profile for display name and organizer plan
    const userSnap = await adminDb.collection('users').doc(actor.uid).get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const hostName =
      sanitizeUntrustedText(body.host_name, 80) ||
      `${userData.first_name || ''} ${userData.last_name || ''}`.trim() ||
      userData.username ||
      actor.email.split('@')[0] ||
      'Sofe Organizer';

    // Normalize ticket tiers
    const rawTiers = Array.isArray(body.ticket_tiers) ? body.ticket_tiers : [];
    let tiers = rawTiers
      .slice(0, 8)
      .map((t, idx) => ({
        id: String(t.id || `tier-${idx + 1}`).toLowerCase().replace(/[^a-z0-9_-]/g, '') || `tier-${idx + 1}`,
        name: sanitizeUntrustedText(t.name, 60) || `Tier ${idx + 1}`,
        price_ngn: Math.max(0, Math.round(Number(t.price_ngn || 0))),
        capacity: Math.max(0, Math.round(Number(t.capacity || 0))),
        description: sanitizeUntrustedText(t.description, 160),
      }))
      .filter((t) => Boolean(t.name));

    if (tiers.length === 0) {
      tiers = [
        {
          id: 'general',
          name: 'General Admission',
          price_ngn: 0,
          capacity: Math.max(0, Math.round(Number(body.capacity || 0))),
          description: 'Free attendee pass with QR check-in',
        },
      ];
    }

    const promoCodeRaw = String(body.promo_code?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    const promoPct = Math.min(100, Math.max(0, Math.round(Number(body.promo_code?.discount_percent || 0))));

    const staffEmails = Array.isArray(body.checkin_staff_emails)
      ? body.checkin_staff_emails
      : String(body.checkin_staff_emails || '')
          .split(/[,\n;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e.includes('@'));

    // Generate unique slug
    let slug = slugifyEventTitle(body.slug || title);
    const existing = await adminDb.collection('events').doc(slug).get();
    if (existing.exists) {
      slug = `${slug}-${randomShortCode(4).toLowerCase()}`;
    }

    const nowIso = new Date().toISOString();
    const isAdminUser = userData.role === 'admin' || userData.admin_role === 'super_admin';
    const organizerPlan = isAdminUser || userData.event_organizer_plan === 'pro' ? 'pro' : 'starter';

    if (!body.accepted_terms) {
      return NextResponse.json(
        { success: false, error: 'You must agree to the Sofe Events Terms of Use before publishing.' },
        { status: 400 }
      );
    }

    const visibility = body.visibility === 'private' ? 'private' : 'public';
    const isSofeCommunityEvent = Boolean(isAdminUser && body.is_sofe_community_event);
    const cryptoAddr = String(body.crypto_payout_wallet?.address || '').trim().slice(0, 120);
    const cryptoPayoutWallet = cryptoAddr
      ? {
          network: sanitizeUntrustedText(body.crypto_payout_wallet?.network || 'Solana', 30),
          token: body.crypto_payout_wallet?.token === 'USDC' ? 'USDC' : 'USDT',
          address: cryptoAddr,
        }
      : null;

    const eventDoc = {
      slug,
      title,
      tagline: sanitizeUntrustedText(body.tagline, 180),
      description: String(body.description || '').trim().slice(0, 12000),
      category,
      cover_image: normalizeEventCover(body.cover_image || ''),
      start_at: startDate.toISOString(),
      end_at: endDate.toISOString(),
      venue_type: venueType,
      city: sanitizeUntrustedText(body.city, 60) || (venueType === 'online' ? 'Online' : 'Nigeria'),
      country: sanitizeUntrustedText(body.country, 60) || 'Nigeria',
      venue_name: sanitizeUntrustedText(body.venue_name, 120),
      venue_address: sanitizeUntrustedText(body.venue_address, 220),
      meeting_url: String(body.meeting_url || '').trim().slice(0, 500),
      chapter_slug: sanitizeUntrustedText(body.chapter_slug, 60).toLowerCase(),
      host_uid: actor.uid,
      host_name: hostName,
      host_email: (userData.email || actor.email || '').toLowerCase(),
      organizer_plan: organizerPlan,
      fee_mode: body.fee_mode === 'absorb' ? 'absorb' : 'pass',
      visibility,
      require_approval: Boolean(body.require_approval),
      is_sofe_community_event: isSofeCommunityEvent,
      accepted_terms_at: nowIso,
      ticket_tiers: tiers,
      promo_code: promoCodeRaw && promoPct > 0 ? { code: promoCodeRaw, discount_percent: promoPct } : null,
      crypto_payout_wallet: cryptoPayoutWallet,
      payout_bank: body.payout_bank?.account_number
        ? {
            bank_name: sanitizeUntrustedText(body.payout_bank.bank_name, 80),
            account_number: String(body.payout_bank.account_number).replace(/[^0-9]/g, '').slice(0, 20),
            account_name: sanitizeUntrustedText(body.payout_bank.account_name, 100),
            paystack_subaccount_code: sanitizeUntrustedText(body.payout_bank.paystack_subaccount_code || '', 60),
          }
        : null,
      bank_details: body.bank_details?.account_number
        ? {
            bank_name: sanitizeUntrustedText(body.bank_details.bank_name, 80),
            account_number: String(body.bank_details.account_number).replace(/[^0-9]/g, '').slice(0, 20),
            account_name: sanitizeUntrustedText(body.bank_details.account_name, 100),
          }
        : null,
      registration_config: normalizeRegistrationConfig(body.registration_config),
      checkin_staff_emails: Array.from(new Set(staffEmails)).slice(0, 20),
      status: 'published',
      rsvp_count: 0,
      checked_in_count: 0,
      revenue_ngn: 0,
      platform_fees_ngn: 0,
      created_at: nowIso,
      updated_at: nowIso,
    };

    await adminDb.collection('events').doc(slug).set(eventDoc);

    return NextResponse.json(
      {
        success: true,
        slug,
        event: sanitizePublicEvent(slug, eventDoc),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/events] Error:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Failed to create event.' },
      { status: 500 }
    );
  }
}
