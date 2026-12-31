import { adminDb } from './firebaseAdmin.js';

export const NEWS_INTAKE_TTL_MS = 72 * 60 * 60 * 1000;

function toMillis(val) {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') {
    try { return val.toMillis(); } catch { return 0; }
  }
  if (typeof val.toDate === 'function') {
    try { return val.toDate().getTime(); } catch { return 0; }
  }
  if (typeof val === 'object' && val.seconds) return Number(val.seconds) * 1000;
  const parsed = new Date(val).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Deletes any uncurated (`status !== 'promoted'`) news_intake document
 * older than 72 hours (or past its `expires_at` timestamp).
 */
export async function cleanupExpiredNewsIntake(maxScan = 250) {
  const now = Date.now();
  const cutoff = now - NEWS_INTAKE_TTL_MS;
  const snap = await adminDb.collection('news_intake').limit(maxScan).get();
  if (snap.empty) return { deletedCount: 0 };

  const expiredRefs = [];
  for (const docSnap of snap.docs) {
    const d = docSnap.data() || {};
    if (d.status === 'promoted') continue;
    const expiresMs = toMillis(d.expires_at);
    const createdMs = toMillis(d.fetched_at) || toMillis(d.created_at);
    const isExpired =
      d.status === 'discarded' ||
      (expiresMs > 0 && expiresMs <= now) ||
      (createdMs > 0 && createdMs < cutoff);
    if (isExpired) {
      expiredRefs.push(docSnap.ref);
    }
  }

  let deletedCount = 0;
  for (let i = 0; i < expiredRefs.length; i += 400) {
    const chunk = expiredRefs.slice(i, i + 400);
    const batch = adminDb.batch();
    chunk.forEach((ref) => batch.delete(ref));
    await batch.commit();
    deletedCount += chunk.length;
  }

  return { deletedCount };
}
