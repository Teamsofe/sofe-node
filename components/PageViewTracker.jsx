'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import {
  classifyTrafficSource,
  extractReferrerHost,
  isSelfHost,
} from '@/lib/trafficSource';

let lastTrackedPath = '';
let lastTrackedAt = 0;

function getWatDateStr() {
  return new Date(Date.now() + 3600000).toISOString().slice(0, 10);
}

function resolveSessionAttribution() {
  if (typeof window === 'undefined') {
    return { source: 'direct', referrer_host: '', utm_campaign: '' };
  }

  let utmSource = '';
  let utmMedium = '';
  let utmCampaign = '';
  try {
    const sp = new URLSearchParams(window.location.search || '');
    utmSource = (sp.get('utm_source') || '').trim();
    utmMedium = (sp.get('utm_medium') || '').trim();
    utmCampaign = (sp.get('utm_campaign') || '').trim().slice(0, 80);
  } catch {}

  const rawReferrer = typeof document !== 'undefined' ? (document.referrer || '') : '';
  const refHost = extractReferrerHost(rawReferrer);
  const hasExternalReferrer = Boolean(refHost && !isSelfHost(refHost));
  const hasExplicitUtm = Boolean(utmSource || utmMedium === 'email' || utmMedium === 'newsletter');

  if (hasExplicitUtm || hasExternalReferrer) {
    const source = classifyTrafficSource({
      utmSource,
      utmMedium,
      referrer: hasExternalReferrer ? rawReferrer : '',
    });
    const attr = {
      source,
      referrer_host: hasExternalReferrer ? refHost : '',
      utm_campaign: utmCampaign,
    };
    try {
      window.sessionStorage.setItem('sofe_acq_source', JSON.stringify(attr));
    } catch {}
    return attr;
  }

  // Internal navigation within same session: reuse landing attribution
  try {
    const saved = window.sessionStorage.getItem('sofe_acq_source');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.source === 'string') {
        return {
          source: parsed.source,
          referrer_host: parsed.referrer_host || '',
          utm_campaign: parsed.utm_campaign || '',
        };
      }
    }
  } catch {}

  return { source: 'direct', referrer_host: '', utm_campaign: '' };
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
    const attribution = resolveSessionAttribution();

    const payload = JSON.stringify({
      path: pathname,
      device,
      is_unique_daily: isUniqueDaily,
      source: attribution.source,
      referrer_host: attribution.referrer_host,
      utm_campaign: attribution.utm_campaign,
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
