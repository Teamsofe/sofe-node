import { NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import { verifyEditorialAdmin } from '@/lib/aiEditorialAdapter';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const actor = await verifyEditorialAdmin(req, false);
  if (!actor) {
    return NextResponse.json({ error: 'Editorial admin permissions required.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const targetId = String(body.docId || body.slug || '').trim();
  const force = Boolean(body.force);

  if (!targetId) {
    return NextResponse.json({ error: 'Blog post docId or slug is required.' }, { status: 400 });
  }

  try {
    const result = await adminDb.runTransaction(async (tx) => {
      let blogRef = adminDb.collection('blog').doc(targetId);
      let snap = await tx.get(blogRef);

      if (!snap.exists && body.slug) {
        const altRef = adminDb.collection('blog').doc(String(body.slug).trim());
        const altSnap = await tx.get(altRef);
        if (altSnap.exists) {
          blogRef = altRef;
          snap = altSnap;
        }
      }

      if (!snap.exists) {
        const err = new Error('Blog post not found.');
        err.status = 404;
        throw err;
      }

      const data = snap.data() || {};
      if (data.status !== 'published') {
        const err = new Error('Only published blog posts can send notifications.');
        err.status = 400;
        throw err;
      }

      const postSlug = data.slug || blogRef.id;
      if (data.notified_at && !force) {
        return { alreadyNotified: true, postSlug };
      }

      const isAnnouncement = data.category === 'announcements';
      const notifRef = adminDb.collection('notifications').doc();
      tx.set(notifRef, {
        title: isAnnouncement ? `📢 ${data.title}` : `📰 New on Sofe Node Blog: ${data.title}`,
        message: String(data.excerpt || data.snippet || 'Tap to read the full update on the Sofe Node Blog.').slice(0, 220),
        type: 'broadcast',
        category: isAnnouncement ? 'announcement' : 'blog_post',
        link: `/blog/${postSlug}`,
        blog_slug: postSlug,
        user_id: null,
        sent_by: actor.uid,
        created_at: FieldValue.serverTimestamp(),
      });

      tx.set(
        blogRef,
        {
          notified_at: FieldValue.serverTimestamp(),
          notified_by: actor.uid,
        },
        { merge: true }
      );

      return { alreadyNotified: false, postSlug, isAnnouncement };
    });

    return NextResponse.json({
      ok: true,
      notified: !result.alreadyNotified,
      alreadyNotified: Boolean(result.alreadyNotified),
      link: `/blog/${result.postSlug}`,
    });
  } catch (err) {
    const status = err?.status || 500;
    console.error('[api/admin/blog-notify] error:', err?.message || err);
    return NextResponse.json({ error: err?.message || 'Failed to send blog notification.' }, { status });
  }
}
