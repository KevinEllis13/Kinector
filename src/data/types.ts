// Shapes shared by demo mode and the real (Supabase) backend.

export type Role = "admin" | "staff" | "coordinator" | "leader";
export type ProblemStatus = "New" | "In progress" | "Resolved";
export type Urgency = "Normal" | "Soon" | "Urgent";

export interface Church {
  id: string;
  name: string;
  ministry: string; // e.g. "Student Ministries"
}

export interface Group {
  id: string;
  name: string; // "HS Boys"
  division: string; // "High School"
  isOpen: boolean;
}

export interface Member {
  id: string;
  name: string;
  phone: string; // digits with country code
  role: Role;
  title: string;
  groupId: string | null;
  color: string;
  availability: string;
  servingSince: string | null; // YYYY-MM-DD
  joined: boolean; // has signed in at least once
}

export interface Me {
  member: Member;
  church: Church;
}

export interface Checkin {
  id: string;
  memberId: string;
  byName: string;
  topic: string;
  summary: string;
  followUp: string;
  createdAt: string; // ISO
}

export interface ProblemReply {
  id: string;
  byMemberId: string | null;
  body: string;
  createdAt: string;
}

export interface Problem {
  id: string;
  fromMemberId: string;
  title: string;
  what: string;
  who: string;
  help: string;
  urgency: Urgency;
  status: ProblemStatus;
  ownerMemberId: string | null;
  transcript: string;
  createdAt: string;
  replyCount: number;
}

export interface ProblemDetail extends Problem {
  replies: ProblemReply[];
}

export interface Win {
  id: string;
  byMemberId: string | null;
  body: string;
  createdAt: string;
  cheers: number;
  cheeredByMe: boolean;
}

export interface NewProblem {
  title: string;
  what: string;
  who: string;
  help: string;
  urgency: Urgency;
  transcript: string;
}

export interface Invite {
  name: string;
  phone: string;
  role: Role;
  groupId: string | null;
  title: string;
}

export interface ProfileUpdate {
  name?: string;
  title?: string;
  availability?: string;
}

export interface PackFile {
  name: string;
  url: string;
}

export interface Pack {
  id: string;
  series: string;
  week: number | null;
  title: string;
  scripture: string;
  opener: string;
  questions: string[];
  activity: string;
  closing: string;
  videoTitle: string;
  videoUrl: string;
  files: PackFile[];
  forDate: string; // YYYY-MM-DD, the night they lead it
  sendAt: string; // ISO; leaders see it from then
  audience: string[]; // group ids; empty = all leaders
  mine: { opened: boolean; watched: boolean; read: boolean };
}

export type PackInput = Omit<Pack, "id" | "mine">;

export interface PackProgress {
  memberId: string;
  opened: boolean;
  watched: boolean;
  read: boolean;
}

export interface Student {
  id: string;
  name: string;
  grade: string;
  leaderMemberId: string | null;
  groupId: string | null;
}

export interface AttendanceNight {
  leaderMemberId: string;
  date: string; // YYYY-MM-DD
  present: string[]; // student ids
  guests: number;
}

export type VoiceKind = "problem" | "win" | "checkin" | "task" | "attendance" | "chat" | "reply";

export interface AiContext {
  about?: string;
  people?: string[];
  roster?: string[];
}

export type SignInResult =
  | { kind: "ok"; me: Me }
  | { kind: "not-invited" }
  | { kind: "pick-role" }; // demo mode only

export interface Api {
  mode: "demo" | "live";

  // Sign-in
  currentUser(): Promise<Me | null>;
  sendCode(phone: string): Promise<void>;
  verifyCode(phone: string, code: string): Promise<SignInResult>;
  createChurch(input: { church: string; ministry: string; name: string }): Promise<Me>;
  signOut(): Promise<void>;
  demoSignInAs?(role: "staff" | "coordinator" | "leader"): Promise<Me>;

  // People
  listGroups(): Promise<Group[]>;
  listMembers(): Promise<Member[]>;
  lastConnected(): Promise<Record<string, string>>; // memberId -> ISO date (only people you may see)
  inviteMember(invite: Invite): Promise<Member>;
  updateMyProfile(update: ProfileUpdate): Promise<Member>;

  // Check-ins
  listCheckins(memberId: string): Promise<Checkin[]>;
  addCheckin(input: { memberId: string; topic: string; summary: string; followUp: string }): Promise<void>;

  // Problems
  listProblems(): Promise<Problem[]>;
  getProblem(id: string): Promise<ProblemDetail | null>;
  raiseProblem(input: NewProblem): Promise<Problem>;
  updateProblem(id: string, patch: { status?: ProblemStatus; ownerMemberId?: string | null }): Promise<void>;
  replyToProblem(id: string, body: string): Promise<void>;

  // Wins
  listWins(): Promise<Win[]>;
  postWin(body: string): Promise<void>;
  toggleCheer(winId: string): Promise<void>;

  // Weekly packs
  listPacks(): Promise<Pack[]>;
  savePack(input: PackInput, id?: string): Promise<Pack>;
  packProgress(packId: string): Promise<PackProgress[]>;
  markPack(packId: string, step: "opened" | "watched" | "read"): Promise<void>;

  // Attendance
  listStudents(): Promise<Student[]>; // only the ones you may see
  addStudent(input: { name: string; grade: string; leaderMemberId: string | null }): Promise<Student>;
  attendanceSince(date: string): Promise<AttendanceNight[]>;
  saveAttendance(night: AttendanceNight): Promise<void>;

  // AI
  summarize(kind: VoiceKind, text: string, context?: AiContext): Promise<Record<string, unknown> | null>;
}
