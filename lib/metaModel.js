import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

export const getMetaModel = (overrideModelName = '') => {
  const apiKey = (process.env.META_API_KEY || process.env.MODEL_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('META_API_KEY / MODEL_API_KEY environment variable is not configured.');
  }
  const metaAI = createOpenAICompatible({
    name: 'meta-ai',
    baseURL: process.env.MODEL_BASE_URL || 'https://api.meta.ai/v1',
    apiKey,
  });
  const modelName = overrideModelName || process.env.MODEL_NAME || 'muse-spark-1.3';
  return metaAI(modelName);
};
