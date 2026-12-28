export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://node.sofegroup.com'
).replace(/\/+$/, '');

export function canonicalUrl(pathname = '/') {
  const clean = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${SITE_URL}${clean === '/' ? '' : clean}`;
}
