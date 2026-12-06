import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseIntEnv = (val: string | undefined, fallback: number): number => {
  if (!val) return fallback;
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: parseIntEnv(process.env.PORT, 4000),
  appOrigin: process.env.APP_ORIGIN || 'http://localhost:5173',
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:4000',
  databaseUrl:
    process.env.DATABASE_URL || 'postgresql://echo_admin@localhost:5433/project_echo',
  pgSslMode: process.env.PGSSL_MODE || 'disable',
  sessionSecret: process.env.SESSION_SECRET || 'dev-session-secret-change-me',
  csrfSecret: process.env.CSRF_SECRET || 'dev-csrf-secret-change-me',
  cookieSecure: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production',
  sessionTtlHours: parseIntEnv(process.env.SESSION_TTL_HOURS, 24),
  rememberMeTtlDays: parseIntEnv(process.env.REMEMBER_ME_TTL_DAYS, 30),
  geminiApiKey: (() => {
    const k = (process.env.GEMINI_API_KEY || '').trim();
    if (!k || k === 'your_api_key_here' || k === 'REPLACE_ME') return '';
    return k;
  })(),
  geminiChatModel: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
  geminiTimeoutMs: parseIntEnv(process.env.GEMINI_TIMEOUT_MS, 25000),
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: parseIntEnv(process.env.SMTP_PORT, 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  smtpFrom: process.env.SMTP_FROM || 'PROJECT ECHO <no-reply@echo.local>',
  uploadDir: path.resolve(__dirname, '../../', process.env.UPLOAD_DIR || '../storage/uploads'),
  maxFileSizeBytes: parseIntEnv(process.env.MAX_FILE_SIZE_MB, 25) * 1024 * 1024,
  conversationRetentionDays: parseIntEnv(process.env.CONVERSATION_RETENTION_DAYS, 365),
};

export const isSmtpConfigured = (): boolean =>
  Boolean(env.smtpHost && env.smtpUser && env.smtpPass);

export const isGeminiConfigured = (): boolean => Boolean(env.geminiApiKey);

