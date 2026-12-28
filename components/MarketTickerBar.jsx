'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

const INITIAL_ASSETS = [
  { symbol: 'BTC', usd: 94250, change24h: 1.4, ngn: null },
  { symbol: 'ETH', usd: 3380, change24h: 0.9, ngn: null },
  { symbol: 'SOL', usd: 192.4, change24h: 2.1, ngn: null },
  { symbol: 'USDT', usd: 1.0, change24h: 0.0, ngn: 1580 },
  { symbol: 'USDC', usd: 1.0, change24h: 0.0, ngn: 1580 },
];

function formatUsd(val) {
  if (!val) return '$0.00';
  if (val >= 1000) return `$${Math.round(val).toLocaleString('en-US')}`;
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function MarketTickerBar({ showDirectoryLink = true }) {
  const [assets, setAssets] = useState(INITIAL_ASSETS);
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/market-ticker');
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && Array.isArray(json?.assets) && json.assets.length) {
          setAssets(json.assets);
          setIsLive(Boolean(json.live));
        }
      } catch (_) {}
    }
    load();
    const iv = setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, []);

  return (
    <div
      role="region"
      aria-label="Live crypto and NGN stablecoin reference ticker"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '1rem',
        padding: '0.55rem 1rem',
        minBlockSize: '42px',
        background: 'var(--deep)',
        border: '1px solid var(--border)',
        borderRadius: 10,
        marginBottom: '1rem',
        overflowX: 'auto',
        contain: 'layout style',
      }}
    >
      <span
        style={{
          flexShrink: 0,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          fontSize: '0.68rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
          color: isLive ? '#10b981' : 'var(--orange)',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: isLive ? '#10b981' : 'var(--orange)',
            display: 'inline-block',
          }}
        />
        {isLive ? 'Market Pulse' : 'Market Ref'}
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', flexWrap: 'nowrap', flex: 1 }}>
        {assets.map((asset) => {
          const isStable = asset.symbol === 'USDT' || asset.symbol === 'USDC';
          const up = Number(asset.change24h || 0) >= 0;
          return (
            <div
              key={asset.symbol}
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.78rem',
                whiteSpace: 'nowrap',
              }}
            >
              <strong style={{ color: 'var(--white)', fontWeight: 700 }}>{asset.symbol}</strong>
              <span style={{ color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
                {isStable && asset.ngn
                  ? `₦${Math.round(asset.ngn).toLocaleString('en-NG')}`
                  : formatUsd(asset.usd)}
              </span>
              {!isStable && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: up ? '#10b981' : '#f87171',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {up ? '+' : ''}
                  {Number(asset.change24h || 0).toFixed(1)}%
                </span>
              )}
            </div>
          );
        })}
      </div>

      {showDirectoryLink && (
        <Link
          href="/directory"
          style={{
            flexShrink: 0,
            fontSize: '0.72rem',
            fontWeight: 700,
            color: 'var(--orange)',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          African Web3 Directory &rarr;
        </Link>
      )}
    </div>
  );
}
