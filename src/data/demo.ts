// Demo mode: the whole app runs in the browser with sample data, saved on this device.
// Used when no Supabase project is connected, so anyone can try Kinector without accounts.
import type {
  Api, AttendanceNight, Checkin, Group, Me, Member, Pack, PackInput, Problem, ProblemDetail, ProblemReply, Role, Student, Win,
} from "./types";
import { addDays, COLORS, localDate, nextWeekday } from "../lib/format";

interface DemoState {
  version: number;
  meId: string | null;
  groups: Group[];
  members: Member[];
  checkins: Checkin[];
  problems: (Problem & { replies: ProblemReply[] })[];
  wins: (Omit<Win, "cheers" | "cheeredByMe"> & { cheers: string[]; extra: number })[];
  packs: (PackInput & { id: string })[];
  progress: { packId: string; memberId: string; opened: boolean; watched: boolean; read: boolean }[];
  students: Student[];
  attendance: AttendanceNight[];
}

const KEY = "kinector-demo-v2";
const VERSION = 2;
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

  // ---- Weekly packs: this week's (sent), next week's (scheduled), last week's
  const today = localDate();
  const thisWed = nextWeekday(3);
  const basePack = { series: "Unwrapped", audience: [] as string[], files: [] as { name: string; url: string }[] };
  const packs: DemoState["packs"] = [
    { ...basePack, id: "pk-2", week: 2, title: "The gift of hope", scripture: "Romans 15:13", forDate: addDays(thisWed, -7),
      sendAt: new Date(addDays(thisWed, -10) + "T16:00:00").toISOString(), opener: "What are you hoping for this Christmas?",
      questions: ["What's the difference between wishing and hoping?", "Where do you need hope right now?"],
      activity: "Write one hope on a paper star and hang it on the wall.", closing: "Pray for one person in the group by name.",
      videoTitle: "Listening well", videoUrl: "https://www.youtube.com/results?search_query=youth+small+group+leader+training" },
    { ...basePack, id: "pk-3", week: 3, title: "The gift of peace", scripture: "John 14:27", forDate: thisWed,
      sendAt: new Date(Date.now() - 864e5).toISOString(),
      opener: "What is one thing that stresses you out the most in December?",
      questions: [
        "Jesus says his peace is different from the world's. What does the world say peace is?",
        "Where do you most need peace right now: school, home, friends, or something else?",
        "What is one thing that could help you give your worries to God this week?",
      ],
      activity: "Pass out sticky notes. Each student writes one worry, folds it, and puts it in the box at the front as a picture of handing it to God.",
      closing: "Challenge: read John 14 once before next Wednesday. Close in prayer for each person by name.",
      videoTitle: "Leading through hard questions", videoUrl: "https://www.youtube.com/results?search_query=leading+students+through+hard+questions",
      files: [{ name: "Message slides", url: "https://example.org/slides" }, { name: "Sticky note activity sheet", url: "https://example.org/activity" }] },
    { ...basePack, id: "pk-4", week: 4, title: "The gift of joy", scripture: "Luke 2:8–11", forDate: addDays(thisWed, 7),
      sendAt: new Date(addDays(thisWed, 4) + "T16:00:00").toISOString(), opener: "What's the best gift you got this Christmas?",
      questions: ["Why do you think the angels brought the news to shepherds first?", "What steals your joy most often?"],
      activity: "", closing: "Pray for joy that doesn't depend on circumstances.", videoTitle: "Joy when life is hard", videoUrl: "" },
  ];
  const progress: DemoState["progress"] = [
    ...["mar", "tyl", "der", "jas", "han", "oli"].map((m) => ({ packId: "pk-2", memberId: m, opened: true, watched: m !== "oli", read: true })),
    { packId: "pk-3", memberId: "jas", opened: true, watched: true, read: true },
    { packId: "pk-3", memberId: "der", opened: true, watched: true, read: false },
    { packId: "pk-3", memberId: "han", opened: true, watched: false, read: false },
  ];

  // ---- Students and 12 weeks of Wednesday attendance
  const roster: Record<string, [string, string][]> = {
    mar: [["Jake Morris", "9"], ["Ethan Cole", "9"], ["Noah Patel", "9"], ["Caleb Jones", "9"], ["Owen Hart", "9"], ["Isaiah Price", "9"], ["Luke Bennett", "9"], ["Mateo Silva", "9"]],
    tyl: [["Ryan Ortiz", "11"], ["Ben Walker", "11"], ["Chris Young", "11"], ["Gabe Turner", "11"], ["Sam Lopez", "11"], ["Drew Hall", "11"], ["Eli Ward", "11"]],
    der: [["Josh King", "12"], ["Tyler Reed", "12"], ["Marcus Lee", "12"], ["Aiden Scott", "12"], ["Liam Price", "12"], ["Nate Green", "12"]],
    jas: [["Mia Torres", "10"], ["Chloe Adams", "10"], ["Emma Lewis", "10"], ["Sofia Rivera", "10"], ["Lily Baker", "10"], ["Grace Hill", "10"], ["Zoe Carter", "10"]],
    han: [["Ella Brooks", "9"], ["Avery Kim", "9"], ["Harper Wood", "9"], ["Nora Ellis", "9"], ["Ruby Fox", "9"], ["Ivy Stone", "9"]],
    oli: [["Ava Thompson", "11"], ["Maya Patel", "12"], ["Leah Morgan", "11"], ["Claire Hayes", "12"], ["Julia Ross", "11"], ["Kate Bell", "12"], ["Anna West", "11"]],
  };
  const students: Student[] = [];
  for (const [leader, kids] of Object.entries(roster)) {
    const g = members.find((x) => x.id === leader)!.groupId;
    kids.forEach(([name, grade], i) => students.push({ id: `st-${leader}-${i}`, name, grade, leaderMemberId: leader, groupId: g }));
  }
  const missing = new Set(["Isaiah Price", "Ava Thompson"]);
  let r = 7;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const lastWed = thisWed === today ? addDays(today, -7) : addDays(thisWed, -7);
  const attendance: AttendanceNight[] = [];
  for (let w = 11; w >= 0; w--) {
    const date = addDays(lastWed, -7 * w);
    if (w === 2) continue; // a skipped week (holiday)
    for (const leader of Object.keys(roster)) {
      const kids = students.filter((st) => st.leaderMemberId === leader);
      const chance = 0.62 + (11 - w) * 0.02;
      const present = kids.filter((k) => (missing.has(k.name) && w < 5 ? false : rand() < chance)).map((k) => k.id);
      attendance.push({ leaderMemberId: leader, date, present, guests: rand() < 0.4 ? 1 + Math.floor(rand() * 2) : 0 });
    }
  }

  return { version: VERSION, meId: null, groups, members, checkins, problems, wins, packs, progress, students, attendance };
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as DemoState;
      if (s.version === VERSION) return s;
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

  async listPacks() {
    const viewer = me();
    const now = new Date().toISOString();
    const list = state.packs
      .filter((p) => isOversight(viewer.role) || (p.sendAt <= now && (!p.audience.length || (viewer.groupId !== null && p.audience.includes(viewer.groupId)))))
      .map((p): Pack => {
        const pr = state.progress.find((x) => x.packId === p.id && x.memberId === viewer.id);
        return { ...p, mine: { opened: !!pr?.opened, watched: !!pr?.watched, read: !!pr?.read } };
      })
      .sort((a, b) => b.forDate.localeCompare(a.forDate));
    return wait(list);
  },
  async savePack(input, pid) {
    if (!isOversight(me().role)) throw new Error("Only staff and coordinators write packs.");
    let p = pid ? state.packs.find((x) => x.id === pid) : undefined;
    if (p) Object.assign(p, input);
    else state.packs.push((p = { ...input, id: id("pk") }));
    save();
    return wait<Pack>({ ...p, mine: { opened: false, watched: false, read: false } });
  },
  async packProgress(packId) {
    if (!isOversight(me().role)) return [];
    return wait(state.progress.filter((x) => x.packId === packId).map(({ packId: _p, ...rest }) => rest));
  },
  async markPack(packId, step) {
    const mid = me().id;
    let pr = state.progress.find((x) => x.packId === packId && x.memberId === mid);
    if (!pr) state.progress.push((pr = { packId, memberId: mid, opened: false, watched: false, read: false }));
    pr.opened = true;
    pr[step] = true;
    save();
  },

  async listStudents() {
    const viewer = me();
    return wait(state.students.filter((st) => isOversight(viewer.role) || st.leaderMemberId === viewer.id).sort((a, b) => a.name.localeCompare(b.name)));
  },
  async addStudent(input) {
    const viewer = me();
    if (!isOversight(viewer.role)) throw new Error("Ask your coordinator to add students to the roster.");
    const leader = state.members.find((x) => x.id === input.leaderMemberId);
    const st: Student = { id: id("st"), name: input.name, grade: input.grade, leaderMemberId: input.leaderMemberId, groupId: leader?.groupId ?? null };
    state.students.push(st);
    save();
    return wait(st);
  },
  async attendanceSince(date) {
    const viewer = me();
    return wait(state.attendance.filter((a) => a.date >= date && (isOversight(viewer.role) || a.leaderMemberId === viewer.id)));
  },
  async saveAttendance(night) {
    const viewer = me();
    if (!isOversight(viewer.role) && night.leaderMemberId !== viewer.id) throw new Error("You can take attendance for your own group.");
    state.attendance = state.attendance.filter((a) => !(a.leaderMemberId === night.leaderMemberId && a.date === night.date));
    state.attendance.push(night);
    save();
  },

  async summarize() {
    return null; // Demo mode has no AI key; the app shows the words as spoken.
  },
};
