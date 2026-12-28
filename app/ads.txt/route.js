import { NextResponse } from 'next/server';
import { getMonetizationConfig } from '@/lib/blogServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cfg = await getMonetizationConfig();
  const body = (cfg.ads_txt || '# No authorized digital sellers configured yet.\n').trim() + '\n';
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    },
  });
}
