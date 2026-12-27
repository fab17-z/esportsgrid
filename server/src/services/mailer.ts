import nodemailer from "nodemailer";
import { env } from "../config/env.js";

/** Email is optional. Without SMTP settings nothing is sent and callers are told so honestly. */
export const emailEnabled = () => !!env.SMTP_HOST;

/** In tests, messages are captured here instead of leaving the process. */
export const outbox: { to: string; subject: string; text: string }[] = [];

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (env.NODE_ENV === "test") {
    outbox.push({ to, subject, text });
    return true;
  }
  if (!env.SMTP_HOST) return false;
  try {
    transport ??= nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined });
    await transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
    return true;
  } catch (err) {
    console.error("Email send failed:", (err as Error).message);
    return false;
  }
}
