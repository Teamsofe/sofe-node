import { NextResponse } from 'next/server';
import {
  getProviderKeyStatus,
  runGoogleSearchDiscovery,
  sanitizeUntrustedText,
  verifyEditorialAdmin,
} from '@/lib/aiEditorialAdapter';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) {
    return NextResponse.json({ error: 'Editorial admin permissions required.' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const topic = sanitizeUntrustedText(body.topic || body.selectedHeadline || '', 260);
  if (!topic) {
    return NextResponse.json({ error: 'Topic or headline is required.' }, { status: 400 });
  }
  const existingSummary = sanitizeUntrustedText(body.existingSummary || '', 320);
  const category = String(body.category || '').trim().toLowerCase();

  if (!getProviderKeyStatus().hasGoogleKey) {
    return NextResponse.json({
      ok: true,
      researchNotes: '',
      researchUrls: [],
      skipped: true,
      reason: 'Google Search key not configured.',
    });
  }

  const africaDirective =
    category === 'africa'
      ? ' Prioritize African primary sources, regulators (CBN, SEC Nigeria, CMA Kenya, FSCA South Africa), African Web3/fintech startups, stablecoin corridors, and pan-African reports.'
      : '';

  try {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Multi-source research timed out after 18s')), 18000)
    );
    const researchPromise = runGoogleSearchDiscovery({
      system:
        'You are a senior research analyst gathering verified multi-source facts for an original African Web3 publication. Cite concrete facts, numbers, dates, technical mechanics, regulatory milestones, and multiple viewpoints — do not write narrative prose.',
      prompt: `Research this topic across 3 to 5 independent credible sources (official announcements, regulatory filings, on-chain analytics, primary data reports, and multiple independent industry sources): "${topic}".${existingSummary ? ` Context: ${existingSummary}.` : ''}${africaDirective}\nProvide dense factual bullet points covering: (1) verified core facts, numbers, dates, and release details; (2) technical or market mechanics; (3) differing perspectives or trade-offs; (4) implications for emerging markets and Africa.`,
    });
    const res = await Promise.race([researchPromise, timeoutPromise]);
    return NextResponse.json({
      ok: true,
      researchNotes: String(res?.rawText || '').trim().slice(0, 5000),
      researchUrls: Array.isArray(res?.groundingUrls) ? res.groundingUrls.slice(0, 8) : [],
      skipped: false,
    });
  } catch (err) {
    console.warn('[api/admin/research-topic] fallback:', err?.message || err);
    return NextResponse.json({
      ok: true,
      researchNotes: '',
      researchUrls: [],
      skipped: true,
      reason: err?.message || 'Multi-source research skipped.',
    });
  }
}
