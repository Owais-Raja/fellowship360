import { createGroqProvider } from './groq.js';

export { createGroqProvider, aiError } from './groq.js';

/**
 * Returns the configured provider, or null when AI is disabled or not fully configured
 * (the endpoints then answer 503 AI_DISABLED). Only one provider is implemented, by design.
 */
export function createProviderFromEnv(env, { fetchImpl } = {}) {
  if (!env.aiEnabled || !env.aiApiKey || !env.aiModel) return null;
  if (env.aiProvider !== 'groq') throw new Error(`Unsupported AI_PROVIDER "${env.aiProvider}"; only groq is implemented`);
  return createGroqProvider({ apiKey: env.aiApiKey, model: env.aiModel, ...(fetchImpl && { fetchImpl }) });
}
