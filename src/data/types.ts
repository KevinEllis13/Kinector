// Shapes shared by demo mode and the real (Supabase) backend.

export type Role = "admin" | "staff" | "coordinator" | "leader";
export type ProblemStatus = "New" | "In progress" | "Resolved";
export type Urgency = "Normal" | "Soon" | "Urgent";

export type OrgType = "church" | "school" | "sports" | "nonprofit" | "business" | "other";

/** One organization's private account (named "church" for history; any kind of team). */
export interface Church {
  id: string;
  name: string;
  ministry: string; // the program name, e.g. "Student Ministries"
  type: OrgType;
  features?: Partial<Record<Feature, boolean>>; // false = turned off in Settings
  plan?: Plan; // missing = free
  founding?: boolean; // founding teams get half off
  status?: TeamStatus; // missing = approved
  billing?: { status: "none" | "active" | "past_due" | "canceled"; period: "month" | "year" | null; paidUntil: string | null; customer: boolean };
}

export type TeamStatus = "pending" | "approved" | "declined";

/** A team, as Kinector's owner sees it in the owner console. */
export interface OwnerTeam {
  id: string;
  name: string;
  type: OrgType;
  status: TeamStatus;
  plan: Plan;
  founding: boolean;
  createdAt: string;
  adminName: string;
  adminPhone: string;
  people: number;
}

/** Someone who asked for early access on the website. */
export interface AccessRequest {
  id: string;
  name: string;
  team: string;
  teamType: string;
  size: string;
  email: string;
  phone: string;
  notes: string;
  status: "new" | "contacted" | "done";
  createdAt: string;
}

export type HelpStatus = "open" | "answered" | "closed";
export interface HelpRequest {
  id: string;
  memberId: string;
  askerName: string;
  teamName: string;
  body: string;
  status: HelpStatus;
  createdAt: string;
  updatedAt: string;
}
export interface HelpReply {
  id: string;
  fromOwner: boolean;
  name: string;
  body: string;
  createdAt: string;
}

export type Plan = "free" | "starter" | "team" | "growth" | "church" | "enterprise";

export type Feature = "chats" | "texts" | "assistant" | "packs" | "focus" | "attendance" | "calendar" | "tasks" | "goals" | "wins" | "photos";

export interface Group {
  id: string;
  name: string; // "HS Boys"
  division: string; // "High School"
  isOpen: boolean;
}

export interface Member {
  id: string;
  name: string;
  phone: string; // digits with country code ("" when invited by email only)
  email?: string; // for email sign-in codes
  role: Role;
  title: string;
  groupId: string | null;
  color: string;
  availability: string;
  servingSince: string | null; // YYYY-MM-DD
  joined: boolean; // has signed in at least once
  canSeeContacts: boolean; // staff let this leader see their students' family numbers
  photo?: string | null; // storage path of their profile photo
}

export interface Me {
  member: Member;
  church: Church;
  isOwner?: boolean; // runs Kinector itself: sees the owner console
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
  photos: string[]; // storage paths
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
  photos: string[];
}

export interface NewProblem {
  title: string;
  what: string;
  who: string;
  help: string;
  urgency: Urgency;
  transcript: string;
  photos?: string[];
}

export interface Invite {
  name: string;
  phone: string; // "" when invited by email only
  email?: string;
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

// ---- Group texts (students and parents get texts only, never the app)
export type SmsList = "hs_students" | "hs_parents" | "ms_students" | "ms_parents" | "all_students" | "all_parents";

export interface SmsListInfo {
  list: SmsList;
  total: number; // phone numbers on the list
  ready: number; // have permission
  optedOut: number; // texted STOP
}

/** A student with their family's numbers. Staff only. */
export interface Contact {
  studentId: string;
  name: string;
  grade: string;
  studentPhone: string;
  parentName: string;
  parentPhone: string;
  parent2Name: string;
  parent2Phone: string;
  parentEmail: string;
  parent2Email: string;
}

export type Consent = "yes" | "no" | "stopped"; // no = not asked yet

export interface ContactImportRow {
  name: string;
  grade: string;
  studentPhone: string;
  parentName: string;
  parentPhone: string;
}

export interface SentText {
  id: string;
  body: string;
  lists: SmsList[];
  toPhone: string | null;
  sendAt: string;
  status: "scheduled" | "sending" | "sent" | "failed" | "canceled";
  recipients: number;
  delivered: number;
  failed: number;
  sentByMemberId: string | null;
  texts?: number; // counted against the monthly allowance
}

export interface TextUsage {
  used: number; // this month, including scheduled
  allowance: number; // 0 = this plan has no group texts
}

export interface TextThread {
  phone: string;
  lastBody: string;
  lastAt: string;
  lastFromThem: boolean;
  unread: number;
}

export interface TextLine {
  id: string;
  fromThem: boolean;
  body: string;
  at: string;
  status?: string; // our texts: queued, delivered, failed…
}

export interface SendResult {
  sendAt: string;
  delayed: boolean; // moved to 8 AM because of quiet hours
  recipients: number;
}

// ---- Team chats
export type ChatKind = "all" | "announcements" | "group" | "coordinators" | "direct";

export interface Chat {
  id: string;
  kind: ChatKind;
  name: string; // for direct chats, the other person's name
  otherMemberId: string | null; // direct chats
  lastBody: string;
  lastAt: string | null;
  lastByMemberId: string | null;
  unread: number;
  canPost: boolean;
}

export interface ChatMessage {
  id: string;
  byMemberId: string | null;
  body: string;
  createdAt: string;
}

// ---- Tasks, calendar, goals
export interface Task {
  id: string;
  title: string;
  assigneeMemberId: string | null;
  dueDate: string | null; // YYYY-MM-DD
  done: boolean;
  createdBy: string | null;
}
export type TaskInput = Pick<Task, "title" | "assigneeMemberId" | "dueDate">;

export interface CalEvent {
  id: string;
  title: string;
  startsOn: string; // YYYY-MM-DD
  endsOn: string | null;
  timeLabel: string; // "6:30–8:30 PM"
  place: string;
  serving: string; // who's serving
  notes: string;
  going: string[]; // member ids who said yes
  notGoing: string[];
}
export type EventInput = Omit<CalEvent, "id" | "going" | "notGoing">;

export interface Goal {
  id: string;
  title: string;
  current: number;
  target: number;
  unit: string;
  category: string; // e.g. "Faith steps"; goals are grouped by it
  why: string; // one line on why it matters
  due: string | null; // YYYY-MM-DD
}
export type GoalInput = Omit<Goal, "id">;
export interface FocusItem { id: string; body: string }
export interface PackQuestion { id: string; packId: string; packTitle: string; memberId: string; body: string; answered: boolean; at: string }
export interface GoalUpdate { id: string; amount: number; note: string; by: string; at: string }
/** A suggested goal from the AI helper or the idea list. */
export interface GoalIdea { title: string; target: number; unit: string; category: string; why: string }

export type VoiceKind = "problem" | "win" | "checkin" | "task" | "attendance" | "chat" | "reply" | "goals" | "draft";

export interface AiContext {
  about?: string;
  people?: string[];
  roster?: string[];
  team?: string; // kind of team, for goal ideas
  existing?: string[]; // goals already set
  numbers?: string; // e.g. "about 80 each week, 12 leaders"
  channel?: "text" | "email"; // assistant drafts
  to?: string; // who it's for, e.g. "Angela Thompson, parent of Ava (grade 11)"
  facts?: string; // what the app knows, e.g. "missed the last 3 Wednesdays"
  history?: string[]; // recent text messages, oldest first, "Them: …" / "Us: …"
}

export type SignInResult =
  | { kind: "ok"; me: Me }
  | { kind: "not-invited" }
  | { kind: "pick-role" }; // demo mode only

export type ReportKind = "chat" | "win" | "reply";
export interface Report {
  id: string;
  churchId: string;
  kind: ReportKind;
  aboutName: string;
  teamName: string;
  excerpt: string;
  reason: string;
  status: "open" | "removed" | "kept";
  createdAt: string;
}
export interface DoomedTeam { id: string; name: string; people: number; paid: boolean }

export interface Api {
  mode: "demo" | "live";

  // Sign-in
  currentUser(): Promise<Me | null>;
  /** `to` is a mobile number or an email address. */
  sendCode(to: string): Promise<void>;
  verifyCode(to: string, code: string): Promise<SignInResult>;
  createChurch(input: { church: string; ministry: string; name: string; type: OrgType }): Promise<Me>;
  signOut(): Promise<void>;
  demoSignInAs?(role: "staff" | "coordinator" | "leader"): Promise<Me>;

  // People
  listGroups(): Promise<Group[]>;
  saveGroup(input: { name: string; division: string; isOpen: boolean }, id?: string): Promise<void>; // admins
  listMembers(): Promise<Member[]>;
  lastConnected(): Promise<Record<string, string>>; // memberId -> ISO date (only people you may see)
  inviteMember(invite: Invite): Promise<Member>;
  updateMyProfile(update: ProfileUpdate): Promise<Member>;

  // Check-ins
  listCheckins(memberId: string): Promise<Checkin[]>;
  addCheckin(input: { memberId: string; topic: string; summary: string; followUp: string }): Promise<void>;

  /** Take someone off the team (staff), or make them an admin (admins). */
  removeMember(memberId: string): Promise<void>;
  makeAdmin(memberId: string): Promise<void>;

  // Keeping it safe: report posts, block people, delete your account
  report(input: { kind: ReportKind; item: string; reason: string }): Promise<void>;
  listReports(): Promise<Report[]>; // staff: their team's; the owner: every team's
  resolveReport(id: string, remove: boolean): Promise<void>;
  listBlocks(): Promise<string[]>; // member ids you've blocked
  setBlock(memberId: string, on: boolean): Promise<void>;
  deleteMessage(id: string): Promise<void>;
  deleteWin(id: string): Promise<void>;
  /** Teams that would go away with your account, because you're their only admin. */
  teamsOnlyIRun(): Promise<DoomedTeam[]>;
  deleteAccount(teams: DoomedTeam[]): Promise<void>;

  // Problems
  listProblems(): Promise<Problem[]>;
  getProblem(id: string): Promise<ProblemDetail | null>;
  raiseProblem(input: NewProblem): Promise<Problem>;
  updateProblem(id: string, patch: { status?: ProblemStatus; ownerMemberId?: string | null }): Promise<void>;
  replyToProblem(id: string, body: string): Promise<void>;

  // Wins
  listWins(): Promise<Win[]>;
  postWin(body: string, photos?: string[]): Promise<void>;

  // Photos (already blurred on the phone)
  uploadPhoto(kind: "problems" | "wins" | "people", photo: Blob): Promise<string>;
  /** Set or remove someone's profile photo (yourself, or anyone if you're staff). */
  setPhoto(memberId: string, photo: Blob | null): Promise<Member>;
  photoUrls(paths: string[]): Promise<Record<string, string>>;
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

  setContactAccess(memberId: string, on: boolean): Promise<void>; // staff only

  // Group texts (staff only; contacts also coordinators and approved leaders)
  textingReady(): Promise<{ ready: boolean; number: string | null }>;
  /** Texts used this month and how many the plan includes. */
  textUsage(): Promise<TextUsage>;

  // Phone notifications (web push)
  /** The server's public push key, for subscribing this phone. */
  pushKey(): Promise<string>;
  savePush(sub: { endpoint: string; p256dh: string; auth: string }): Promise<void>;
  /** The iPhone app: save this phone's Apple notification token. */
  savePhone(token: string): Promise<void>;
  removePush(endpoint: string): Promise<void>;
  /** Sends "Notifications are on" to your own phones; returns how many got it. */
  testPush(): Promise<number>;
  smsLists(): Promise<SmsListInfo[]>;
  listContacts(): Promise<Contact[]>;
  consents(): Promise<Record<string, Consent>>; // phone -> permission; missing = not asked
  saveContact(c: Contact): Promise<void>;
  setConsent(phone: string, yes: boolean): Promise<void>;
  importContacts(rows: ContactImportRow[], haveConsent: boolean): Promise<{ added: number; updated: number }>;
  sendText(input: { body: string; lists: SmsList[]; sendAt: string | null }): Promise<SendResult>;
  textPerson(phone: string, body: string): Promise<void>;
  cancelText(id: string): Promise<void>;
  listSentTexts(): Promise<SentText[]>;
  listTextThreads(): Promise<TextThread[]>;
  getTextThread(phone: string): Promise<TextLine[]>;
  markThreadRead(phone: string): Promise<void>;

  // Tasks (staff and coordinators assign; leaders check off their own)
  listTasks(): Promise<Task[]>;
  saveTask(input: TaskInput, id?: string): Promise<void>;
  setTaskDone(id: string, done: boolean): Promise<void>;
  deleteTask(id: string): Promise<void>;

  // Calendar (staff and coordinators manage; everyone RSVPs)
  listEvents(): Promise<CalEvent[]>;
  saveEvent(input: EventInput, id?: string): Promise<void>;
  deleteEvent(id: string): Promise<void>;
  rsvp(eventId: string, going: boolean | null): Promise<void>;

  // Goals (staff manage; everyone sees)
  listGoals(): Promise<Goal[]>;
  saveGoal(input: GoalInput, id?: string): Promise<void>;
  deleteGoal(id: string): Promise<void>;
  goalUpdates(goalId: string): Promise<GoalUpdate[]>;
  logGoal(goalId: string, amount: number, note: string): Promise<void>;
  // This week's focus on the home screen (staff set it; everyone sees it)
  saveFeatures(features: Partial<Record<Feature, boolean>>): Promise<void>;
  listFocus(weekOf: string): Promise<FocusItem[]>;
  saveFocus(weekOf: string, items: string[]): Promise<void>;
  // Questions leaders send after the weekly video (staff read them)
  askQuestion(packId: string, body: string): Promise<void>;
  listQuestions(): Promise<PackQuestion[]>;
  markAnswered(id: string, answered: boolean): Promise<void>;

  // Team chats
  listChats(): Promise<Chat[]>;
  chatMessages(chatId: string): Promise<ChatMessage[]>;
  sendChat(chatId: string, body: string): Promise<void>;
  markChatRead(chatId: string): Promise<void>;
  openDirectChat(memberId: string): Promise<string>;
  /** Calls back when a new chat message arrives. Returns a function that stops listening. */
  onChatActivity(cb: () => void): () => void;

  // Help: anyone asks Kinector a question; the owner answers
  listHelp(): Promise<HelpRequest[]>; // your own questions (the owner sees everyone's)
  helpReplies(id: string): Promise<HelpReply[]>;
  askHelp(body: string): Promise<void>;
  replyHelp(id: string, body: string): Promise<void>;
  setHelpStatus(id: string, status: HelpStatus): Promise<void>;

  // Billing (main admin): pay on Stripe's own pages; returns the page to open
  startCheckout(input: { plan: Plan; period: "month" | "year"; perPerson?: boolean }): Promise<string>;
  billingPortal(): Promise<string>;

  // Owner console (Kinector's owner only)
  ownerTeams(): Promise<OwnerTeam[]>;
  setTeam(id: string, patch: { status?: TeamStatus; plan?: Plan; founding?: boolean }): Promise<void>;
  accessRequests(): Promise<AccessRequest[]>;
  setRequestStatus(id: string, status: AccessRequest["status"]): Promise<void>;

  // AI
  summarize(kind: VoiceKind, text: string, context?: AiContext): Promise<Record<string, unknown> | null>;
}
