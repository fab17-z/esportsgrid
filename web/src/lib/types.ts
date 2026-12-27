export type Profile = {
  userId: string;
  displayName: string;
  bio: string | null;
  country: string | null;
  city: string | null;
  avatarUrl: string | null;
  preferredRole: string | null;
  language: string;
  isPublic: boolean;
  verificationStatus: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
};

export type SessionUser = {
  id: string;
  email: string;
  username: string;
  status: string;
  createdAt: string;
  profile: Profile | null;
  roles: string[];
  permissions?: string[];
};

export type Format = "SOLO" | "DUO" | "SQUAD";
export type TournamentStatus = "DRAFT" | "REGISTRATION_OPEN" | "REGISTRATION_CLOSED" | "LIVE" | "COMPLETED" | "CANCELLED";

export type TournamentListItem = {
  id: string;
  slug: string;
  title: string;
  game: string;
  format: Format;
  status: TournamentStatus;
  maxParticipants: number;
  entryFeeBdt: number;
  prizePoolBdt: number;
  registrationDeadline: string;
  startsAt: string;
  registered: number;
  approved: number;
  organizerName: string;
  organizationName: string | null;
  organizationVerified: boolean;
};

export type ScoringConfig = {
  placementPoints: Record<string, number>;
  killPoints: number;
  booyahBonus: number;
  tieBreakers: Array<"booyahs" | "kills" | "bestPlacement" | "lastMatchPoints">;
};

export type TournamentDetail = Omit<TournamentListItem, "organizationName" | "organizationVerified"> & {
  description: string | null;
  prizeDescription: string | null;
  entryRequirements: string | null;
  rules: string | null;
  endsAt: string | null;
  scoring: ScoringConfig;
  organizerName: string;
  organizerUsername: string;
  organization: { id: string; slug: string; name: string; verificationStatus: string } | null;
  canManage: boolean;
};

export type RegistrationMember = {
  userId: string;
  username: string;
  inGameUid: string;
  inGameName: string;
  isCaptain: boolean;
  isSubstitute: boolean;
};

export type Registration = {
  id: string;
  displayName: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  decisionNote?: string | null;
  slot: number | null;
  teamId: string | null;
  teamTag: string | null;
  createdAt?: string;
  members?: RegistrationMember[];
};

export type Match = {
  id: string;
  tournamentId: string;
  matchNumber: number;
  stage: "GROUP" | "QUALIFIER" | "FINAL";
  mapName: string;
  scheduledAt: string;
  status: "SCHEDULED" | "LIVE" | "COMPLETED" | "CANCELLED";
  notes: string | null;
  roomRestricted: boolean;
  room: { roomId: string | null; roomPassword: string | null } | null;
};

export type StandingRow = {
  rank: number;
  registrationId: string;
  displayName: string;
  teamTag: string | null;
  matchesPlayed: number;
  totalPoints: number;
  totalKills: number;
  booyahs: number;
  bestPlacement: number | null;
};

export type MatchResultRow = {
  registrationId: string;
  displayName: string;
  placement: number;
  kills: number;
  placementPoints: number;
  killPoints: number;
  bonusPoints: number;
  totalPoints: number;
  isBooyah: boolean;
  status: "SUBMITTED" | "VERIFIED";
};

export type TeamListItem = {
  id: string;
  name: string;
  tag: string;
  description: string | null;
  isRecruiting: boolean;
  memberCount: number;
  captain?: string;
  myRole?: string;
};

export type TeamMember = { userId: string; username: string; displayName: string; preferredRole: string | null; role: string; joinedAt: string };

export type Notification = { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };

export type GameAccount = { id: string; game: string; inGameUid: string; inGameName: string; server: string | null; isPrimary: boolean };

export type OrgListItem = { id: string; slug: string; name: string; description: string | null; verificationStatus: string; teamCount: number };
