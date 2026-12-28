'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { db, doc, getDoc } from '@/lib/firebase';

const BLOCKED_PREFIXES = [
  '/admin',
  '/dashboard',
  '/login',
  '/signup',
  '/payment',
  '/apply',
  '/cbie-application',
  '/course-view',
  '/verify',
  '/wrapped',
];

function resolveTemplateKey(pathname = '/') {
  if (pathname === '/') return 'homepage';
  if (pathname === '/blog') return 'blog_hub';
  if (pathname.startsWith('/blog/')) return 'blog_article';
  if (pathname.startsWith('/glossary')) return 'glossary';
  return null;
}

export default function AdSenseLoader() {
  const pathname = usePathname() || '/';
  const [config, setConfig] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function fetchConfig() {
      try {
        const snap = await getDoc(doc(db, 'settings', 'monetization'));
        if (!cancelled && snap.exists()) {
          setConfig(snap.data());
        }
      } catch (_) {}
    }
    fetchConfig();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!config?.global_enabled) return;
    const clientId = String(config.adsense_client_id || '').trim();
    if (!/^ca-pub-\d{10,}$/.test(clientId)) return;
    if (BLOCKED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return;

    const templateKey = resolveTemplateKey(pathname);
    if (!templateKey || !config.templates?.[templateKey]) return;

    if (document.getElementById('sofe-adsense-script')) return;
    const script = document.createElement('script');
    script.id = 'sofe-adsense-script';
    script.async = true;
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    script.crossOrigin = 'anonymous';
    document.head.appendChild(script);
  }, [config, pathname]);

  return null;
}
