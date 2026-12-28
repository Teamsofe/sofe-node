// Shared Unicode social formatter & platform character utilities
// Inspired by social-media text formatters, constrained to legible, undoable transforms.

const BOLD_SANS_UPPER_START = 0x1d5d4;
const BOLD_SANS_LOWER_START = 0x1d5ee;
const BOLD_SANS_DIGIT_START = 0x1d7ec;

const BOLD_SERIF_UPPER_START = 0x1d400;
const BOLD_SERIF_LOWER_START = 0x1d41a;
const BOLD_SERIF_DIGIT_START = 0x1d7ce;

const ITALIC_SERIF_UPPER_START = 0x1d434;
const ITALIC_SERIF_LOWER_START = 0x1d44e;

const BOLD_ITALIC_UPPER_START = 0x1d63c;
const BOLD_ITALIC_LOWER_START = 0x1d656;

const MONO_UPPER_START = 0x1d670;
const MONO_LOWER_START = 0x1d68a;
const MONO_DIGIT_START = 0x1d7f6;

const SMALL_CAPS_MAP = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ',
  j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ',
  s: 'ꜱ', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

const REVERSE_CHAR_CACHE = (() => {
  const map = new Map();
  const addRange = (startCp, baseChar, count) => {
    const base = baseChar.codePointAt(0);
    for (let i = 0; i < count; i++) {
      map.set(String.fromCodePoint(startCp + i), String.fromCodePoint(base + i));
    }
  };
  addRange(BOLD_SANS_UPPER_START, 'A', 26);
  addRange(BOLD_SANS_LOWER_START, 'a', 26);
  addRange(BOLD_SANS_DIGIT_START, '0', 10);
  addRange(BOLD_SERIF_UPPER_START, 'A', 26);
  addRange(BOLD_SERIF_LOWER_START, 'a', 26);
  addRange(BOLD_SERIF_DIGIT_START, '0', 10);
  addRange(ITALIC_SERIF_UPPER_START, 'A', 26);
  addRange(ITALIC_SERIF_LOWER_START, 'a', 26);
  map.set('\u210e', 'h');
  addRange(BOLD_ITALIC_UPPER_START, 'A', 26);
  addRange(BOLD_ITALIC_LOWER_START, 'a', 26);
  addRange(MONO_UPPER_START, 'A', 26);
  addRange(MONO_LOWER_START, 'a', 26);
  addRange(MONO_DIGIT_START, '0', 10);
  for (const [plain, sc] of Object.entries(SMALL_CAPS_MAP)) {
    if (sc !== plain) map.set(sc, plain);
  }
  return map;
})();

export function stripUnicodeStyles(input = '') {
  const cleanedCombining = String(input).replace(/[\u0336\u0332\u0337]/g, '');
  let out = '';
  for (const ch of cleanedCombining) {
    out += REVERSE_CHAR_CACHE.get(ch) || ch;
  }
  return out;
}

function mapAlphaNum(text, { upperStart, lowerStart, digitStart = null, hException = false }) {
  let out = '';
  for (const rawCh of stripUnicodeStyles(text)) {
    const code = rawCh.codePointAt(0);
    if (code >= 65 && code <= 90 && upperStart) {
      out += String.fromCodePoint(upperStart + (code - 65));
    } else if (code >= 97 && code <= 122 && lowerStart) {
      if (hException && rawCh === 'h') {
        out += '\u210e';
      } else {
        out += String.fromCodePoint(lowerStart + (code - 97));
      }
    } else if (code >= 48 && code <= 57 && digitStart) {
      out += String.fromCodePoint(digitStart + (code - 48));
    } else {
      out += rawCh;
    }
  }
  return out;
}

export const UNICODE_FORMAT_OPTIONS = [
  { id: 'bold_sans', label: '𝗕', title: 'Bold Sans' },
  { id: 'bold_serif', label: '𝐁', title: 'Bold Serif' },
  { id: 'italic', label: '𝐼', title: 'Italic' },
  { id: 'bold_italic', label: '𝙄', title: 'Bold Italic' },
  { id: 'strike', label: 'S̶', title: 'Strikethrough' },
  { id: 'underline', label: 'U̲', title: 'Underline' },
  { id: 'small_caps', label: 'Aᴀ', title: 'Small Caps' },
  { id: 'mono', label: '𝙼', title: 'Monospace' },
];

export function applyUnicodeStyle(text = '', styleId = 'bold_sans') {
  const src = String(text || '');
  if (!src) return '';
  switch (styleId) {
    case 'bold_sans':
      return mapAlphaNum(src, {
        upperStart: BOLD_SANS_UPPER_START,
        lowerStart: BOLD_SANS_LOWER_START,
        digitStart: BOLD_SANS_DIGIT_START,
      });
    case 'bold_serif':
      return mapAlphaNum(src, {
        upperStart: BOLD_SERIF_UPPER_START,
        lowerStart: BOLD_SERIF_LOWER_START,
        digitStart: BOLD_SERIF_DIGIT_START,
      });
    case 'italic':
      return mapAlphaNum(src, {
        upperStart: ITALIC_SERIF_UPPER_START,
        lowerStart: ITALIC_SERIF_LOWER_START,
        hException: true,
      });
    case 'bold_italic':
      return mapAlphaNum(src, {
        upperStart: BOLD_ITALIC_UPPER_START,
        lowerStart: BOLD_ITALIC_LOWER_START,
      });
    case 'mono':
      return mapAlphaNum(src, {
        upperStart: MONO_UPPER_START,
        lowerStart: MONO_LOWER_START,
        digitStart: MONO_DIGIT_START,
      });
    case 'small_caps': {
      let out = '';
      for (const ch of stripUnicodeStyles(src)) {
        out += SMALL_CAPS_MAP[ch] || ch;
      }
      return out;
    }
    case 'strike': {
      let out = '';
      for (const ch of stripUnicodeStyles(src)) {
        out += /\s/.test(ch) ? ch : `${ch}\u0336`;
      }
      return out;
    }
    case 'underline': {
      let out = '';
      for (const ch of stripUnicodeStyles(src)) {
        out += /\s/.test(ch) ? ch : `${ch}\u0332`;
      }
      return out;
    }
    case 'plain':
    default:
      return stripUnicodeStyles(src);
  }
}

export function countSocialUnits(text = '') {
  const clean = String(text || '');
  const words = clean.trim() ? clean.trim().split(/\s+/).length : 0;
  // Array.from counts Unicode code points so surrogate mathematical symbols count as 1 visual glyph
  const glyphs = Array.from(clean.replace(/[\u0336\u0332\u0337]/g, '')).length;
  // X wraps URLs at ~23 chars regardless of full path length
  const xAdjusted = clean.replace(/https?:\/\/\S+/gi, 'x'.repeat(23));
  const xChars = Array.from(xAdjusted).length;
  return {
    glyphs,
    utf16: clean.length,
    words,
    xChars,
    xRemaining: 280 - xChars,
    threadsRemaining: 500 - glyphs,
    linkedinRemaining: 3000 - glyphs,
    linkedinPastFold: glyphs > 210,
  };
}

export function buildArticleShareCaption(post = {}, platform = 'x', articleUrl = '') {
  const title = String(post.title || '').trim();
  const perspective = String(post.sofe_perspective || post.excerpt || '').trim();
  const url = String(articleUrl || '').trim();
  const tagList = Array.isArray(post.tags) && post.tags.length
    ? post.tags.slice(0, 2).map((t) => `#${String(t).replace(/[^a-zA-Z0-9]/g, '')}`).filter((t) => t.length > 1)
    : ['#SofeNode', '#Web3Africa'];

  if (platform === 'x') {
    const boldTitle = applyUnicodeStyle(title, 'bold_sans');
    const tagsStr = `${tagList.join(' ')} @SofeNode`.trim();
    // Reserve space for URL (23 chars t.co) + spacing + tags
    const maxBody = 280 - 25 - tagsStr.length - 4;
    let headline = boldTitle;
    if (Array.from(headline).length > maxBody) {
      headline = Array.from(headline).slice(0, Math.max(20, maxBody - 1)).join('') + '…';
    }
    return `${headline}\n\n${tagsStr}\n${url}`.trim();
  }

  if (platform === 'linkedin') {
    const boldTitle = applyUnicodeStyle(title, 'bold_sans');
    const hook = perspective ? `${perspective}\n\n` : '';
    const extraTags = Array.from(new Set([...tagList, '#Web3Education', '#AfricaTech'])).join(' ');
    const full = `${boldTitle}\n\n${hook}Read the full briefing on Sofe Node:\n${url}\n\n${extraTags}`;
    return full.length > 2950 ? full.slice(0, 2947) + '…' : full;
  }

  // Facebook / WhatsApp / Clipboard
  const insight = perspective ? `\n\n${perspective}` : '';
  return `${title}${insight}\n\nRead on Sofe Node: ${url}`.trim();
}

export const SOCIAL_QUICK_EMOJIS = [
  '🚀', '🔥', '💡', '⚡', '🏆', '🎓', '🌍', '📈', '🛡️', '🔗', '✅', '👉', '🧵', '📌', '💬', '✨',
];

export const SCORECARD_HASHTAGS = [
  '@SofeNode',
  '#SofeNodeAcademy',
  '#Web3Africa',
  '#BlockchainEducation',
  '#LearnAndEarn',
];
