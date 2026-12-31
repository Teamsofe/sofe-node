import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyEditorialAdmin } from '@/lib/aiEditorialAdapter';
import { ARTICLE_FORMATS, evaluateSeoReadiness, getCategoryLabel, normalizePostDoc } from '@/lib/editorialData';
import { getTrafficSourceMeta, normalizeTrafficSourceKey } from '@/lib/trafficSource';

export const dynamic = 'force-dynamic';

function getWatDateKey(daysAgo = 0) {
  return new Date(Date.now() + 3600000 - daysAgo * 86400000).toISOString().slice(0, 10);
}

function toMs(val) {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') {
    try { return val.toMillis(); } catch { return 0; }
  }
  if (typeof val.toDate === 'function') {
    try { return val.toDate().getTime(); } catch { return 0; }
  }
  if (typeof val === 'object' && val.seconds) return Number(val.seconds) * 1000;
  const t = new Date(val).getTime();
  return Number.isFinite(t) ? t : 0;
}

function fmtShortDay(dateStr) {
  try {
    return new Date(`${dateStr}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

export async function GET(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) {
    return NextResponse.json({ error: 'Editorial admin permissions required.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const rawRange = String(searchParams.get('range') || '7d').toLowerCase();
  const range = ['1d', '7d', '28d', '3m', 'all'].includes(rawRange) ? rawRange : '7d';

  const days = range === '1d' ? 1 : range === '7d' ? 7 : range === '28d' ? 28 : range === '3m' ? 84 : 180;
  const watToday = getWatDateKey(0);
  const watYesterday = getWatDateKey(1);
  const winStartWat = getWatDateKey(days - 1);
  const prevStartWat = getWatDateKey(days * 2 - 1);
  const winStartMs = new Date(`${winStartWat}T00:00:00+01:00`).getTime();
  const winEndMs = new Date(`${watToday}T23:59:59.999+01:00`).getTime();

  try {
    const [blogSnap, analyticsSnap, quizSnap, nlSnap, xpSnap] = await Promise.all([
      adminDb.collection('blog').limit(500).get(),
      adminDb.collection('daily_analytics').limit(200).get(),
      adminDb.collection('blog_quiz_attempts').limit(1000).get().catch(() => null),
      adminDb.collection('newsletter_subscribers').limit(1000).get().catch(() => null),
      adminDb.collection('xp').where('source', '==', 'streak_auto').limit(1000).get().catch(() => null),
    ]);

    const rawBlogs = blogSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    const dailyDocs = analyticsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() || {}) }))
      .map((d) => ({ ...d, date: d.date || d.id }))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))
      .sort((a, b) => a.date.localeCompare(b.date));

    const periodViewsBySlug = {};
    const periodSourcesBySlug = {};
    const blogSourcesTotal = {};
    const dailyByDate = {};
    let blogViewsTotal = 0;
    let prevBlogViewsTotal = 0;
    let todayBlogViews = 0;
    let blogHubViews = 0;
    let glossaryViews = 0;
    let mobViews = 0;
    let deskViews = 0;

    for (const doc of dailyDocs) {
      const dt = doc.date;
      const pages = doc.pages || {};
      const pagePaths = doc.page_paths || {};
      const blogViewsMap = doc.blog_views && typeof doc.blog_views === 'object' ? { ...doc.blog_views } : {};

      // Backfill per-slug blog counts from pages map if blog_views wasn't recorded on older docs
      let docHubViews = 0;
      let docGlossaryViews = 0;
      let docFallbackBlogSum = 0;

      for (const [k, cntRaw] of Object.entries(pages)) {
        const cnt = Number(cntRaw || 0);
        const p = String(pagePaths[k] || (k === 'home' ? '/' : '/' + k.replace(/__/g, '/')));
        if (p === '/blog') {
          docHubViews += cnt;
        } else if (p === '/glossary' || p.startsWith('/glossary/')) {
          docGlossaryViews += cnt;
        } else if (p.startsWith('/blog/') && p.length > 6) {
          const slug = p.slice(6).split('/')[0];
          if (slug && !(slug in blogViewsMap)) {
            blogViewsMap[slug] = cnt;
          }
          docFallbackBlogSum += cnt;
        }
      }

      const docBlogSum = Object.values(blogViewsMap).reduce((s, v) => s + Number(v || 0), 0) || docFallbackBlogSum;
      dailyByDate[dt] = { blogViews: docBlogSum, glossaryViews: docGlossaryViews, hubViews: docHubViews };

      if (dt === watToday) todayBlogViews += docBlogSum;

      if (dt >= prevStartWat && dt < winStartWat) {
        prevBlogViewsTotal += docBlogSum;
      }

      if (dt >= winStartWat && dt <= watToday) {
        blogViewsTotal += docBlogSum;
        blogHubViews += docHubViews;
        glossaryViews += docGlossaryViews;
        mobViews += Number(doc.devices?.mobile || 0);
        deskViews += Number(doc.devices?.desktop || 0);
        for (const [slug, v] of Object.entries(blogViewsMap)) {
          periodViewsBySlug[slug] = (periodViewsBySlug[slug] || 0) + Number(v || 0);
        }
        if (doc.blog_sources && typeof doc.blog_sources === 'object') {
          for (const [src, v] of Object.entries(doc.blog_sources)) {
            const key = normalizeTrafficSourceKey(src);
            blogSourcesTotal[key] = (blogSourcesTotal[key] || 0) + Number(v || 0);
          }
        }
        if (doc.blog_post_sources && typeof doc.blog_post_sources === 'object') {
          for (const [slug, srcObj] of Object.entries(doc.blog_post_sources)) {
            if (!srcObj || typeof srcObj !== 'object') continue;
            if (!periodSourcesBySlug[slug]) periodSourcesBySlug[slug] = {};
            for (const [src, v] of Object.entries(srcObj)) {
              const key = normalizeTrafficSourceKey(src);
              periodSourcesBySlug[slug][key] = (periodSourcesBySlug[slug][key] || 0) + Number(v || 0);
            }
          }
        }
      }
    }

    // Build dailySeries aligned with Overview charts
    let dailySeries = [];
    if (range === '1d') {
      const y = dailyByDate[watYesterday] || { blogViews: 0, glossaryViews: 0 };
      const t = dailyByDate[watToday] || { blogViews: 0, glossaryViews: 0 };
      dailySeries = [
        { date: watYesterday, label: 'Yesterday', blogViews: y.blogViews, glossaryViews: y.glossaryViews },
        { date: watToday, label: 'Today', blogViews: t.blogViews, glossaryViews: t.glossaryViews },
      ];
    } else if (range === '7d') {
      for (let i = 6; i >= 0; i--) {
        const dt = getWatDateKey(i);
        const rec = dailyByDate[dt] || { blogViews: 0, glossaryViews: 0 };
        dailySeries.push({
          date: dt,
          label: i === 0 ? 'Today' : fmtShortDay(dt),
          blogViews: rec.blogViews,
          glossaryViews: rec.glossaryViews,
        });
      }
    } else {
      const bucketCount = range === '28d' ? 7 : range === '3m' ? 12 : 6;
      const daysPerBucket = Math.ceil(days / bucketCount);
      for (let b = 0; b < bucketCount; b++) {
        const startOffset = days - 1 - b * daysPerBucket;
        if (startOffset < 0) break;
        const endOffset = Math.max(0, startOffset - daysPerBucket + 1);
        let bViews = 0;
        let gViews = 0;
        for (let off = startOffset; off >= endOffset; off--) {
          const dt = getWatDateKey(off);
          const rec = dailyByDate[dt];
          if (rec) {
            bViews += rec.blogViews;
            gViews += rec.glossaryViews;
          }
        }
        const labelDate = getWatDateKey(endOffset);
        dailySeries.push({
          date: labelDate,
          label: endOffset === 0 ? 'Today' : fmtShortDay(labelDate),
          blogViews: bViews,
          glossaryViews: gViews,
        });
      }
    }

    // Aggregate quiz attempts & pass rate per post
    const quizBySlug = {};
    let quizAttemptsTotal = 0;
    let quizPassedTotal = 0;
    if (quizSnap) {
      quizSnap.docs.forEach((d) => {
        const q = d.data() || {};
        const slug = String(q.postId || q.slug || '').trim().toLowerCase();
        if (!slug) return;
        const ts = toMs(q.lastAttemptAt || q.updatedAt);
        if (range !== 'all' && ts && (ts < winStartMs || ts > winEndMs)) return;
        const attempts = Math.max(1, Number(q.attemptCount || 1));
        const passed = q.passed === true ? 1 : 0;
        if (!quizBySlug[slug]) quizBySlug[slug] = { attempts: 0, passed: 0 };
        quizBySlug[slug].attempts += attempts;
        quizBySlug[slug].passed += passed;
        quizAttemptsTotal += attempts;
        quizPassedTotal += passed;
      });
    }

    // Aggregate Daily +2 XP claims per article
    const xpBySlug = {};
    let dailyXpClaimsTotal = 0;
    if (xpSnap) {
      xpSnap.docs.forEach((d) => {
        const x = d.data() || {};
        const slug = String(x.article_slug || '').trim().toLowerCase();
        if (!slug) return;
        const ts = toMs(x.claimed_at);
        if (range !== 'all' && ts && (ts < winStartMs || ts > winEndMs)) return;
        xpBySlug[slug] = (xpBySlug[slug] || 0) + 1;
        dailyXpClaimsTotal += 1;
      });
    }

    // Newsletter growth
    let newsletterTotal = 0;
    let newsletterNew = 0;
    if (nlSnap) {
      newsletterTotal = nlSnap.size;
      nlSnap.docs.forEach((d) => {
        const n = d.data() || {};
        const ts = toMs(n.created_at || n.subscribed_at || n.updated_at);
        if (ts >= winStartMs && ts <= winEndMs) newsletterNew += 1;
      });
    }

    // Merge post stats
    let publishedCount = 0;
    let draftCount = 0;
    let scheduledCount = 0;
    let seoReadyCount = 0;
    let allTimeBlogViews = 0;

    const posts = rawBlogs.map((raw) => {
      const norm = normalizePostDoc(raw.id, raw);
      const seo = evaluateSeoReadiness(norm);
      const status = String(norm.status || 'draft').toLowerCase();
      if (status === 'published') publishedCount += 1;
      else if (status === 'scheduled') scheduledCount += 1;
      else if (status === 'draft' || status === 'internal_review') draftCount += 1;
      if (status === 'published' && norm.word_count >= 600) seoReadyCount += 1;

      const allViews = Number(norm.views || 0);
      allTimeBlogViews += allViews;
      const periodViews = Number(periodViewsBySlug[norm.slug] || 0);
      const qStats = quizBySlug[norm.slug] || { attempts: 0, passed: 0 };
      const xpClaims = Number(xpBySlug[norm.slug] || 0);

      // Merge per-source breakdown for this article (period first, fallback to all-time raw.sources)
      const periodSrcMap = periodSourcesBySlug[norm.slug] || {};
      const hasPeriodSrc = Object.values(periodSrcMap).some((v) => Number(v || 0) > 0);
      const srcMap = {};
      const srcInput = hasPeriodSrc ? periodSrcMap : (raw.sources && typeof raw.sources === 'object' ? raw.sources : {});
      for (const [sKey, sVal] of Object.entries(srcInput)) {
        const cleanKey = normalizeTrafficSourceKey(sKey);
        const cnt = Number(sVal || 0);
        if (cnt > 0) srcMap[cleanKey] = (srcMap[cleanKey] || 0) + cnt;
      }
      const sortedPostSrc = Object.entries(srcMap)
        .sort((a, b) => b[1] - a[1])
        .map(([source, views]) => ({ ...getTrafficSourceMeta(source), source, views }));
      const topSource = sortedPostSrc[0] || null;

      return {
        slug: norm.slug,
        title: norm.title,
        category: norm.category || 'web3',
        format: norm.format || 'deep_dive',
        author: norm.author || 'Sofe Research',
        status,
        wordCount: Number(norm.word_count || 0),
        seoPassed: Boolean(seo.passed),
        isFeatured: Boolean(norm.is_featured),
        publishedAt: norm.published_at || '',
        periodViews,
        allTimeViews: allViews,
        quizAttempts: qStats.attempts,
        quizPassed: qStats.passed,
        quizPassRate: qStats.attempts > 0 ? Math.round((qStats.passed / qStats.attempts) * 100) : null,
        xpClaims,
        sources: srcMap,
        topSource,
        topSourcesList: sortedPostSrc.slice(0, 3),
      };
    }).sort((a, b) => (b.periodViews - a.periodViews) || (b.allTimeViews - a.allTimeViews));

    // Group by Category & Format
    const catMap = {};
    const fmtMap = {};

    for (const p of posts) {
      if (p.status !== 'published') continue;
      if (!catMap[p.category]) {
        catMap[p.category] = { category: p.category, label: getCategoryLabel(p.category), posts: 0, periodViews: 0, allTimeViews: 0 };
      }
      catMap[p.category].posts += 1;
      catMap[p.category].periodViews += p.periodViews;
      catMap[p.category].allTimeViews += p.allTimeViews;

      if (!fmtMap[p.format]) {
        fmtMap[p.format] = { format: p.format, label: ARTICLE_FORMATS[p.format]?.label || p.format, posts: 0, periodViews: 0, allTimeViews: 0 };
      }
      fmtMap[p.format].posts += 1;
      fmtMap[p.format].periodViews += p.periodViews;
      fmtMap[p.format].allTimeViews += p.allTimeViews;
    }

    const byCategory = Object.values(catMap)
      .map((c) => ({ ...c, avgViewsPerPost: c.posts > 0 ? Math.round(c.periodViews / c.posts) : 0 }))
      .sort((a, b) => (b.periodViews - a.periodViews) || (b.allTimeViews - a.allTimeViews));

    const byFormat = Object.values(fmtMap)
      .sort((a, b) => (b.periodViews - a.periodViews) || (b.allTimeViews - a.allTimeViews));

    const devTotal = mobViews + deskViews;
    const totalBlogSrcHits = Object.values(blogSourcesTotal).reduce((s, v) => s + Number(v || 0), 0);
    const bySource = Object.entries(blogSourcesTotal)
      .filter(([, v]) => Number(v || 0) > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([source, views]) => {
        const meta = getTrafficSourceMeta(source);
        return {
          ...meta,
          source,
          views: Number(views || 0),
          pct: totalBlogSrcHits > 0 ? Math.round((Number(views || 0) / totalBlogSrcHits) * 100) : 0,
        };
      });

    return NextResponse.json({
      ok: true,
      range,
      watToday,
      kpis: {
        blogViews: blogViewsTotal,
        prevBlogViews: prevBlogViewsTotal,
        todayBlogViews,
        allTimeBlogViews,
        blogHubViews,
        glossaryViews,
        publishedCount,
        draftCount,
        scheduledCount,
        seoReadyCount,
        adsenseTarget: 25,
        quizAttempts: quizAttemptsTotal,
        quizPassed: quizPassedTotal,
        quizPassRate: quizAttemptsTotal > 0 ? Math.round((quizPassedTotal / quizAttemptsTotal) * 100) : null,
        dailyXpClaims: dailyXpClaimsTotal,
        newsletterTotal,
        newsletterNew,
        mobilePct: devTotal > 0 ? Math.round((mobViews / devTotal) * 100) : 0,
        desktopPct: devTotal > 0 ? Math.round((deskViews / devTotal) * 100) : 0,
      },
      dailySeries,
      byCategory,
      byFormat,
      bySource,
      posts,
    });
  } catch (err) {
    console.error('[api/admin/blog-analytics] error:', err?.message || err);
    return NextResponse.json({ error: err?.message || 'Failed to compute blog analytics.' }, { status: 500 });
  }
}
