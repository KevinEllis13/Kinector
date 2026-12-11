// Demo mode: the whole app runs in the browser with sample data, saved on this device.
// Used when no Supabase project is connected, so anyone can try Kinector without accounts.
import type {
  Api, Checkin, Group, Me, Member, Problem, ProblemDetail, ProblemReply, Role, Win,
} from "./types";
import { COLORS } from "../lib/format";

interface DemoState {
  version: number;
  meId: string | null;
  groups: Group[];
  members: Member[];
  checkins: Checkin[];
  problems: (Problem & { replies: ProblemReply[] })[];
  wins: (Omit<Win, "cheers" | "cheeredByMe"> & { cheers: string[]; extra: number })[];
}

const KEY = "kinector-demo-v1";
const CHURCH = { id: "demo-church", name: "Hope Valley Church", ministry: "Student Ministries" };

const ago = (days: number, hours = 0) => new Date(Date.now() - days * 864e5 - hours * 36e5).toISOString();
let seq = 0;
const id = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function seed(): DemoState {
  const groups: Group[] = [
    { id: "hsb", name: "HS Boys", division: "High School", isOpen: true },
    { id: "hsg", name: "HS Girls", division: "High School", isOpen: true },
    { id: "msb", name: "MS Boys", division: "Middle School", isOpen: false },
    { id: "msg", name: "MS Girls", division: "Middle School", isOpen: false },
  ];
  const m = (mid: string, name: string, role: Role, title: string, groupId: string | null, phone: string, since: string | null): Member => ({
    id: mid, name, role, title, groupId, phone, servingSince: since, availability: "Every Wednesday", joined: true,
    color: "",
  });
  const members = [
    m("kev", "KevyK", "admin", "Student Ministries Pastor", null, "15550000000", null),
    m("sam", "Sam Carter", "coordinator", "HS Guys Coordinator", "hsb", "15552014410", "2022-08-01"),
    m("rach", "Rachel Nguyen", "coordinator", "HS Girls Coordinator", "hsg", "15552017782", "2021-01-01"),
    m("mar", "Marcus Reed", "leader", "9th grade guys", "hsb", "15553401193", "2025-09-01"),
    m("tyl", "Tyler Brooks", "leader", "11th grade guys", "hsb", "15553405521", "2024-08-01"),
    m("der", "Derek Wallace", "leader", "12th grade guys", "hsb", "15553408820", "2020-08-01"),
    m("jas", "Jasmine Ortiz", "leader", "10th grade girls", "hsg", "15554120098", "2024-01-01"),
    m("han", "Hannah Kim", "leader", "9th grade girls", "hsg", "15554126634", "2025-09-01"),
    m("oli", "Olivia Grant", "leader", "11th–12th grade girls", "hsg", "15554123307", "2023-08-01"),
  ].map((x, i) => ({ ...x, color: COLORS[i % COLORS.length] }));

  const ck = (memberId: string, days: number, byName: string, topic: string, summary: string, followUp = ""): Checkin => ({
    id: id("ck"), memberId, byName, topic, summary, followUp, createdAt: ago(days),
  });
  const checkins = [
    ck("mar", 12, "Sam Carter", "Coffee after group", "Marcus feels good about his 9th grade guys but two of them talk over discussion. Work schedule changes in January.", "Check in about January schedule"),
    ck("tyl", 34, "KevyK", "Phone call", "Tyler is tired; new baby at home. Wants a co-leader for spring.", "Find a co-leader for 11th grade guys"),
    ck("oli", 52, "Rachel Nguyen", "Lunch", "Olivia is doing well, wants more training on handling anxiety conversations.", "Send anxiety training video"),
    ck("han", 27, "KevyK", "After Wednesday night", "First semester going well. Asked for help with quiet girls who don't open up."),
    ck("jas", 6, "Rachel Nguyen", "Text check-in", "Excited about retreat; will drive 4 girls."),
    ck("der", 19, "Sam Carter", "Breakfast", "Seniors are stressed about college apps. Derek wants to do a senior night in February.", "Put senior night on the calendar"),
    ck("sam", 9, "KevyK", "Coordinator 1:1", "Sam is ready to take on onboarding new guy leaders."),
    ck("rach", 41, "KevyK", "Coordinator 1:1", "Rachel stretched thin with two kids in sports.", "Ask about sharing load with Jasmine"),
  ];

  const pr = (p: Partial<Problem> & { replies?: ProblemReply[] }) => ({
    id: id("pr"), fromMemberId: "", title: "", what: "", who: "", help: "", urgency: "Normal" as const,
    status: "New" as const, ownerMemberId: null, transcript: "", createdAt: ago(0), replyCount: 0, replies: [], ...p,
  });
  const problems = [
    pr({ fromMemberId: "han", createdAt: ago(0, 2), title: "Student said she doesn't feel safe at home", urgency: "Urgent",
      what: "A 9th grade girl told Hannah after group that things are bad at home and she doesn't want to go back tonight.",
      who: "One 9th grade girl in Hannah's group", help: "Needs a staff member to call today and guidance on next steps.",
      transcript: "Hey, so after group one of my girls pulled me aside and said things are really bad at home and she doesn't feel safe going back tonight. I told her I'd get help. I don't know what I'm supposed to do next. Can someone call me?" }),
    pr({ fromMemberId: "mar", createdAt: ago(1), title: "Two guys keep disrupting discussion", status: "In progress", ownerMemberId: "sam",
      what: "Two 9th graders talk over others during discussion time every week.", who: "Caleb and Owen, 9th grade guys",
      help: "Ideas on how to handle it without calling them out; maybe a coordinator sits in.",
      transcript: "So on Wednesday Caleb and Owen kept talking over everyone during discussion again. I've tried moving them apart. I don't want to call them out in front of everybody. Could someone help me figure out how to handle it?",
      replies: [{ id: id("rp"), byMemberId: "sam", body: "Thanks for flagging this. I'll sit in with your group next week and we can talk to them together after.", createdAt: ago(1) }] }),
    pr({ fromMemberId: "tyl", createdAt: ago(3), title: "Need a sub for next Wednesday", urgency: "Soon",
      what: "Tyler is traveling for work and can't lead 11th grade guys next Wednesday.", who: "Tyler's 11th grade small group",
      help: "A substitute leader for one night.", transcript: "I have a work trip next week, so I can't be there Wednesday. Can someone cover my guys?" }),
    pr({ fromMemberId: "jas", createdAt: ago(8), title: "Projector in the HS room not working", status: "Resolved", ownerMemberId: "kev",
      what: "The projector in the High School room would not turn on.", who: "Everyone using the HS room", help: "Facilities fix.",
      transcript: "The projector wouldn't turn on tonight, we just did it without slides.",
      replies: [{ id: id("rp"), byMemberId: "kev", body: "Facilities replaced the bulb. Should be good now!", createdAt: ago(7) }] }),
  ];

  const wins = [
    { id: id("w"), byMemberId: "jas", createdAt: ago(0, 2), body: "Two of my 10th grade girls asked if they could start reading the Bible together during the week. They're texting each other a chapter a day!", cheers: [], extra: 12 },
    { id: id("w"), byMemberId: "mar", createdAt: ago(1), body: "Noah brought his neighbor Eli for the first time, and Eli asked if he could come back next week.", cheers: [], extra: 9 },
    { id: id("w"), byMemberId: "der", createdAt: ago(3), body: "One of my seniors got into his dream school and texted our group first to pray with him. 🙌", cheers: [], extra: 15 },
  ];

  return { version: 1, meId: null, groups, members, checkins, problems, wins };
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as DemoState;
      if (s.version === 1) return s;
    }
  } catch {
    /* fall through to a fresh seed */
  }
  return seed();
}

let state = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private browsing: keep it in memory */
  }
};
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120));
const me = (): Member => {
  const m = state.members.find((x) => x.id === state.meId);
  if (!m) throw new Error("Not signed in");
  return m;
};
const isOversight = (r: Role) => r !== "leader";
const canSeeNotes = (viewer: Member, target: Member) =>
  viewer.role === "admin" || viewer.role === "staff" ||
  (viewer.role === "coordinator" && target.role === "leader" && target.groupId !== null && target.groupId === viewer.groupId);

const DEMO_ROLE: Record<"staff" | "coordinator" | "leader", string> = { staff: "kev", coordinator: "sam", leader: "mar" };

export function resetDemo() {
  localStorage.removeItem(KEY);
  state = seed();
}

export const demoApi: Api = {
  mode: "demo",

  async currentUser() {
    if (!state.meId) return null;
    return wait<Me>({ member: me(), church: CHURCH });
  },
  async sendCode(phone) {
    if (phone.replace(/\D/g, "").length < 10) throw new Error("Enter a 10-digit mobile number.");
    await wait(null);
  },
  async verifyCode(_phone, code) {
    if (!/^\d{6}$/.test(code)) throw new Error("Enter the 6-digit code.");
    return wait({ kind: "pick-role" as const });
  },
  async demoSignInAs(role) {
    state.meId = DEMO_ROLE[role];
    save();
    return wait<Me>({ member: me(), church: CHURCH });
  },
  async createChurch() {
    throw new Error("Starting a new church needs the real app connected. This is the demo.");
  },
  async signOut() {
    state.meId = null;
    save();
  },

  async listGroups() {
    return wait(state.groups);
  },
  async listMembers() {
    return wait(state.members);
  },
  async lastConnected() {
    const viewer = me();
    const out: Record<string, string> = {};
    for (const c of state.checkins) {
      const t = state.members.find((m) => m.id === c.memberId);
      if (!t || !canSeeNotes(viewer, t)) continue;
      if (!out[c.memberId] || out[c.memberId] < c.createdAt) out[c.memberId] = c.createdAt;
    }
    return wait(out);
  },
  async inviteMember(inv) {
    const viewer = me();
    if (viewer.role === "leader") throw new Error("Only staff and coordinators can invite people.");
    if (viewer.role === "coordinator" && inv.role !== "leader") throw new Error("Coordinators can invite leaders only.");
    if (state.members.some((m) => m.phone === inv.phone)) throw new Error("Someone with that number is already on the team.");
    const m: Member = {
      id: id("m"), name: inv.name, phone: inv.phone, role: inv.role, title: inv.title, groupId: inv.groupId,
      color: COLORS[state.members.length % COLORS.length], availability: "", servingSince: null, joined: false,
    };
    state.members.push(m);
    save();
    return wait(m);
  },
  async updateMyProfile(u) {
    const m = me();
    Object.assign(m, Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined)));
    save();
    return wait(m);
  },

  async listCheckins(memberId) {
    const t = state.members.find((m) => m.id === memberId);
    if (!t || !canSeeNotes(me(), t)) return [];
    return wait(state.checkins.filter((c) => c.memberId === memberId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  },
  async addCheckin(input) {
    const viewer = me();
    const t = state.members.find((m) => m.id === input.memberId);
    if (!t || !canSeeNotes(viewer, t)) throw new Error("You can't log check-ins for this person.");
    state.checkins.push({ id: id("ck"), byName: viewer.name, createdAt: new Date().toISOString(), ...input });
    save();
  },

  async listProblems() {
    const viewer = me();
    const list = state.problems
      .filter((p) => isOversight(viewer.role) || p.fromMemberId === viewer.id)
      .map(({ replies, ...p }) => ({ ...p, replyCount: replies.length }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return wait<Problem[]>(list);
  },
  async getProblem(pid) {
    const viewer = me();
    const p = state.problems.find((x) => x.id === pid);
    if (!p || !(isOversight(viewer.role) || p.fromMemberId === viewer.id)) return null;
    return wait<ProblemDetail>({ ...p, replyCount: p.replies.length });
  },
  async raiseProblem(input) {
    const p = { id: id("pr"), fromMemberId: me().id, status: "New" as const, ownerMemberId: null, createdAt: new Date().toISOString(), replyCount: 0, replies: [], ...input };
    state.problems.push(p);
    save();
    return wait<Problem>(p);
  },
  async updateProblem(pid, patch) {
    if (!isOversight(me().role)) throw new Error("Only coordinators and staff can change this.");
    const p = state.problems.find((x) => x.id === pid);
    if (!p) return;
    if (patch.status) p.status = patch.status;
    if (patch.ownerMemberId !== undefined) p.ownerMemberId = patch.ownerMemberId;
    save();
  },
  async replyToProblem(pid, body) {
    const viewer = me();
    const p = state.problems.find((x) => x.id === pid);
    if (!p || !(isOversight(viewer.role) || p.fromMemberId === viewer.id)) throw new Error("Problem not found.");
    p.replies.push({ id: id("rp"), byMemberId: viewer.id, body, createdAt: new Date().toISOString() });
    if (p.status === "New" && isOversight(viewer.role)) p.status = "In progress";
    save();
  },

  async listWins() {
    const mid = state.meId;
    return wait<Win[]>(
      state.wins
        .map(({ cheers, extra, ...w }) => ({ ...w, cheers: cheers.length + extra, cheeredByMe: !!mid && cheers.includes(mid) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  },
  async postWin(body) {
    state.wins.push({ id: id("w"), byMemberId: me().id, body, createdAt: new Date().toISOString(), cheers: [], extra: 0 });
    save();
  },
  async toggleCheer(winId) {
    const w = state.wins.find((x) => x.id === winId);
    const mid = me().id;
    if (!w) return;
    w.cheers = w.cheers.includes(mid) ? w.cheers.filter((x) => x !== mid) : [...w.cheers, mid];
    save();
  },

  async summarize() {
    return null; // Demo mode has no AI key; the app shows the words as spoken.
  },
};
