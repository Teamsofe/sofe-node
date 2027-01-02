import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { adminDb, getAdminAuth, FieldValue } from '@/lib/firebaseAdmin';
import { cleanupExpiredNewsIntake, NEWS_INTAKE_TTL_MS } from '@/lib/newsIntakeCleanup';

export const dynamic = 'force-dynamic';

const RSS_FEEDS = [
  { name: 'TechCabal', url: 'https://techcabal.com/feed/' },
  { name: 'Techpoint Africa', url: 'https://techpoint.africa/feed/' },
  { name: 'Disrupt Africa', url: 'https://disruptafrica.com/feed/' },
  { name: 'Web3 Jobs & Grants', url: 'https://news.google.com/rss/search?q=web3+grants+OR+bounties+OR+blockchain+jobs+hiring&hl=en-US&gl=US&ceid=US:en' },
  { name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/' },
  { name: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
  { name: 'Decrypt', url: 'https://decrypt.co/feed' },
];

const EDITORIAL_ROLES = new Set([
  'super_admin',
  'chief_operations',
  'managing_editor',
  'social_media_manager',
  'admin',
  'writer',
]);

function decodeXml(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(xml = '', sourceName = 'Feed') {
  const items = [];
  const blocks = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0, 10);
  for (const m of blocks) {
    const block = m[1];
    const title = decodeXml((block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
    const link = decodeXml((block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '');
    const desc = decodeXml((block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '').slice(0, 320);
    const pubDate = decodeXml((block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
    if (!title || !link || !/^https?:\/\//i.test(link)) continue;
    items.push({ source_name: sourceName, title, source_url: link, summary: desc, pub_date: pubDate });
  }
  return items;
}

async function isAuthorized(req) {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (cronSecret && bearer && bearer === cronSecret) return true;

  if (!bearer) return false;
  try {
    const decoded = await getAdminAuth().verifyIdToken(bearer);
    const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) return false;
    const u = userSnap.data() || {};
    return u.role === 'admin' || EDITORIAL_ROLES.has(u.admin_role);
  } catch {
    return false;
  }
}

export async function POST(req) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const cleanupRes = await cleanupExpiredNewsIntake().catch(() => ({ deletedCount: 0 }));
  const expiresAtDate = new Date(Date.now() + NEWS_INTAKE_TTL_MS);

  let fetched = 0;
  let queued = 0;
  const errors = [];

  for (const feed of RSS_FEEDS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(feed.url, { signal: controller.signal, headers: { 'User-Agent': 'SofeNodeNewsBot/1.0' } });
      clearTimeout(timer);
      if (!res.ok) {
        errors.push(`${feed.name}: HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      const items = parseRssItems(xml, feed.name);
      fetched += items.length;

      for (const item of items) {
        const docId = crypto.createHash('sha1').update(item.source_url).digest('hex').slice(0, 20);
        const ref = adminDb.collection('news_intake').doc(docId);
        const existing = await ref.get();
        if (existing.exists) continue;
        await ref.set({
          ...item,
          queue_type: 'rss_daily',
          status: 'pending',
          fetched_at: FieldValue.serverTimestamp(),
          expires_at: expiresAtDate,
        });
        queued++;
      }
    } catch (err) {
      errors.push(`${feed.name}: ${err?.message || 'fetch failed'}`);
    }
  }

  return NextResponse.json({ ok: true, fetched, queued, expiredCleaned: cleanupRes?.deletedCount || 0, errors });
}
