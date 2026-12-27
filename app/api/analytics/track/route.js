import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

const BOT_RX = /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|bingpreview|lighthouse|headlesschrome|ptst|ahrefs|semrush/i;
const SKIP_PREFIXES = ['/admin', '/api', '/_next', '/vendor', '/css', '/images', '/fonts'];

// Best-effort per-instance flood guard
const recentHits = new Map();

function getWatDateStr() {
  return new Date(Date.now() + 3600000).toISOString().slice(0, 10);
}

function normalizePath(raw) {
  if (typeof raw !== 'string') return null;
  let clean = raw.split('?')[0].split('#')[0].trim();
  if (!clean.startsWith('/')) clean = '/' + clean;
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  if (!clean || clean.length > 120) return null;

  for (const prefix of SKIP_PREFIXES) {
    if (clean === prefix || clean.startsWith(prefix + '/')) return null;
  }

  // Group dynamic per-item/user routes cleanly so page maps stay compact
  if (clean.startsWith('/u/')) return '/u/[profile]';
  if (clean.startsWith('/verify/')) return '/verify/[cert]';
  if (clean.startsWith('/wrapped/2026/')) return '/wrapped/2026/[user]';
  if (clean.startsWith('/join/')) return '/join/[node]';
  if (/^\/bounties\/[^/]+$/.test(clean)) return '/bounties/[id]';

  return clean;
}

function encodePageKey(path) {
  if (path === '/') return 'home';
  return path
    .replace(/^\//, '')
    .replace(/\//g, '__')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 80) || 'home';
}

export async function POST(request) {
  try {
    const ua = request.headers.get('user-agent') || '';
    if (BOT_RX.test(ua)) {
      return NextResponse.json({ ok: true, skipped: 'bot' });
    }

    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'anon';
    const now = Date.now();
    const rateKey = `${ip}_${ua.slice(0, 24)}`;
    const bucket = recentHits.get(rateKey) || { count: 0, ts: now };
    if (now - bucket.ts > 60000) {
      bucket.count = 0;
      bucket.ts = now;
    }
    bucket.count += 1;
    recentHits.set(rateKey, bucket);
    if (recentHits.size > 2000) recentHits.clear();
    if (bucket.count > 60) {
      return NextResponse.json({ ok: true, skipped: 'rate_limited' });
    }

    const body = await request.json().catch(() => null);
    const cleanPath = normalizePath(body?.path);
    if (!cleanPath) {
      return NextResponse.json({ ok: true, skipped: 'ignored_path' });
    }

    const device = body?.device === 'mobile' ? 'mobile' : 'desktop';
    const isUnique = body?.is_unique_daily === true;
    const dateStr = getWatDateStr();
    const pageKey = encodePageKey(cleanPath);

    await adminDb.collection('daily_analytics').doc(dateStr).set(
      {
        date: dateStr,
        updated_at: FieldValue.serverTimestamp(),
        total_views: FieldValue.increment(1),
        unique_visitors: FieldValue.increment(isUnique ? 1 : 0),
        devices: {
          [device]: FieldValue.increment(1),
        },
        pages: {
          [pageKey]: FieldValue.increment(1),
        },
        page_paths: {
          [pageKey]: cleanPath,
        },
      },
      { merge: true }
    );

    return NextResponse.json({ ok: true, date: dateStr, path: cleanPath });
  } catch (err) {
    // Fail soft so missing local admin credentials never break navigation
    return NextResponse.json({ ok: false, skipped: err?.code || 'error' });
  }
}
