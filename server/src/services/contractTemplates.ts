export const CONSENT_VERSION = "v1";
export const CONSENT_TEXT =
  "I have read this agreement in full. I understand that EsportsGrid provides a tool to record agreements between parties and is not a law firm. " +
  "This record is not legal advice and is not automatically legally binding or enforceable. I have had the opportunity to obtain independent legal advice before accepting.";
export const DISCLAIMER =
  "This agreement is recorded on EsportsGrid for convenience and transparency. It is not legal advice and is not automatically legally binding. Parties should obtain independent legal review, especially for payments, minors, exclusivity or long terms.";

export type BuiltinTemplate = { key: string; kind: string; title: string; body: string };

/** Starter templates. They are plain-language outlines to adapt, not vetted legal documents. */
export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  {
    key: "player-agreement", kind: "PLAYER", title: "Player agreement",
    body: "PLAYER AGREEMENT\n\nBetween: [Team / Organization name] (the Team) and [Player name] (the Player).\n\n1. Role. The Player will compete for the Team in [game] as [role].\n2. Term. From [start date] until [end date], unless ended earlier under clause 7.\n3. Commitments. The Player will attend scheduled scrims and matches, and follow the Team's code of conduct.\n4. Compensation. [Salary / prize split / none]. Payment dates: [dates]. Payment method: [method].\n5. Rules and fair play. The Player will not cheat, share match room details or fix results.\n6. Intellectual property and media. [Streaming, social media and logo usage rules].\n7. Ending the agreement. Either party may end this agreement with [number] days' written notice. Outstanding payments due for completed work remain payable.\n8. Disputes. The parties will first try to resolve disagreements directly, then through the EsportsGrid dispute center, and may seek independent legal advice at any time.",
  },
  {
    key: "team-agreement", kind: "TEAM", title: "Team roster agreement",
    body: "TEAM ROSTER AGREEMENT\n\nPlayers: [names]. Team name: [name]. Game: [game].\n\n1. Captain and decisions. [Captain name] leads in-game decisions. [How roster changes are decided].\n2. Practice schedule. [Days and times, Asia/Dhaka].\n3. Prize money. Prizes are split [percentages] and paid within [number] days of receipt.\n4. Substitutes. [How substitutes are chosen and paid].\n5. Leaving the team. A member leaving gives [number] days' notice and does not enter a rival roster in an ongoing tournament.\n6. Conduct. Members respect each other, organizers and opponents.",
  },
  {
    key: "organization-agreement", kind: "ORGANIZATION", title: "Organization partnership agreement",
    body: "ORGANIZATION PARTNERSHIP AGREEMENT\n\nBetween [Organization A] and [Organization B].\n\n1. Purpose. [Joint tournament, scrim partnership, shared roster, etc.].\n2. Responsibilities. A: [duties]. B: [duties].\n3. Costs and revenue. [Who pays what, how revenue is shared].\n4. Term and renewal. [Dates].\n5. Branding. [Logo and naming rules].\n6. Ending the partnership. [Notice period].",
  },
  {
    key: "sponsorship-agreement", kind: "SPONSORSHIP", title: "Sponsorship agreement",
    body: "SPONSORSHIP AGREEMENT\n\nBetween [Sponsor] and [Team / Player / Organizer] (the Recipient).\n\n1. Sponsorship. The Sponsor provides [amount in BDT / products / services].\n2. Deliverables. The Recipient will [logo placement, social posts, stream mentions] on [schedule].\n3. Payment. [Amount] due on [dates] by [method].\n4. Exclusivity. [None / category exclusivity].\n5. Term. [Start] to [end].\n6. Termination. [Conditions, notice, refund of unused amounts].\n7. Conduct. The Recipient will not act in a way that harms the Sponsor's reputation.",
  },
  {
    key: "coaching-agreement", kind: "COACHING", title: "Coaching agreement",
    body: "COACHING AGREEMENT\n\nBetween [Coach] and [Client player or team].\n\n1. Services. [Number] sessions of [length], covering [topics].\n2. Schedule. [Dates and times, Asia/Dhaka]. Rescheduling needs [hours] notice.\n3. Fee. BDT [amount], payable [when and how].\n4. Cancellation. [Refund rules].\n5. Results. The Coach will make a good-faith effort; no tournament result is guaranteed.\n6. Confidentiality. [Strategy and personal information stay private].",
  },
];
