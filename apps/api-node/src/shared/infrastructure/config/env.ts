import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(moduleDirectory, "../../../../../../");
for (const envPath of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(moduleDirectory, "../../../../.env"),
  path.resolve(moduleDirectory, "../../../../../.env"),
  path.resolve(repositoryRoot, ".env")
]) {
  dotenv.config({ path: envPath, override: false });
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required. Copy .env.example to .env at the repository root and fill in the shared database credentials.`);
  return value;
}

function number(name: string, fallback: number): number {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${name} must be a number`);
  return parsed;
}

export function parseBooleanEnv(value: string | undefined, fallback: boolean, name = "value"): boolean {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return fallback;
  if (["true", "1", "yes"].includes(normalized)) return true;
  if (["false", "0", "no"].includes(normalized)) return false;
  throw new Error(`${name} must be true or false`);
}

function bool(name: string, fallback: boolean): boolean {
  return parseBooleanEnv(process.env[name], fallback, name);
}

function boundedNumber(name: string, fallback: number, minimum: number, maximum: number): number {
  const value = number(name, fallback);
  if (value < minimum || value > maximum) throw new Error(`${name} must be between ${minimum} and ${maximum}`);
  return value;
}

const vapid = {
  publicKey: process.env.VAPID_PUBLIC_KEY?.trim() || null,
  privateKey: process.env.VAPID_PRIVATE_KEY?.trim() || null,
  subject: process.env.VAPID_SUBJECT?.trim() || null
};
if (Object.values(vapid).some(Boolean) && Object.values(vapid).some((value) => !value)) {
  throw new Error("Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT together to enable browser push notifications");
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: number("API_PORT", 3001),
  frontendUrl: process.env.FRONTEND_URL?.trim() ?? "http://localhost:5173",
  uploadDir: process.env.UPLOAD_DIR?.trim()
    ? path.resolve(repositoryRoot, process.env.UPLOAD_DIR.trim())
    : path.resolve(repositoryRoot, "apps/api-node/uploads"),
  db: {
    host: process.env.DB_HOST?.trim() ?? "localhost",
    port: number("DB_PORT", 3306),
    name: process.env.DB_NAME?.trim() ?? "lnfs_auth",
    user: required("DB_USER"),
    password: required("DB_PASSWORD"),
    ssl: bool("DB_SSL", false),
    sslCaPath: process.env.DB_SSL_CA_PATH?.trim()
  },
  jwtAccessSecret: required("JWT_ACCESS_SECRET"),
  piiEncryptionKey: process.env.PII_ENCRYPTION_KEY?.trim() || required("JWT_ACCESS_SECRET"),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN?.trim() ?? "15m",
  refreshTokenDays: number("REFRESH_TOKEN_DAYS", 30),
  bcryptSaltRounds: number("BCRYPT_SALT_ROUNDS", 12),
  otpTtlMinutes: number("OTP_TTL_MINUTES", 10),
  otpMaxAttempts: number("OTP_MAX_ATTEMPTS", 5),
  cookieSecure: bool("COOKIE_SECURE", process.env.NODE_ENV === "production"),
  smtp: {
    host: required("SMTP_HOST"),
    port: number("SMTP_PORT", 465),
    secure: bool("SMTP_SECURE", true),
    user: required("SMTP_USER"),
    pass: required("SMTP_PASS"),
    from: required("SMTP_FROM")
  },
  notificationEmail: {
    chatDelayMinutes: boundedNumber("NOTIFICATION_EMAIL_CHAT_DELAY_MINUTES", 7, 5, 10),
    digestDelayMinutes: boundedNumber("NOTIFICATION_EMAIL_DIGEST_DELAY_MINUTES", 60, 15, 1_440),
    workerPollSeconds: boundedNumber("NOTIFICATION_EMAIL_WORKER_POLL_SECONDS", 30, 5, 300),
    workerEnabled: bool("NOTIFICATION_EMAIL_WORKER_ENABLED", true)
  },
  notificationPush: {
    ...vapid
  },
  appointmentReminderMinutes: boundedNumber("APPOINTMENT_REMINDER_MINUTES",30,1,1440),
  matchingRefresh: {
    enabled: bool("MATCHING_REFRESH_ENABLED", true),
    pollSeconds: boundedNumber("MATCHING_REFRESH_POLL_SECONDS", 300, 30, 3_600),
    intervalHours: boundedNumber("MATCHING_REFRESH_INTERVAL_HOURS", 6, 1, 168),
    batchSize: boundedNumber("MATCHING_REFRESH_BATCH_SIZE", 20, 1, 100),
    staleMinutes: boundedNumber("MATCHING_REFRESH_STALE_MINUTES", 15, 5, 120)
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY?.trim() || null,
    model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    timeoutMs: number("GEMINI_TIMEOUT_MS", 30_000)
  },
  imageModeration: {
    enabled: bool("IMAGE_MODERATION_ENABLED", Boolean(process.env.DEEPSEEK_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim())),
    timeoutMs: boundedNumber("IMAGE_MODERATION_TIMEOUT_MS", 60_000, 1_000, 120_000)
  },
  deepseek: {
    apiKey: process.env.DEEPSEEK_API_KEY?.trim() || null,
    baseUrl: process.env.DEEPSEEK_BASE_URL?.trim() || "https://api.vilao.ai/v1",
    model: process.env.DEEPSEEK_MODEL?.trim() || "spd/deepseek-v4-flash-vision-exp",
    timeoutMs: boundedNumber("DEEPSEEK_TIMEOUT_MS", 120_000, 1_000, 300_000)
  },
  lostIllustration: {
    cfToken: process.env.CLOUDFLARE_API_TOKEN?.trim() || null,
    cfAccountId: process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || null,
    cfSteps: boundedNumber("CLOUDFLARE_IMAGE_STEPS", 4, 1, 8),
    enabled: bool("LOST_ILLUSTRATION_ENABLED", false),
    textModel: process.env.CLOUDFLARE_ILLUSTRATION_TEXT_MODEL?.trim() || "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    visionModel: process.env.CLOUDFLARE_ILLUSTRATION_VISION_MODEL?.trim() || "@cf/moondream/moondream3.1-9B-A2B",
    timeoutMs: boundedNumber("CLOUDFLARE_ILLUSTRATION_TIMEOUT_MS", 90_000, 10_000, 120_000)
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || null,
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() || null,
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || null
  }
};
