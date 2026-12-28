import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const CACHE_TTL_MS = 5 * 60 * 1000;
let _cache = null;
let _cacheTs = 0;

const FALLBACK_ASSETS = [
  { symbol: 'BTC', name: 'Bitcoin', usd: 94250, change24h: 1.4, ngn: null },
  { symbol: 'ETH', name: 'Ethereum', usd: 3380, change24h: 0.9, ngn: null },
  { symbol: 'SOL', name: 'Solana', usd: 192.4, change24h: 2.1, ngn: null },
  { symbol: 'USDT', name: 'Tether USD', usd: 1.0, change24h: 0.0, ngn: 1580 },
  { symbol: 'USDC', name: 'USD Coin', usd: 1.0, change24h: 0.0, ngn: 1580 },
];

export async function GET() {
  const now = Date.now();
  if (_cache && now - _cacheTs < CACHE_TTL_MS) {
    return NextResponse.json(_cache);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const url =
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,tether,usd-coin&vs_currencies=usd,ngn&include_24hr_change=true';
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'SofeNodeMarketTicker/1.0' },
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
    const data = await res.json();

    const assets = [
      {
        symbol: 'BTC',
        name: 'Bitcoin',
        usd: Number(data?.bitcoin?.usd || 0),
        change24h: Number(data?.bitcoin?.usd_24h_change || 0),
        ngn: Number(data?.bitcoin?.ngn || 0),
      },
      {
        symbol: 'ETH',
        name: 'Ethereum',
        usd: Number(data?.ethereum?.usd || 0),
        change24h: Number(data?.ethereum?.usd_24h_change || 0),
        ngn: Number(data?.ethereum?.ngn || 0),
      },
      {
        symbol: 'SOL',
        name: 'Solana',
        usd: Number(data?.solana?.usd || 0),
        change24h: Number(data?.solana?.usd_24h_change || 0),
        ngn: Number(data?.solana?.ngn || 0),
      },
      {
        symbol: 'USDT',
        name: 'Tether USD',
        usd: Number(data?.tether?.usd || 1),
        change24h: Number(data?.tether?.usd_24h_change || 0),
        ngn: Number(data?.tether?.ngn || 0),
      },
      {
        symbol: 'USDC',
        name: 'USD Coin',
        usd: Number(data?.['usd-coin']?.usd || 1),
        change24h: Number(data?.['usd-coin']?.usd_24h_change || 0),
        ngn: Number(data?.['usd-coin']?.ngn || 0),
      },
    ].filter((a) => a.usd > 0);

    if (!assets.length) throw new Error('Empty price payload');

    _cache = {
      ok: true,
      live: true,
      updatedAt: new Date(now).toISOString(),
      assets,
    };
    _cacheTs = now;
    return NextResponse.json(_cache);
  } catch {
    return NextResponse.json({
      ok: true,
      live: false,
      updatedAt: _cache?.updatedAt || new Date(now).toISOString(),
      assets: _cache?.assets || FALLBACK_ASSETS,
    });
  }
}
