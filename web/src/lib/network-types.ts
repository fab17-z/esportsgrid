export type Post = {
  id: string; kind: "RECRUITMENT" | "TRYOUT" | "SUBSTITUTE"; title: string; description: string | null; roleWanted: string | null; requirements: string | null; minTournaments: number;
  eventAt: string | null; location: string | null; slots: number; status: "OPEN" | "CLOSED"; createdAt: string;
  organizationId: string | null; organizationName: string | null; organizationSlug: string | null; organizationVerified: string | null; teamId: string | null; teamName: string | null;
  applicants?: number; myApplication?: { id: string; status: string } | null; canManage?: boolean;
};
export type Applicant = { id: string; status: string; message: string | null; decisionNote: string | null; createdAt: string; username: string; displayName: string; preferredRole: string | null; verified: boolean; esportsId: string; stats: { tournaments: number; matches: number; kills: number; booyahs: number } };
export type Recommendation = { userId: string; username: string; displayName: string; preferredRole: string | null; verified: boolean; score: number; reasons: string[] };
export type MyApplication = { id: string; postId: string; status: string; message: string | null; decisionNote: string | null; title: string; kind: string; eventAt: string | null; location: string | null; publisher: string | null };
export type Connection = { id: string; status: "PENDING" | "ACCEPTED"; direction: "INCOMING" | "OUTGOING"; username: string; displayName: string };
export type Slot = { id: string; status: "AVAILABLE" | "UNAVAILABLE"; startsAt: string; endsAt: string; note: string | null };
export type CalendarEvent = { type: "MATCH" | "TRYOUT" | "TOURNAMENT"; id: string; at: string; title: string; detail: string | null; link: string };
export const POST_KIND: Record<string, string> = { RECRUITMENT: "Recruitment", TRYOUT: "Open tryout", SUBSTITUTE: "Emergency substitute" };
export const ROLES = ["Rusher", "Support", "Sniper", "Flanker", "IGL", "Scout"];
