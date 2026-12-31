import { NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { classifyTrafficSource, normalizeTrafficSourceKey } from '@/lib/trafficSource';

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
    const rawSource = typeof body?.source === 'string' ? body.source.trim() : '';
    const refHost = typeof body?.referrer_host === 'string' ? body.referrer_host.trim() : '';
    const source = rawSource
      ? normalizeTrafficSourceKey(rawSource)
      : classifyTrafficSource({ referrer: refHost });

    const dateStr = getWatDateStr();
    const pageKey = encodePageKey(cleanPath);
    const blogSlug = cleanPath.startsWith('/blog/') && cleanPath.length > 6
      ? cleanPath.slice(6).split('/')[0]
      : null;

    const payload = {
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
      sources: {
        [source]: FieldValue.increment(1),
      },
      page_sources: {
        [pageKey]: {
          [source]: FieldValue.increment(1),
        },
      },
    };
    if (blogSlug) {
      payload.blog_views = { [blogSlug]: FieldValue.increment(1) };
      payload.blog_sources = { [source]: FieldValue.increment(1) };
      payload.blog_post_sources = {
        [blogSlug]: {
          [source]: FieldValue.increment(1),
        },
      };
    }

    await adminDb.collection('daily_analytics').doc(dateStr).set(payload, { merge: true });

    if (blogSlug) {
      try {
        const directSnap = await adminDb.collection('blog').doc(blogSlug).get();
        const incPayload = {
          views: FieldValue.increment(1),
          [`sources.${source}`]: FieldValue.increment(1),
        };
        if (directSnap.exists) {
          await directSnap.ref.update(incPayload);
        } else {
          const bySlugSnap = await adminDb.collection('blog').where('slug', '==', blogSlug).limit(1).get();
          if (!bySlugSnap.empty) {
            await bySlugSnap.docs[0].ref.update(incPayload);
          }
        }
      } catch (_) {}
    }

    return NextResponse.json({ ok: true, date: dateStr, path: cleanPath, source });
  } catch (err) {
    // Fail soft so missing local admin credentials never break navigation
    return NextResponse.json({ ok: false, skipped: err?.code || 'error' });
  }
}
