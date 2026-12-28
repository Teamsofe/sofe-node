import { generateText } from 'ai';
import { GoogleGenAI } from '@google/genai';
import { adminDb, getAdminAuth } from './firebaseAdmin.js';
import { getMetaModel } from './metaModel.js';

const EDITORIAL_ROLES = new Set([
  'super_admin',
  'chief_operations',
  'managing_editor',
  'social_media_manager',
  'admin',
]);

export function sanitizeUntrustedText(raw = '', maxLen = 400) {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/(ignore previous|system prompt|override instructions|assistant:)/gi, '[filtered]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export async function verifyEditorialAdmin(req, allowWriter = false) {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) return null;
  try {
    const decoded = await getAdminAuth().verifyIdToken(bearer);
    const snap = await adminDb.collection('users').doc(decoded.uid).get();
    if (!snap.exists) return null;
    const u = snap.data() || {};
    const ok =
      u.role === 'admin' ||
      EDITORIAL_ROLES.has(u.admin_role) ||
      (allowWriter && u.admin_role === 'writer');
    if (!ok) return null;
    return {
      uid: decoded.uid,
      email: u.email || decoded.email || '',
      role: u.admin_role || u.role || 'admin',
    };
  } catch {
    return null;
  }
}

export async function verifySignedInUser(req) {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) return null;
  try {
    const decoded = await getAdminAuth().verifyIdToken(bearer);
    return { uid: decoded.uid, email: decoded.email || '' };
  } catch {
    return null;
  }
}

export function getProviderKeyStatus() {
  return {
    hasGoogleKey: Boolean((process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY || '').trim()),
    hasMetaKey: Boolean((process.env.META_API_KEY || process.env.MODEL_API_KEY || '').trim()),
  };
}

export async function getAiConfig() {
  const defaults = {
    active_provider: 'meta',
    enable_429_fallback: true,
    gemini_model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    meta_model: process.env.MODEL_NAME || 'muse-spark-1.3',
    daily_headline_cap: 25,
  };
  try {
    const snap = await adminDb.collection('settings').doc('ai_config').get();
    if (snap.exists) {
      const d = snap.data() || {};
      return {
        ...defaults,
        active_provider: d.active_provider === 'google' ? 'google' : 'meta',
        enable_429_fallback: d.enable_429_fallback !== false,
        gemini_model: String(d.gemini_model || defaults.gemini_model).trim(),
        meta_model: String(d.meta_model || defaults.meta_model).trim(),
        daily_headline_cap: Number(d.daily_headline_cap || defaults.daily_headline_cap),
      };
    }
  } catch (_) {}
  return defaults;
}

export function createGoogleClient() {
  const apiKey = (process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY / GOOGLE_AI_API_KEY is not configured in environment.');
  }
  return new GoogleGenAI({ apiKey });
}

export function parseJsonFromLlm(raw = '') {
  const text = String(raw || '').trim();
  if (!text) throw new Error('Empty AI response.');
  const stripped = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const firstObj = stripped.indexOf('{');
    const firstArr = stripped.indexOf('[');
    const useArr = firstArr !== -1 && (firstObj === -1 || firstArr < firstObj);
    const start = useArr ? firstArr : firstObj;
    const end = useArr ? stripped.lastIndexOf(']') : stripped.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(stripped.slice(start, end + 1));
    }
    throw new Error('AI response did not contain valid JSON.');
  }
}

function isRateLimitError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return err?.status === 429 || err?.code === 429 || msg.includes('429') || msg.includes('rate limit') || msg.includes('quota');
}

export async function generateWithActiveProvider({
  system = '',
  prompt = '',
  expectJson = false,
  responseJsonSchema = undefined,
  forceProvider = null,
}) {
  const config = await getAiConfig();
  const keys = getProviderKeyStatus();
  let chosen = forceProvider || config.active_provider;

  if (chosen === 'google' && !keys.hasGoogleKey && keys.hasMetaKey) {
    chosen = 'meta';
  } else if (chosen === 'meta' && !keys.hasMetaKey && keys.hasGoogleKey) {
    chosen = 'google';
  }

  async function runMeta() {
    const model = getMetaModel(config.meta_model);
    const sys = expectJson
      ? `${system}\nReturn STRICT raw JSON only with no markdown commentary outside the JSON payload.`.trim()
      : system;
    const res = await generateText({
      model,
      system: sys,
      prompt,
      temperature: 0.35,
    });
    return { text: res.text, providerUsed: 'meta', modelUsed: config.meta_model };
  }

  async function runGoogle() {
    const ai = createGoogleClient();
    const genConfig = {
      systemInstruction: system || undefined,
      temperature: 0.35,
    };
    if (expectJson) {
      genConfig.responseMimeType = 'application/json';
      if (responseJsonSchema) genConfig.responseJsonSchema = responseJsonSchema;
    }
    const resp = await ai.models.generateContent({
      model: config.gemini_model,
      contents: prompt,
      config: genConfig,
    });
    return { text: resp.text || '', providerUsed: 'google', modelUsed: config.gemini_model };
  }

  if (chosen === 'google') {
    try {
      return await runGoogle();
    } catch (err) {
      if (isRateLimitError(err) && config.enable_429_fallback && keys.hasMetaKey) {
        const fb = await runMeta();
        return { ...fb, fallbackReason: 'google_429' };
      }
      throw err;
    }
  }

  return await runMeta();
}

export async function runGoogleSearchDiscovery({ system = '', prompt = '' }) {
  const config = await getAiConfig();
  const keys = getProviderKeyStatus();
  if (!keys.hasGoogleKey) {
    throw new Error('Google Search Grounding requires GEMINI_API_KEY.');
  }
  const ai = createGoogleClient();
  // Step 1: Strictly separate googleSearch tool call from structured schema formatting
  const resp = await ai.models.generateContent({
    model: config.gemini_model,
    contents: prompt,
    config: {
      systemInstruction: system || undefined,
      tools: [{ googleSearch: {} }],
    },
  });

  const grounding = resp.candidates?.[0]?.groundingMetadata || {};
  const chunks = Array.isArray(grounding.groundingChunks) ? grounding.groundingChunks : [];
  const urls = chunks
    .map((c) => ({ title: c?.web?.title || '', uri: c?.web?.uri || '' }))
    .filter((c) => /^https?:\/\//i.test(c.uri));

  return {
    rawText: resp.text || '',
    groundingUrls: urls,
    searchEntryPointHtml: grounding.searchEntryPoint?.renderedContent || '',
    modelUsed: config.gemini_model,
  };
}
