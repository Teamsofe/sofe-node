/**
 * Shared client + server traffic source & distribution channel classifier.
 * Pure JS — safe to import in both browser components and Next.js API routes.
 */

export const TRAFFIC_SOURCES = {
  google: { key: 'google', label: 'Google', color: '#4285F4', icon: 'fa-brands fa-google' },
  x: { key: 'x', label: 'X / Twitter', color: '#94a3b8', icon: 'fa-brands fa-x-twitter' },
  linkedin: { key: 'linkedin', label: 'LinkedIn', color: '#0A66C2', icon: 'fa-brands fa-linkedin' },
  facebook: { key: 'facebook', label: 'Facebook', color: '#1877F2', icon: 'fa-brands fa-facebook' },
  whatsapp: { key: 'whatsapp', label: 'WhatsApp', color: '#25D366', icon: 'fa-brands fa-whatsapp' },
  instagram: { key: 'instagram', label: 'Instagram', color: '#E4405F', icon: 'fa-brands fa-instagram' },
  youtube: { key: 'youtube', label: 'YouTube', color: '#FF0000', icon: 'fa-brands fa-youtube' },
  telegram: { key: 'telegram', label: 'Telegram', color: '#26A5E4', icon: 'fa-brands fa-telegram' },
  tiktok: { key: 'tiktok', label: 'TikTok', color: '#EE1D52', icon: 'fa-brands fa-tiktok' },
  bing: { key: 'bing', label: 'Bing', color: '#008373', icon: 'fa-solid fa-magnifying-glass' },
  reddit: { key: 'reddit', label: 'Reddit', color: '#FF4500', icon: 'fa-brands fa-reddit' },
  email: { key: 'email', label: 'Email / Newsletter', color: '#F59E0B', icon: 'fa-solid fa-envelope' },
  referral: { key: 'referral', label: 'Other Referral', color: '#a78bfa', icon: 'fa-solid fa-globe' },
  direct: { key: 'direct', label: 'Direct', color: '#64748b', icon: 'fa-solid fa-arrow-up-right-from-square' },
};

const VALID_SOURCE_KEYS = new Set(Object.keys(TRAFFIC_SOURCES));

const SELF_HOSTS = [
  'node.sofegroup.com',
  'sofegroup.com',
  'www.sofegroup.com',
  'sofe-node.web.app',
  'sofe-node.firebaseapp.com',
  'localhost',
  '127.0.0.1',
];

export function extractReferrerHost(rawReferrer = '') {
  const s = String(rawReferrer || '').trim();
  if (!s) return '';
  if (s.startsWith('android-app://')) {
    return s.slice('android-app://'.length).split('/')[0].toLowerCase();
  }
  try {
    const parsed = new URL(s.includes('://') ? s : `https://${s}`);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function isSelfHost(host = '') {
  const h = String(host || '').toLowerCase().replace(/^www\./, '');
  if (!h) return true;
  return SELF_HOSTS.some((self) => h === self || h.endsWith(`.${self}`));
}

export function normalizeTrafficSourceKey(raw = '') {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return 'direct';
  if (VALID_SOURCE_KEYS.has(v)) return v;

  if (v === 'g' || v.startsWith('google')) return 'google';
  if (v === 'tw' || v === 'twitter' || v === 'x.com' || v === 't.co' || v === 'x-twitter') return 'x';
  if (v === 'li' || v.startsWith('linkedin') || v === 'lnkd') return 'linkedin';
  if (v === 'fb' || v.startsWith('facebook') || v === 'meta') return 'facebook';
  if (v === 'wa' || v.startsWith('whatsapp')) return 'whatsapp';
  if (v === 'ig' || v.startsWith('instagram')) return 'instagram';
  if (v === 'yt' || v.startsWith('youtube')) return 'youtube';
  if (v === 'tg' || v.startsWith('telegram')) return 'telegram';
  if (v === 'tt' || v.startsWith('tiktok')) return 'tiktok';
  if (v.startsWith('bing') || v === 'msn') return 'bing';
  if (v.startsWith('reddit')) return 'reddit';
  if (v === 'newsletter' || v === 'mail' || v === 'email' || v === 'blast' || v === 'digest') return 'email';
  if (v === 'copy' || v === 'share' || v === 'ref' || v === 'other') return 'referral';
  return 'direct';
}

export function classifyTrafficSource({ utmSource = '', utmMedium = '', referrer = '' } = {}) {
  const utm = String(utmSource || '').trim().toLowerCase();
  const med = String(utmMedium || '').trim().toLowerCase();

  if (utm) {
    const mapped = normalizeTrafficSourceKey(utm);
    if (mapped !== 'direct') return mapped;
  }

  if (med === 'email' || med === 'newsletter') return 'email';

  const host = extractReferrerHost(referrer);
  if (!host || isSelfHost(host)) return 'direct';

  if (/(^|\.)google\./i.test(host) || host.includes('googlequicksearchbox')) return 'google';
  if (host === 't.co' || /(^|\.)(twitter|x)\.com$/i.test(host) || host.includes('com.twitter.android')) return 'x';
  if (/(^|\.)linkedin\.com$/i.test(host) || host === 'lnkd.in' || host.includes('com.linkedin.android')) return 'linkedin';
  if (/(^|\.)(facebook|fb)\.com$/i.test(host) || host === 'fb.me' || host.includes('com.facebook.katana')) return 'facebook';
  if (host === 'wa.me' || /(^|\.)whatsapp\.com$/i.test(host) || host.includes('com.whatsapp')) return 'whatsapp';
  if (/(^|\.)instagram\.com$/i.test(host) || host.includes('com.instagram.android')) return 'instagram';
  if (/(^|\.)youtube\.com$/i.test(host) || host === 'youtu.be' || host.includes('com.google.android.youtube')) return 'youtube';
  if (host === 't.me' || /(^|\.)telegram\.org$/i.test(host) || host.includes('org.telegram.messenger')) return 'telegram';
  if (/(^|\.)tiktok\.com$/i.test(host) || host.includes('musically')) return 'tiktok';
  if (/(^|\.)bing\.com$/i.test(host)) return 'bing';
  if (/(^|\.)reddit\.com$/i.test(host) || host === 'redd.it') return 'reddit';
  if (/(mail\.google\.com|outlook\.live\.com|mail\.yahoo\.com|proton\.me)/i.test(host)) return 'email';

  return 'referral';
}

export function getTrafficSourceMeta(key = 'direct') {
  return TRAFFIC_SOURCES[normalizeTrafficSourceKey(key)] || TRAFFIC_SOURCES.direct;
}
