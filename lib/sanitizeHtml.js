/**
 * Deterministic server + client HTML sanitizer for CMS blog content.
 * Strips active content (script, iframe, object, embed, form, event handlers,
 * javascript: URIs) while preserving safe editorial markup and enforcing
 * rel="sponsored noopener noreferrer" or "noopener noreferrer" on outbound links.
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's',
  'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a', 'img', 'hr',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'figure', 'figcaption',
  'div', 'span', 'callout'
]);

const STRIP_WITH_CONTENT_RE = /<(script|style|iframe|object|embed|applet|svg|math|form|input|button|textarea|select|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi;
const STRIP_VOID_DANGEROUS_RE = /<(script|style|iframe|object|embed|applet|meta|link|base|input|form)\b[^>]*\/?>/gi;
const EVENT_HANDLER_RE = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const STYLE_ATTR_RE = /\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_URI_RE = /(javascript|vbscript|data\s*:\s*text\/html)\s*:/i;

function sanitizeAttributes(tag, attrString, options = {}) {
  if (!attrString) return '';
  const attrs = [];
  const attrRe = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match;
  let hasRel = false;
  let isExternalHref = false;

  while ((match = attrRe.exec(attrString)) !== null) {
    const name = match[1].toLowerCase();
    const val = (match[2] ?? match[3] ?? match[4] ?? '').trim();

    if (name.startsWith('on') || name === 'style' || name === 'srcdoc') continue;

    if (tag === 'a' && name === 'href') {
      if (!val || DANGEROUS_URI_RE.test(val)) continue;
      if (/^https?:\/\//i.test(val)) isExternalHref = true;
      attrs.push(`href="${val.replace(/"/g, '&quot;')}"`);
    } else if (tag === 'a' && (name === 'target' || name === 'rel')) {
      if (name === 'rel') hasRel = true;
      if (name === 'target' && val === '_blank') attrs.push('target="_blank"');
      if (name === 'rel') {
        const cleanRel = new Set(val.split(/\s+/).filter(Boolean));
        cleanRel.add('noopener');
        cleanRel.add('noreferrer');
        if (options.isSponsored) cleanRel.add('sponsored');
        attrs.push(`rel="${Array.from(cleanRel).join(' ')}"`);
      }
    } else if (tag === 'img' && (name === 'src' || name === 'alt' || name === 'width' || name === 'height' || name === 'loading')) {
      if (name === 'src' && (!val || DANGEROUS_URI_RE.test(val))) continue;
      const outVal = name === 'src' ? normalizeEditorialImageUrl(val) : val;
      attrs.push(`${name}="${outVal.replace(/"/g, '&quot;')}"`);
    } else if (name === 'class' && /^(callout|token-pill|editor-note|code-block)(\s+[a-z0-9_-]+)*$/i.test(val)) {
      attrs.push(`class="${val}"`);
    }
  }

  if (tag === 'a' && isExternalHref && !hasRel) {
    attrs.push(options.isSponsored ? 'rel="sponsored noopener noreferrer"' : 'rel="noopener noreferrer"');
  }
  if (tag === 'img' && !attrs.some((a) => a.startsWith('loading='))) {
    attrs.push('loading="lazy"');
  }

  return attrs.length ? ' ' + attrs.join(' ') : '';
}

export function sanitizeEditorialHtml(rawHtml = '', options = {}) {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  let html = stripPlaceholderEditorNotes(rawHtml)
    .replace(STRIP_WITH_CONTENT_RE, '')
    .replace(STRIP_VOID_DANGEROUS_RE, '')
    .replace(EVENT_HANDLER_RE, '')
    .replace(STYLE_ATTR_RE, '');

  html = html.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, rawTag, attrStr) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (full.startsWith('</')) return `</${tag}>`;
    const cleanAttrs = sanitizeAttributes(tag, attrStr, options);
    const selfClosing = tag === 'br' || tag === 'hr' || tag === 'img';
    return `<${tag}${cleanAttrs}${selfClosing ? ' />' : '>'}`;
  });

  return html.trim();
}

/**
 * Extracts a Google Drive file ID from common file share URL formats,
 * including legacy /api/drive-image?id=... and /media/drive/... proxy URLs.
 * Does NOT match folder links (/drive/folders/<ID>).
 */
export function extractGoogleDriveFileId(rawUrl = '') {
  const url = String(rawUrl || '').trim();
  if (!url || /drive\.google\.com\/drive\/folders\//i.test(url)) return '';
  const mFile = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,80})/i);
  if (mFile?.[1]) return mFile[1];
  const mQuery = url.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,80})/i);
  if (mQuery?.[1]) return mQuery[1];
  const mLh3 = url.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,80})/i);
  if (mLh3?.[1]) return mLh3[1];
  const mApiProxy = url.match(/\/api\/drive-image\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,80})/i);
  if (mApiProxy?.[1]) return mApiProxy[1];
  const mMediaProxy = url.match(/\/media\/drive\/([a-zA-Z0-9_-]{10,80})(?:\.(?:jpe?g|png|webp|gif|avif))?(?:[?#]|$)/i);
  if (mMediaProxy?.[1]) return mMediaProxy[1];
  return '';
}

/**
 * Converts Google Drive file share links (and legacy /api/drive-image links) into the
 * crawler-friendly /media/drive/<ID>.jpg proxy URL so images load across browsers,
 * X (Twitter), LinkedIn, WhatsApp, Facebook, and Google Discover without robots.txt blocks.
 */
export function normalizeEditorialImageUrl(rawUrl = '') {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  const driveId = extractGoogleDriveFileId(clean);
  if (driveId) return `/media/drive/${driveId}.jpg`;
  return clean;
}

/**
 * Strips auto-generated placeholder editor note blockquotes (e.g. "Shedrack's Take: [EDITOR NOTE: ...]")
 * while preserving genuine manual blockquotes written by human editors.
 */
export function stripPlaceholderEditorNotes(html = '') {
  return String(html || '')
    .replace(
      /<blockquote\b[^>]*>[\s\S]*?(?:\[EDITOR NOTE:|Insert 2[–-]3 sentences of Shedrack)[\s\S]*?<\/blockquote>/gi,
      ''
    )
    .replace(/<blockquote\b[^>]*class=["'][^"']*editor-note[^"']*["'][^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/blockquote>/gi, '');
}

/**
 * Strips external outbound <a href="http(s)://..."> hyperlinks from editorial body HTML
 * so sources are attributed in plain prose without linking readers off-site.
 * Keeps internal relative links (/academy, /cbie, /glossary, etc.) and sofegroup.com links.
 */
export function stripExternalSourceLinks(html = '') {
  return String(html || '').replace(
    /<a\b([^>]*?)href=["'](https?:\/\/[^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi,
    (full, _pre, url, _post, innerText) => {
      if (/^https?:\/\/(?:[a-z0-9-]+\.)?sofegroup\.com(?:\/|$)/i.test(url)) {
        return full;
      }
      return innerText;
    }
  );
}

const OUTLET_NAMES_PATTERN =
  '(?:Decrypt|Cointelegraph|CoinDesk|TechCabal|The Block|Bloomberg|Reuters|TechCrunch|Forbes|BeInCrypto|DL News|Blockworks|Bitcoin\\.com|CryptoSlate|CoinGape|U\\.Today|AMBCrypto|Protos|Decrypt Media|NewsBTC|Benzinga|Yahoo Finance|Techpoint|Nairametrics|Disrupt Africa)';

/**
 * Strips accidental media/news outlet attribution boilerplate and internal
 * prompt meta-disclaimers from AI-generated prose while keeping primary
 * institutional references (CBN, SEC, Ethereum Foundation, Tether, Visa, etc.) intact.
 */
export function stripMediaAttributionPhrases(text = '') {
  let out = String(text || '');
  if (!out) return '';

  // Remove "According to <Outlet>('s roundup/report/...), <next>" lead-ins, capitalizing the next letter
  const accordingLeadRe = new RegExp(
    `(^|[.!?\\n>\\s])According to\\s+${OUTLET_NAMES_PATTERN}(?:['’]s)?(?:\\s+(?:recent\\s+|latest\\s+)?(?:roundup|report|analysis|coverage|article|brief|data|guide|post|story))?\\s*,\\s*([a-z])`,
    'gi'
  );
  out = out.replace(accordingLeadRe, (_m, lead, firstChar) => `${lead}${firstChar.toUpperCase()}`);

  // Remove mid-sentence ", according to <Outlet>('s ...)" clauses
  const accordingMidRe = new RegExp(
    `,?\\s*according to\\s+${OUTLET_NAMES_PATTERN}(?:['’]s)?(?:\\s+(?:recent\\s+|latest\\s+)?(?:roundup|report|analysis|coverage|article|brief|data|guide|post|story))?(?=\\s*[.,;!?<)])`,
    'gi'
  );
  out = out.replace(accordingMidRe, '');

  // Remove "In <Outlet>'s roundup/report/..., <next>" lead-ins
  const inOutletLeadRe = new RegExp(
    `(^|[.!?\\n>\\s])In\\s+${OUTLET_NAMES_PATTERN}(?:['’]s)?\\s+(?:recent\\s+|latest\\s+)?(?:roundup|report|analysis|coverage|article|brief|guide|post|story)\\s*,\\s*([a-z])`,
    'gi'
  );
  out = out.replace(inOutletLeadRe, (_m, lead, firstChar) => `${lead}${firstChar.toUpperCase()}`);

  // Remove sentences exposing internal prompt context ("summary notes reviewed", "notes reviewed", "the summary provided", "the roundup reviewed")
  const metaSentenceRe = /(?<=^|[.!?\n>])\s*[^.<>!?]*(?:summary notes reviewed|notes reviewed|the summary provided|the roundup reviewed|materials? reviewed)[^.<>!?]*[.!?]/gi;
  out = out.replace(metaSentenceRe, '');

  // Tidy stray whitespace before punctuation and double spaces
  out = out
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([ \t]){2,}/g, ' ')
    .replace(/<p>\s*<\/p>/gi, '');

  return out.trim();
}

export function stripHtmlToText(rawHtml = '') {
  return String(rawHtml || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countEditorialWords(rawHtml = '') {
  const text = stripHtmlToText(rawHtml);
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}
