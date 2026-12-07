import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(repoRoot, '.env') });

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadEnv(overrides = {}) {
  const source = { ...process.env, ...overrides };
  const maxUploadMb = parsePositiveInt(source.MAX_UPLOAD_MB, 5);

  return {
    nodeEnv: source.NODE_ENV || 'development',
    port: parsePositiveInt(source.PORT, 5000),
    clientOrigin: source.CLIENT_ORIGIN || 'http://localhost:5173',
    mongodbUri: source.MONGODB_URI || '',
    seedConfirmDb: source.SEED_CONFIRM_DB || '',
    seedOfficerPassword: source.SEED_OFFICER_PASSWORD || '',
    seedAdminPassword: source.SEED_ADMIN_PASSWORD || '',
    seedApplicantPassword: source.SEED_APPLICANT_PASSWORD || '',
    jwtSecret: source.JWT_SECRET || '',
    jwtExpiresIn: source.JWT_EXPIRES_IN || '8h',
    uploadDir: path.resolve(repoRoot, source.UPLOAD_DIR || 'server/uploads'),
    maxUploadMb,
    maxUploadBytes: maxUploadMb * 1024 * 1024,
    ocrEnabled: source.OCR_ENABLED !== 'false',
    ocrLang: source.OCR_LANG || 'eng',
    aiEnabled: source.AI_ENABLED === 'true',
    aiProvider: source.AI_PROVIDER || 'groq',
    aiModel: source.AI_MODEL || '',
    aiApiKey: source.AI_API_KEY || '',
    aiTimeoutMs: parsePositiveInt(source.AI_TIMEOUT_MS, 30000),
    aiMaxModelCalls: parsePositiveInt(source.AI_MAX_MODEL_CALLS, 3)
  };
}

export const env = loadEnv();
