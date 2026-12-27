import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { isProd } from "../config/env.js";
import { reportError } from "../services/errorReport.js";

const CONSTRAINT_MESSAGES: Record<string, [string, string]> = {
  users_email_uq: ["EMAIL_TAKEN", "An account with this email already exists"],
  users_username_uq: ["USERNAME_TAKEN", "This username is already taken"],
  teams_name_uq: ["TEAM_NAME_TAKEN", "A team with this name already exists"],
  organizations_slug_uq: ["ORG_NAME_TAKEN", "An organization with this name already exists"],
  game_accounts_game_uid_uq: ["UID_TAKEN", "This in-game UID is already linked to an account"],
  registrations_team_active_uq: ["DUPLICATE_REGISTRATION", "This team is already registered for the tournament"],
  reg_members_player_active_uq: [
    "DUPLICATE_REGISTRATION",
    "A player in this roster is already registered for the tournament",
  ],
  reg_members_uid_active_uq: ["DUPLICATE_UID", "An in-game UID in this roster is already registered"],
  matches_number_uq: ["MATCH_NUMBER_TAKEN", "A match with this number already exists"],
  team_members_uq: ["ALREADY_MEMBER", "This player is already on the team"],
};

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction) {
  next(AppError.notFound("Route"));
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  const pg = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const pgCode = pg.code ?? pg.cause?.code;
  const constraint = pg.constraint ?? pg.cause?.constraint;
  if (pgCode === "23505" && constraint) {
    const [code, message] = CONSTRAINT_MESSAGES[constraint] ?? ["CONFLICT", "This record already exists"];
    return res.status(409).json({ error: { code, message } });
  }
  if ((err as { type?: string }).type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "BAD_JSON", message: "Request body is not valid JSON" } });
  }
  // Errors raised by Express itself (oversized or malformed bodies, etc.) carry their own 4xx status.
  const http = err as { status?: number; statusCode?: number; type?: string };
  const httpStatus = http.status ?? http.statusCode;
  if (httpStatus && httpStatus >= 400 && httpStatus < 500) {
    return res.status(httpStatus).json({ error: { code: http.type === "entity.too.large" ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST", message: httpStatus === 413 ? "The request is too large" : "The request could not be processed" } });
  }
  reportError(err, _req);
  res.status(500).json({
    error: { code: "INTERNAL", message: isProd ? "Something went wrong" : String((err as Error)?.message ?? err) },
  });
}
