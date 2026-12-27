export type TrustItem = { key: string; label: string; points: number; max: number; detail: string };
export type TrustRecord = { id: string; kind: "ENDORSEMENT" | "WARNING" | "DISCIPLINARY"; title: string; body: string | null; visibility: "PUBLIC" | "PRIVATE"; createdAt: string; organizationName: string | null };
export type Identity = {
  esportsId: string; username: string; displayName: string; avatarUrl: string | null; city: string | null; country: string | null; preferredRole: string | null; bio: string | null;
  riskWarnings?: { id: string; message: string; createdAt: string }[];
  verificationStatus: string; memberSince: string; isSelf: boolean;
  gameAccounts: { id: string; game: string; inGameName: string; server: string | null; uid: string }[];
  teams: { name: string; tag: string; role: string; joinedAt: string; leftAt: string | null }[] | null;
  achievements: { id: string; kind: string; title: string; description: string | null; placement: number | null; createdAt: string }[] | null;
  stats: { matches: number; kills: number; booyahs: number; avgPlacement: number; points: number; tournaments: number; history: { title: string; slug: string; status: string; rank: number | null; totalPoints: number | null; entryName: string }[] } | null;
  trust: { score: number; level: string; breakdown: TrustItem[]; penalty: { points: number; detail: string }; reliability: { completed: number; noShows: number; rate: number | null }; accountAgeDays: number; records: TrustRecord[] } | null;
  privacy?: { showStats: boolean; showAchievements: boolean; showTeamHistory: boolean; showTrust: boolean; isPublic: boolean };
};
export type MyAchievement = { id: string; kind: string; title: string; description: string | null; placement: number | null; status: "PENDING" | "APPROVED" | "REJECTED"; reviewNote: string | null; evidenceUrl: string | null; tournamentTitle: string | null; tournamentSlug: string | null; createdAt: string };
export type VerificationRequest = { id: string; kind: "PLAYER" | "SELLER" | "COACH"; note: string | null; status: "PENDING" | "APPROVED" | "REJECTED"; reviewNote: string | null; createdAt: string };
