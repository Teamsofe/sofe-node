'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

let lastTrackedPath = '';
let lastTrackedAt = 0;

function getWatDateStr() {
  return new Date(Date.now() + 3600000).toISOString().slice(0, 10);
}

export default function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    if (pathname.startsWith('/admin') || pathname.startsWith('/api')) return;

    const now = Date.now();
    if (pathname === lastTrackedPath && now - lastTrackedAt < 2500) return;
    lastTrackedPath = pathname;
    lastTrackedAt = now;

    const watDay = getWatDateStr();
    let isUniqueDaily = false;
    try {
      const prevDay = window.localStorage.getItem('sofe_pv_wat_day');
      if (prevDay !== watDay) {
        isUniqueDaily = true;
        window.localStorage.setItem('sofe_pv_wat_day', watDay);
      }
    } catch {}

    const device = typeof window !== 'undefined' && window.innerWidth <= 768 ? 'mobile' : 'desktop';
    const payload = JSON.stringify({
      path: pathname,
      device,
      is_unique_daily: isUniqueDaily,
    });

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        if (navigator.sendBeacon('/api/analytics/track', blob)) return;
      }
      fetch('/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }, [pathname]);

  return null;
}
