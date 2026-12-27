import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);
/** Used to burn equivalent time when the account does not exist. */
export const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

/** `tv` is the user's token version: bumping it on the user revokes every token issued before. */
export const signToken = (userId: string, tokenVersion = 0) =>
  jwt.sign({ sub: userId, tv: tokenVersion }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);

export function verifyToken(token: string): { userId: string; tv: number } | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (typeof payload !== "object" || typeof payload.sub !== "string") return null;
    return { userId: payload.sub, tv: typeof payload.tv === "number" ? payload.tv : 0 };
  } catch {
    return null;
  }
}
