import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  generateWithActiveProvider,
  parseJsonFromLlm,
  sanitizeUntrustedText,
  verifyEditorialAdmin,
} from '@/lib/aiEditorialAdapter';

export const dynamic = 'force-dynamic';

const WordSchema = z.object({
  word: z.string().min(2).max(80),
  category: z.string().min(2).max(50),
  short_definition: z.string().min(20).max(260),
  deep_explanation: z.string().min(40).max(600),
  african_example: z.string().min(20).max(380),
  related_url: z.string().optional().default('/academy'),
});

export async function POST(req) {
  const actor = await verifyEditorialAdmin(req, true);
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const hint = sanitizeUntrustedText(body.topicHint || '', 120);
  const tone = sanitizeUntrustedText(body.tone || 'plain-English, practical, beginner-friendly', 100);

  const prompt = `Generate one high-value Web3 / Blockchain "Word of the Day" glossary entry for Sofe Node (African Web3 learners & builders) as STRICT JSON.
${hint ? `Target Jargon / Concept: "${hint}"` : 'Pick an essential real-world blockchain, stablecoin, wallet security, or smart contract concept beginners encounter.'}
Tone: ${tone}.

Return EXACT JSON keys:
{
  "word": string (term name, e.g. "Liquidity Pool" or "Hardware Wallet"),
  "category": string (e.g. "Wallet Security", "Payments & FX", "DeFi", "Infrastructure", "Web3 Careers"),
  "short_definition": string (clear 1-2 sentence beginner definition, max 240 chars),
  "deep_explanation": string (2-3 sentences explaining mechanics accurately without hype),
  "african_example": string (concrete realistic scenario involving a student, freelancer, or founder in Nigeria, Kenya, or Ghana),
  "related_url": one of ["/academy", "/courses/foundation", "/bounties", "/blog", "/directory"]
}`;

  try {
    const res = await generateWithActiveProvider({
      system: 'You are Curriculum Director at Sofe Node Academy. Explain Web3 jargon accurately in plain English with African builder examples.',
      prompt,
      expectJson: true,
    });
    const parsed = WordSchema.parse(parseJsonFromLlm(res.text));
    return NextResponse.json({
      ok: true,
      term: parsed,
      providerUsed: res.providerUsed,
      modelUsed: res.modelUsed,
      fallbackReason: res.fallbackReason || null,
    });
  } catch (err) {
    console.error('[generate-word] error:', err?.message || err);
    return NextResponse.json({ error: err?.message || 'Could not generate glossary term.' }, { status: 500 });
  }
}
