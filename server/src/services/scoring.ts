import { z } from "zod";
import type { ScoringConfig } from "../db/schema.js";

export const scoringSchema = z.object({
  placementPoints: z
    .record(z.string().regex(/^\d+$/), z.number().int().min(0).max(1000))
    .refine((r) => Object.keys(r).length > 0, "Define at least one placement"),
  killPoints: z.number().int().min(0).max(100),
  booyahBonus: z.number().int().min(0).max(1000),
  tieBreakers: z.array(z.enum(["booyahs", "kills", "bestPlacement", "lastMatchPoints"])).max(4),
});

/** Common Free Fire custom-room format (top 12 placements). Organizers can override per tournament. */
export function defaultScoring(): ScoringConfig {
  return {
    placementPoints: { "1": 12, "2": 9, "3": 8, "4": 7, "5": 6, "6": 5, "7": 4, "8": 3, "9": 2, "10": 1, "11": 0, "12": 0 },
    killPoints: 1,
    booyahBonus: 0,
    tieBreakers: ["booyahs", "kills", "bestPlacement", "lastMatchPoints"],
  };
}

export function computeScore(cfg: ScoringConfig, placement: number, kills: number) {
  const isBooyah = placement === 1;
  const placementPoints = cfg.placementPoints[String(placement)] ?? 0;
  const killPoints = kills * cfg.killPoints;
  const bonusPoints = isBooyah ? cfg.booyahBonus : 0;
  return { isBooyah, placementPoints, killPoints, bonusPoints, totalPoints: placementPoints + killPoints + bonusPoints };
}
