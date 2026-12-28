import { NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/lib/firebaseAdmin';
import {
  getAiConfig,
  getProviderKeyStatus,
  verifyEditorialAdmin,
} from '@/lib/aiEditorialAdapter';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const [config, keys] = await Promise.all([getAiConfig(), Promise.resolve(getProviderKeyStatus())]);
  return NextResponse.json({ ok: true, config, keys });
}

export async function POST(req) {
  const actor = await verifyEditorialAdmin(req, false);
  if (!actor || !['super_admin', 'chief_operations', 'managing_editor', 'admin'].includes(actor.role)) {
    return NextResponse.json({ error: 'Super Admin, Chief Operations, or Managing Editor access required.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const active_provider = body.active_provider === 'google' ? 'google' : 'meta';
  const enable_429_fallback = body.enable_429_fallback !== false;
  const gemini_model = String(body.gemini_model || process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim().slice(0, 80);
  const meta_model = String(body.meta_model || process.env.MODEL_NAME || 'muse-spark-1.3').trim().slice(0, 80);
  const daily_headline_cap = Math.min(100, Math.max(5, parseInt(body.daily_headline_cap || '25', 10) || 25));

  await adminDb.collection('settings').doc('ai_config').set(
    {
      active_provider,
      enable_429_fallback,
      gemini_model,
      meta_model,
      daily_headline_cap,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: actor.uid,
    },
    { merge: true }
  );

  return NextResponse.json({
    ok: true,
    config: { active_provider, enable_429_fallback, gemini_model, meta_model, daily_headline_cap },
    keys: getProviderKeyStatus(),
  });
}
