import { normalizeEditorialImageUrl } from './sanitizeHtml.js';

export const EVENT_CATEGORIES = [
  'Meetup',
  'Workshop',
  'Hackathon',
  'Conference',
  'Campus Node',
  'Webinar',
  'AMA & Spaces',
];

export const NGN_PER_USD_ESTIMATE = 1550;

export const SOFE_CRYPTO_ESCROW_WALLETS = {
  Solana: {
    USDT: process.env.NEXT_PUBLIC_SOFE_SOL_ESCROW || 'SofeTreasurySolanaUSDTAutoSplit',
    USDC: process.env.NEXT_PUBLIC_SOFE_SOL_ESCROW || 'SofeTreasurySolanaUSDCAutoSplit',
  },
  'BSC (BEP-20)': {
    USDT: process.env.NEXT_PUBLIC_SOFE_EVM_ESCROW || '0x0000000000000000000000000000000000000000',
    USDC: process.env.NEXT_PUBLIC_SOFE_EVM_ESCROW || '0x0000000000000000000000000000000000000000',
  },
  Base: {
    USDT: process.env.NEXT_PUBLIC_SOFE_EVM_ESCROW || '0x0000000000000000000000000000000000000000',
    USDC: process.env.NEXT_PUBLIC_SOFE_EVM_ESCROW || '0x0000000000000000000000000000000000000000',
  },
  Ethereum: {
    USDT: process.env.NEXT_PUBLIC_SOFE_EVM_ESCROW || '0x0000000000000000000000000000000000000000',
    USDC: process.env.NEXT_PUBLIC_SOFE_EVM_ESCROW || '0x0000000000000000000000000000000000000000',
  },
};

export function isTopSofeEvent(ev = {}) {
  if (ev.is_sofe_community_event) return true;
  const title = String(ev.title || '').toLowerCase();
  const host = String(ev.host_name || '').toLowerCase();
  return (
    title.includes('sofe node') ||
    title.includes('blockchain career expo') ||
    title.includes('bce ') ||
    host.includes('sofe node') ||
    host.includes('sofe group')
  );
}

export function getCryptoSettlementWallet(ev = {}) {
  const network = ev?.crypto_payout_wallet?.network || 'Solana';
  const token = ev?.crypto_payout_wallet?.token === 'USDC' ? 'USDC' : 'USDT';
  const hostAddress = String(ev?.crypto_payout_wallet?.address || '').trim();
  // Organizer Pro (0% fee) settles directly to host wallet.
  // Paid Starter (3.5% + ₦50) uses Sofe Crypto Split Settlement escrow when configured.
  if (ev?.organizer_plan === 'pro' && hostAddress) {
    return {
      network,
      token,
      address: hostAddress,
      isSplitEscrow: false,
      label: 'Direct Organizer Pro Settlement (0% fee)',
    };
  }
  const escrowAddr = SOFE_CRYPTO_ESCROW_WALLETS[network]?.[token] || '';
  const hasRealEscrow = escrowAddr && !escrowAddr.startsWith('SofeTreasury') && !/^0x0+$/.test(escrowAddr);
  return {
    network,
    token,
    address: hasRealEscrow ? escrowAddr : hostAddress,
    isSplitEscrow: hasRealEscrow,
    hostAddress,
    label: hasRealEscrow
      ? 'Sofe Crypto Split Settlement (Auto-splits host net minus 3.5% + ₦50)'
      : 'Split-tracked settlement (Host receives 96.5% − ₦50; fee logged in ledger)',
  };
}

export const REGISTRATION_QUESTION_TYPES = [
  { id: 'text', label: 'Text', icon: 'fa-solid fa-font', desc: 'Short or multi-line response' },
  { id: 'options', label: 'Options', icon: 'fa-solid fa-list-check', desc: 'Single or multi-select choices' },
  { id: 'social', label: 'Social Profile', icon: 'fa-regular fa-circle-user', desc: 'X / LinkedIn / Telegram handle' },
  { id: 'company', label: 'Company', icon: 'fa-regular fa-building', desc: 'Company, school, or DAO' },
  { id: 'checkbox', label: 'Checkbox', icon: 'fa-regular fa-square-check', desc: 'Yes/No confirmation box' },
  { id: 'terms', label: 'Terms', icon: 'fa-solid fa-file-signature', desc: 'Event rules or consent agreement' },
  { id: 'phone', label: 'Phone', icon: 'fa-solid fa-mobile-screen-button', desc: 'WhatsApp or mobile number' },
  { id: 'website', label: 'Website', icon: 'fa-solid fa-link', desc: 'Portfolio, GitHub, or URL' },
];

export const DEFAULT_REGISTRATION_CONFIG = {
  phone: 'optional',
  eth_address: 'off',
  sol_address: 'off',
  custom_questions: [],
};

export function normalizeRegistrationConfig(raw = null) {
  const validMode = (v, fallback = 'off') => (v === 'required' || v === 'optional' || v === 'off' ? v : fallback);
  const validTypes = new Set(REGISTRATION_QUESTION_TYPES.map((t) => t.id));
  const rawQuestions = Array.isArray(raw?.custom_questions) ? raw.custom_questions : [];
  const custom_questions = rawQuestions
    .slice(0, 20)
    .map((q, idx) => ({
      id: String(q.id || `q_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || `q_${idx + 1}`,
      type: validTypes.has(q.type) ? q.type : 'text',
      label: String(q.label || '').trim().slice(0, 220),
      length: q.length === 'multiline' ? 'multiline' : 'short',
      multi_select: Boolean(q.multi_select),
      options: Array.isArray(q.options)
        ? q.options.map((o) => String(o || '').trim().slice(0, 80)).filter(Boolean).slice(0, 15)
        : String(q.options || '')
            .split(',')
            .map((o) => o.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 15),
      required: Boolean(q.required),
    }))
    .filter((q) => Boolean(q.label));

  return {
    phone: validMode(raw?.phone, 'optional'),
    eth_address: validMode(raw?.eth_address, 'off'),
    sol_address: validMode(raw?.sol_address, 'off'),
    custom_questions,
  };
}

export const EVENT_PRICING_PLANS = {
  free: {
    id: 'free',
    name: 'Community Free',
    feeLabel: '₦0',
    subtitle: 'Free meetups, campus node activations, workshops & AMAs',
    perks: [
      'Unlimited free tickets & instant QR passes',
      'Mandatory Sofe Node signup funnel on every RSVP',
      'Door QR check-in scanner + auto +5 XP for attendees',
      'Verified IRL attendance badge on attendee Web3 CVs',
      'Export attendee CSV & shareable event landing page',
    ],
  },
  starter: {
    id: 'starter',
    name: 'Paid Starter',
    feeLabel: '3.5% + ₦50',
    subtitle: 'Per paid ticket sold — pass fee to buyer or absorb as host',
    perks: [
      'Multi-tier tickets (Early Bird, General, VIP, Sponsor)',
      'Promo / discount codes & capacity caps per tier',
      'Automated Crypto & fiat payment gateway split payouts',
      'Assign check-in staff emails for multi-door scanning',
      'Transparent low fees built for African event organizers',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Organizer Pro',
    feeLabel: '₦25,000/mo',
    subtitle: '0% platform ticketing fee for high-volume brands & campuses',
    perks: [
      '0% Sofe Events fee on all paid ticket sales',
      'Priority placement on /events discovery hero',
      'Custom campus chapter attribution & referral tracking',
      'Dedicated Sofe Node promotion across Blog & Community',
      'Direct support for expos, conferences & brand tours',
    ],
  },
};

export function slugifyEventTitle(title = '') {
  const base = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 56);
  return base || `sofe-event-${Date.now().toString(36)}`;
}

export function calculateTicketFees(unitPriceNgn, feeMode = 'pass', organizerPlan = 'starter') {
  const unit = Math.max(0, Math.round(Number(unitPriceNgn) || 0));
  if (unit <= 0) {
    return {
      unitPriceNgn: 0,
      platformFeeNgn: 0,
      buyerTotalNgn: 0,
      hostNetNgn: 0,
      feeMode: 'free',
    };
  }
  if (organizerPlan === 'pro') {
    return {
      unitPriceNgn: unit,
      platformFeeNgn: 0,
      buyerTotalNgn: unit,
      hostNetNgn: unit,
      feeMode: 'pro_zero',
    };
  }
  const platformFeeNgn = Math.round(unit * 0.035) + 50;
  if (feeMode === 'absorb') {
    return {
      unitPriceNgn: unit,
      platformFeeNgn,
      buyerTotalNgn: unit,
      hostNetNgn: Math.max(0, unit - platformFeeNgn),
      feeMode: 'absorb',
    };
  }
  return {
    unitPriceNgn: unit,
    platformFeeNgn,
    buyerTotalNgn: unit + platformFeeNgn,
    hostNetNgn: unit,
    feeMode: 'pass',
  };
}

export function normalizeEventCover(rawUrl = '') {
  const cleaned = String(rawUrl || '').trim();
  if (!cleaned) return '';
  return normalizeEditorialImageUrl(cleaned);
}

export function toIsoString(val) {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val?.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {
      return null;
    }
  }
  if (val instanceof Date) return val.toISOString();
  return null;
}

export function formatEventDateWAT(isoStr, { includeTime = true } = {}) {
  if (!isoStr) return 'TBA';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return 'TBA';
  try {
    const datePart = new Intl.DateTimeFormat('en-NG', {
      timeZone: 'Africa/Lagos',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
    if (!includeTime) return datePart;
    const timePart = new Intl.DateTimeFormat('en-NG', {
      timeZone: 'Africa/Lagos',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);
    return `${datePart} · ${timePart} WAT`;
  } catch {
    return d.toUTCString();
  }
}

export function sanitizePublicEvent(slug, raw = {}, tierCounts = {}) {
  const tiers = Array.isArray(raw.ticket_tiers) && raw.ticket_tiers.length > 0
    ? raw.ticket_tiers.map((t, idx) => {
        const id = String(t.id || `tier-${idx + 1}`);
        const cap = Math.max(0, Number(t.capacity || 0));
        const sold = Math.max(0, Number(tierCounts[id] ?? t.sold ?? 0));
        return {
          id,
          name: String(t.name || 'General Admission'),
          price_ngn: Math.max(0, Math.round(Number(t.price_ngn || 0))),
          capacity: cap,
          sold,
          remaining: cap > 0 ? Math.max(0, cap - sold) : null,
          description: String(t.description || ''),
        };
      })
    : [
        {
          id: 'general',
          name: 'General Admission',
          price_ngn: 0,
          capacity: 0,
          sold: Number(tierCounts.general || raw.rsvp_count || 0),
          remaining: null,
          description: 'Free Sofe Node attendee pass',
        },
      ];

  const minPrice = tiers.reduce(
    (min, t) => Math.min(min, t.price_ngn),
    tiers[0]?.price_ngn ?? 0
  );
  const maxPrice = tiers.reduce((max, t) => Math.max(max, t.price_ngn), 0);

  return {
    slug,
    title: String(raw.title || 'Untitled Event'),
    tagline: String(raw.tagline || ''),
    description: String(raw.description || ''),
    category: String(raw.category || 'Meetup'),
    cover_image: normalizeEventCover(raw.cover_image || ''),
    start_at: toIsoString(raw.start_at),
    end_at: toIsoString(raw.end_at),
    venue_type: raw.venue_type === 'online' || raw.venue_type === 'hybrid' ? raw.venue_type : 'physical',
    city: String(raw.city || (raw.venue_type === 'online' ? 'Online' : 'Nigeria')),
    country: String(raw.country || 'Nigeria'),
    venue_name: String(raw.venue_name || ''),
    venue_address: String(raw.venue_address || ''),
    chapter_slug: String(raw.chapter_slug || ''),
    host_name: String(raw.host_name || 'Sofe Node'),
    host_uid: String(raw.host_uid || ''),
    organizer_plan: raw.organizer_plan === 'pro' ? 'pro' : 'starter',
    fee_mode: raw.fee_mode === 'absorb' ? 'absorb' : 'pass',
    ticket_tiers: tiers,
    min_price_ngn: minPrice,
    max_price_ngn: maxPrice,
    is_free: maxPrice <= 0,
    has_promo: Boolean(raw.promo_code?.code && Number(raw.promo_code?.discount_percent || 0) > 0),
    bank_details: raw.bank_details?.account_number
      ? {
          bank_name: String(raw.bank_details.bank_name || ''),
          account_number: String(raw.bank_details.account_number || ''),
          account_name: String(raw.bank_details.account_name || ''),
        }
      : null,
    status: String(raw.status || 'published'),
    visibility: raw.visibility === 'private' ? 'private' : 'public',
    require_approval: Boolean(raw.require_approval),
    is_sofe_community_event: Boolean(raw.is_sofe_community_event),
    accepted_terms_at: toIsoString(raw.accepted_terms_at),
    crypto_payout_wallet: raw.crypto_payout_wallet?.address
      ? {
          network: String(raw.crypto_payout_wallet.network || 'Solana'),
          token: String(raw.crypto_payout_wallet.token || 'USDT'),
          address: String(raw.crypto_payout_wallet.address || ''),
        }
      : null,
    payout_bank: raw.payout_bank?.account_number
      ? {
          bank_name: String(raw.payout_bank.bank_name || ''),
          account_number: String(raw.payout_bank.account_number || ''),
          account_name: String(raw.payout_bank.account_name || ''),
          paystack_subaccount_code: String(raw.payout_bank.paystack_subaccount_code || ''),
        }
      : null,
    registration_config: normalizeRegistrationConfig(raw.registration_config),
    rsvp_count: Math.max(0, Number(raw.rsvp_count || 0)),
    checked_in_count: Math.max(0, Number(raw.checked_in_count || 0)),
    created_at: toIsoString(raw.created_at),
    updated_at: toIsoString(raw.updated_at),
  };
}
