import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  /** "false" = no TLS, "true" = TLS with certificate verification, "no-verify" = TLS without verification. */
  DATABASE_SSL: z.enum(["false", "true", "no-verify"]).default("false"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  RATE_LIMIT_MAX: z.coerce.number().default(300),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().default(30),
  /** Optional Supabase Storage (private bucket). Without it, uploads use local disk in development and are disabled in production. */
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default("esportsgrid-private"),
  UPLOAD_DIR: z.string().default("./.uploads"),
  /** Optional SMTP for password-reset and notification email. Without it no email is sent. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default("EsportsGrid <no-reply@esportsgrid.local>"),
  /** Public URL of the web app, used in emailed links. */
  APP_URL: z.string().url().default("http://localhost:5173"),
  /** Optional. Unexpected server errors are POSTed here as JSON (works with Slack/Discord-style incoming webhooks or your own collector). */
  ERROR_WEBHOOK_URL: z.string().url().optional(),
  UPLOAD_MAX_BYTES: z.coerce.number().default(5 * 1024 * 1024),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
