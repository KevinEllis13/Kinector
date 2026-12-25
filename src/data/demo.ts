// Demo mode: the whole app runs in the browser with sample data, saved on this device.
// Used when no Supabase project is connected, so anyone can try Kinector without accounts.
import { TEXTS } from "../lib/plans";
import type {
  Api, AttendanceNight, CalEvent, Church, OrgType, Chat, Feature, FocusItem, Goal, GoalUpdate, PackQuestion, Task, ChatKind, ChatMessage, Checkin, Consent, Contact, Group, Me, Member, Pack, PackInput, Problem, ProblemDetail, ProblemReply, Role, SentText,
  SmsList, Student, TextLine, TextThread, TextUsage, Win,
  AccessRequest, HelpReply, HelpRequest, OwnerTeam, Report,
} from "./types";
import { addDays, COLORS, isEmail, localDate, mondayOf, nextWeekday } from "../lib/format";
import { divisionOf, groupTextBody, nextSendTime, segments } from "../lib/texting";
import { listsFor } from "../lib/words";

interface DemoState {
  version: number;
  meId: string | null;
  groups: Group[];
  orgType?: OrgType;
  members: Member[];
  checkins: Checkin[];
  problems: (Problem & { replies: ProblemReply[] })[];
  wins: (Omit<Win, "cheers" | "cheeredByMe"> & { cheers: string[]; extra: number })[];
  packs: (PackInput & { id: string })[];
  progress: { packId: string; memberId: string; opened: boolean; watched: boolean; read: boolean }[];
  students: Student[];
  attendance: AttendanceNight[];
  contacts: Record<string, Omit<Contact, "studentId" | "name" | "grade">>;
  consent: Record<string, Consent>;
  texts: (SentText & { phones: string[] })[];
  inbound: { id: string; phone: string; body: string; at: string; read: boolean }[];
  chats: { id: string; kind: ChatKind; name: string; groupId: string | null; pair: string[] | null }[];
  chatMessages: (ChatMessage & { chatId: string })[];
  chatReads: Record<string, string>; // `${chatId}:${memberId}` -> ISO
  tasks: Task[];
  events: CalEvent[];
  goals: Goal[];
  goalUpdates: Record<string, GoalUpdate[]>;
  focus: Record<string, FocusItem[]>; // by week_of (Monday)
  questions: PackQuestion[];
  features?: Partial<Record<Feature, boolean>>;
  help: HelpRequest[];
  helpReplies: Record<string, HelpReply[]>;
  teams: OwnerTeam[];
  requests: AccessRequest[];
  reports?: (Report & { item: string })[];
  blocks?: Record<string, string[]>; // member id -> who they blocked
}

const KEY = "kinector-demo-v10";
const VERSION = 10;
const DEMO_ORGS: Record<OrgType, { name: string; ministry: string }> = {
  church: { name: "Hope Valley Church", ministry: "Student Ministries" },
  school: { name: "Lincoln High School", ministry: "Student Life" },
  sports: { name: "Lakeside Tigers", ministry: "Basketball" },
  nonprofit: { name: "Eastside Food Bank", ministry: "Volunteer Team" },
  business: { name: "Northwind Co.", ministry: "Customer Success" },
  other: { name: "Riverside Community Choir", ministry: "Main Team" },
};
/** The demo can preview how the app reads for other kinds of teams (same sample people). */
const church = (): Church => ({ id: "demo-church", ...DEMO_ORGS[state.orgType ?? "church"], type: state.orgType ?? "church", features: state.features ?? {}, plan: "growth", founding: true });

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
    id: mid, name, role, title, groupId, phone, servingSince: since, availability: "Every Wednesday", joined: true, canSeeContacts: false,
    color: "",
  });
  const members = [
    m("kev", "Kevin Ellis", "admin", "Student Ministries Pastor", null, "15550000000", null),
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
    ck("tyl", 34, "Kevin Ellis", "Phone call", "Tyler is tired; new baby at home. Wants a co-leader for spring.", "Find a co-leader for 11th grade guys"),
    ck("oli", 52, "Rachel Nguyen", "Lunch", "Olivia is doing well, wants more training on handling anxiety conversations.", "Send anxiety training video"),
    ck("han", 27, "Kevin Ellis", "After Wednesday night", "First semester going well. Asked for help with quiet girls who don't open up."),
    ck("jas", 6, "Rachel Nguyen", "Text check-in", "Excited about retreat; will drive 4 girls."),
    ck("der", 19, "Sam Carter", "Breakfast", "Seniors are stressed about college apps. Derek wants to do a senior night in February.", "Put senior night on the calendar"),
    ck("sam", 9, "Kevin Ellis", "Coordinator 1:1", "Sam is ready to take on onboarding new guy leaders."),
    ck("rach", 41, "Kevin Ellis", "Coordinator 1:1", "Rachel stretched thin with two kids in sports.", "Ask about sharing load with Jasmine"),
  ];

  const pr = (p: Partial<Problem> & { replies?: ProblemReply[] }) => ({
    id: id("pr"), fromMemberId: "", title: "", what: "", who: "", help: "", urgency: "Normal" as const,
    status: "New" as const, ownerMemberId: null, transcript: "", createdAt: ago(0), replyCount: 0, replies: [], photos: [] as string[], ...p,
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
    { id: id("w"), byMemberId: "jas", createdAt: ago(0, 2), body: "Two of my 10th grade girls asked if they could start reading the Bible together during the week. They're texting each other a chapter a day!", cheers: [], extra: 12, photos: [] },
    { id: id("w"), byMemberId: "mar", createdAt: ago(1), body: "Noah brought his neighbor Eli for the first time, and Eli asked if he could come back next week.", cheers: [], extra: 9, photos: [] },
    { id: id("w"), byMemberId: "der", createdAt: ago(3), body: "One of my seniors got into his dream school and texted our group first to pray with him. 🙌", cheers: [], extra: 15, photos: [] },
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

  // ---- Middle School students (no small group leaders yet) and family phone numbers
  const ms: [string, string, string][] = [
    ["Leo Martin", "6", "msb"], ["Jack Rivera", "7", "msb"], ["Henry Cole", "8", "msb"], ["Wyatt Ford", "7", "msb"], ["Asher Reed", "8", "msb"],
    ["Emily Shaw", "6", "msg"], ["Addie Lane", "7", "msg"], ["Stella Moore", "8", "msg"], ["Lucy Grant", "7", "msg"], ["Hazel Price", "6", "msg"],
  ];
  ms.forEach(([name, grade, g], i) => students.push({ id: `st-ms-${i}`, name, grade, leaderMemberId: null, groupId: g }));
  const contacts: DemoState["contacts"] = {};
  const consent: DemoState["consent"] = {};
  students.forEach((st, i) => {
    const last = st.name.split(" ")[1];
    const parentFirst = ["Karen", "Mike", "Lisa", "David", "Angela", "Chris", "Rosa", "James", "Tasha", "Brian"][i % 10];
    const studentPhone = i % 6 === 5 ? "" : `1555${String(7000000 + i * 37).padStart(7, "0")}`; // a few students have no phone
    const parentPhone = `1555${String(8000000 + i * 41).padStart(7, "0")}`;
    contacts[st.id] = { studentPhone, parentName: `${parentFirst} ${last}`, parentPhone, parent2Name: "", parent2Phone: "",
      parentEmail: i % 4 === 3 ? "" : `${parentFirst}.${last}@example.com`.toLowerCase(), parent2Email: "" };
    if (studentPhone && i % 9 !== 4) consent[studentPhone] = "yes";
    if (i % 11 !== 7) consent[parentPhone] = "yes";
  });
  const ava = students.find((x) => x.name === "Ava Thompson")!;
  consent[contacts[ava.id].parentPhone] = "stopped";
  const jakeParent = contacts["st-mar-0"].parentPhone;
  const ethan = contacts["st-mar-1"].studentPhone;

  const texts: DemoState["texts"] = [];
  const sent = (days: number, hour: number, body: string, lists: SmsList[], extra: Partial<SentText> = {}) => {
    const at = new Date(Date.now() - days * 864e5);
    at.setHours(hour, 0, 0, 0);
    const phones = audience(students, groups, contacts, consent, lists).filter((a) => a.ok).map((a) => a.phone);
    texts.push({
      id: id("tx"), body, lists, toPhone: null, sendAt: at.toISOString(), status: "sent", recipients: phones.length,
      delivered: Math.max(0, phones.length - 1), failed: phones.length ? 1 : 0, sentByMemberId: "kev", phones, ...extra,
    });
  };
  sent(2, 17, "Winter Retreat sign-ups close Friday. Sign up at the church office or on the website. Questions? Reply here.", ["hs_parents"]);
  sent(8, 16, "Christmas party next Wednesday! Bring a friend and a white elephant gift under $10.", ["hs_students", "ms_students"]);
  const inbound: DemoState["inbound"] = [
    { id: id("in"), phone: jakeParent, body: "Thanks! Does Jake need spending money for the retreat, or are meals covered?", at: ago(1, 2), read: false },
    { id: id("in"), phone: ethan, body: "can i bring my cousin wednesday? hes visiting", at: ago(0, 3), read: false },
  ];

  // ---- Team chats
  const chats: DemoState["chats"] = [
    { id: "ch-all", kind: "all", name: "Everyone", groupId: null, pair: null },
    { id: "ch-ann", kind: "announcements", name: "Announcements", groupId: null, pair: null },
    { id: "ch-coord", kind: "coordinators", name: "Coordinators", groupId: null, pair: null },
    ...groups.map((g) => ({ id: `ch-${g.id}`, kind: "group" as const, name: g.name, groupId: g.id, pair: null })),
    { id: "ch-dm-kev-sam", kind: "direct", name: "", groupId: null, pair: ["kev", "sam"] },
  ];
  const cm = (chatId: string, by: string, body: string, days: number, hours = 0) => ({ id: id("cm"), chatId, byMemberId: by, body, createdAt: ago(days, hours) });
  const chatMessages = [
    cm("ch-ann", "kev", "Winter Retreat is Jan 15–17. Leaders, please let me know by Sunday if you can drive.", 2, 4),
    cm("ch-all", "kev", "Great night, everyone! 77 students and 6 first-time guests. 🙌", 1, 6),
    cm("ch-all", "jas", "Can someone grab extra chairs for the HS room next week?", 0, 5),
    cm("ch-all", "der", "I've got it.", 0, 4),
    cm("ch-hsb", "sam", "Guys, I'll sit in with Marcus's group next week. Holler if you want me in yours after that.", 1, 3),
    cm("ch-hsb", "mar", "Thanks Sam!", 1, 2),
    cm("ch-hsb", "tyl", "Running 10 minutes late tonight, can someone open the room?", 0, 1),
    cm("ch-hsg", "rach", "Girls leaders: prayer night Thursday at 7 at my house.", 2),
    cm("ch-hsg", "oli", "I'll bring snacks!", 2),
    cm("ch-coord", "kev", "Coordinator meeting moved to Monday at 6.", 3),
    cm("ch-coord", "rach", "Works for me.", 3),
    cm("ch-dm-kev-sam", "sam", "Can we talk about onboarding two new guy leaders this week?", 0, 6),
  ];
  const chatReads: DemoState["chatReads"] = {};
  for (const c of chats) for (const mem of members) chatReads[`${c.id}:${mem.id}`] = ago(1);

  // ---- Tasks, calendar, goals
  const tk = (title: string, who: string, due: number, done = false, by = "kev"): Task =>
    ({ id: id("tk"), title, assigneeMemberId: who, dueDate: addDays(today, due), done, createdBy: by });
  const tasks = [
    tk("Send retreat permission forms to parents", "han", 1, false, "rach"),
    tk("Watch \"Leading through hard questions\" video", "mar", 5, false, "sam"),
    tk("Text every guy who missed last week", "mar", 2, true, "sam"),
    tk("Find a co-leader for 11th grade guys", "sam", 28),
    tk("Book bus for winter retreat", "kev", 4),
    tk("Bring snacks for Christmas party", "mar", 6, false, "sam"),
    tk("Plan senior night", "der", 40, false, "sam"),
  ];
  const ev = (title: string, startsOn: string, timeLabel: string, place: string, serving: string, endsOn: string | null = null, going: string[] = []): CalEvent =>
    ({ id: id("ev"), title, startsOn, endsOn, timeLabel, place, serving, notes: "", going, notGoing: [] });
  const y = new Date().getFullYear();
  const next = (m: number, d: number) => { // the next time this month/day comes around
    const t = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return t >= today ? t : `${y + 1}-${t.slice(5)}`;
  };
  const events = [
    ev("Christmas bonfire outreach", addDays(today, 1), "7:00 PM", "Church field", "All leaders", null, ["jas", "mar"]),
    ev("Sunday leader huddle", nextWeekday(0), "9:00 AM", "Room 204", "All leaders"),
    ev("Wednesday Night: The gift of peace", thisWed, "6:30–8:30 PM", "HS Room", "All HS leaders", null, ["jas", "der", "mar", "tyl"]),
    ev("Christmas party + Wednesday Night", addDays(thisWed, 7), "6:30–8:30 PM", "HS Room", "All HS leaders", null, ["jas", "der", "oli", "sam"]),
    ev("No Wednesday Night (Christmas break)", addDays(thisWed, 14), "", "", ""),
    ev("Leader training night", next(1, 6), "6:00–7:00 PM", "Room 204", "All leaders", null, ["rach"]),
    ev("Winter Retreat", next(1, 15), "Fri–Sun", "Pine Lake Camp", "12 leaders needed", next(1, 17), ["der", "jas", "sam"]),
    ev("Senior night", next(2, 12), "7:00 PM", "Fellowship Hall", "Derek, Sam"),
    ev("Spring break serve trip", next(3, 20), "", "Gulf Coast", "8 leaders", next(3, 25)),
    ev("Senior send-off", next(5, 20), "7:00 PM", "Fellowship Hall", "All leaders"),
    ev("Summer camp", next(6, 22), "", "Camp Wildwood", "16 leaders", next(6, 26)),
    ev("Fall kickoff", next(8, 12), "6:30 PM", "HS Room", "All leaders"),
    ev("Fall bonfire outreach", next(10, 30), "7:00 PM", "Church field", "All leaders"),
  ];
  const yearEnd = `${new Date().getFullYear()}-12-31`;
  const goal = (title: string, current: number, target: number, unit: string, category: string, why: string, due: string | null = yearEnd): Goal =>
    ({ id: id("gl"), title, current, target, unit, category, why, due });
  const goals: Goal[] = [
    goal("Baptisms", 9, 25, "students", "Faith steps", "Celebrate students going public with their faith."),
    goal("First-time salvations", 14, 40, "students", "Faith steps", "Every student hears the gospel and gets a chance to respond."),
    goal("Average 80 students on Wednesday nights", 77, 80, "students", "Reach", "More students in the room means more students hear about Jesus."),
    goal("Students in a small group", 52, 70, "students", "Growth", "Real growth happens in smaller circles."),
    goal("Add 10 new leaders this year", 4, 10, "leaders", "Leaders", "Keep groups small enough that every student is known."),
    goal("40 students at winter retreat", 31, 40, "signed up", "Events", "Retreat is where a lot of students take their next step.", null),
  ];
  const kevName = members.find((x) => x.role === "admin")?.name ?? "";
  const goalUpdates: Record<string, GoalUpdate[]> = {
    [goals[0].id]: [
      { id: id("gu"), amount: 3, note: "Baptism Sunday, three HS students", by: kevName, at: ago(12) },
      { id: id("gu"), amount: 6, note: "Summer camp lake baptisms", by: kevName, at: ago(150) },
    ],
    [goals[1].id]: [{ id: id("gu"), amount: 2, note: "Two students prayed after Wednesday night", by: kevName, at: ago(4) }],
  };

  return {
    tasks, events, goals, goalUpdates,
    focus: { [mondayOf(today)]: [
      { id: id("fx"), body: "Every leader invites one student to the Christmas bonfire" },
      { id: id("fx"), body: "Follow up with any student who missed two weeks" },
      { id: id("fx"), body: "Winter retreat forms due Sunday" },
    ] },
    questions: [
      { id: id("pq"), packId: "pk-3", packTitle: "The gift of peace", memberId: "der", body: "What do I say if a student says they don't feel any peace from God right now?", answered: false, at: ago(0, 5) },
      { id: id("pq"), packId: "pk-2", packTitle: "The gift of hope", memberId: "jas", body: "Can we do the paper star activity with the whole room instead of small groups?", answered: true, at: ago(8) },
    ],
    help: [
      { id: "hq-1", memberId: "pat-x", askerName: "Pat Rivera", teamName: "Lakeside Tigers", body: "How do I add my assistant coaches? I only see my own name on Leaders.", status: "open", createdAt: ago(0, 3), updatedAt: ago(0, 3) },
      { id: "hq-2", memberId: "kev", askerName: kevName, teamName: "Hope Valley Church", body: "Can parents get the weekly pack too?", status: "answered", createdAt: ago(2), updatedAt: ago(1) },
    ],
    helpReplies: { "hq-2": [{ id: id("hr"), fromOwner: true, name: "Kinector", body: "Not yet: packs go to leaders. Group texts to parents work today on the Growth plan.", createdAt: ago(1) }] },
    teams: [
      { id: "tm-1", name: "Grace Fellowship", type: "church", status: "pending", plan: "free", founding: false, createdAt: ago(0, 2), adminName: "Maria Lopez", adminPhone: "15125550142", people: 1 },
      { id: "tm-2", name: "Lakeside Tigers", type: "sports", status: "approved", plan: "starter", founding: true, createdAt: ago(3), adminName: "Pat Rivera", adminPhone: "15125550177", people: 14 },
      { id: "demo-church", name: "Hope Valley Church", type: "church", status: "approved", plan: "growth", founding: true, createdAt: ago(30), adminName: kevName, adminPhone: "15550000000", people: 12 },
    ],
    requests: [
      { id: "rq-1", name: "Jordan Hayes", team: "Cornerstone Youth", teamType: "Church or ministry", size: "11–40", email: "jordan@example.com", phone: "", notes: "We use GroupMe now and hate it.", status: "new", createdAt: ago(0, 1) },
      { id: "rq-2", name: "Dana Wu", team: "Eastside Robotics", teamType: "School", size: "Up to 10", email: "dana@example.com", phone: "5125550199", notes: "", status: "contacted", createdAt: ago(2) },
    ],
    version: VERSION, meId: null, groups, members, checkins, problems, wins, packs, progress, students, attendance, contacts, consent, texts, inbound,
    chats, chatMessages, chatReads,
  };
}

/** Everyone on the chosen lists, once per phone number (same rule as the database). */
function audience(students: Student[], groups: Group[], contacts: DemoState["contacts"], consent: DemoState["consent"], lists: SmsList[]) {
  const seen = new Map<string, { phone: string; list: SmsList; ok: boolean; optedOut: boolean }>();
  for (const st of students) {
    const c = contacts[st.id];
    const div = divisionOf(st.grade, groups.find((g) => g.id === st.groupId)?.division);
    if (!c) continue;
    const add = (phone: string, who: "students" | "parents") => {
      const own = div ? (`${div}_${who}` as SmsList) : null;
      const list = own && lists.includes(own) ? own : lists.includes(`all_${who}`) ? (`all_${who}` as SmsList) : null;
      if (!phone || !list || seen.has(phone)) return;
      seen.set(phone, { phone, list, ok: consent[phone] === "yes", optedOut: consent[phone] === "stopped" });
    };
    add(c.studentPhone, "students");
    add(c.parentPhone, "parents");
    add(c.parent2Phone, "parents");
  }
  return [...seen.values()];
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
const ownerOnly = () => {
  if (me().role !== "admin") throw new Error("Only Kinector's owner can do that.");
};
const adminOnly = () => {
  if (me().role !== "admin") throw new Error("Only the main admin sets goals.");
};
const staffOnly = () => {
  if (!["admin", "staff"].includes(me().role)) throw new Error("Only staff can see texts and family phone numbers.");
};
const canSeeNotes = (viewer: Member, target: Member) =>
  viewer.role === "admin" || viewer.role === "staff" ||
  (viewer.role === "coordinator" && target.role === "leader" && target.groupId !== null && target.groupId === viewer.groupId);

const canSeeChat = (viewer: Member, c: DemoState["chats"][number]) =>
  c.kind === "all" || c.kind === "announcements" ||
  (c.kind === "coordinators" && viewer.role !== "leader") ||
  (c.kind === "group" && (viewer.role === "admin" || viewer.role === "staff" || viewer.groupId === c.groupId)) ||
  (c.kind === "direct" && !!c.pair?.includes(viewer.id));

const demoPhotos = new Map<string, string>();

function demoTextUsage(): TextUsage {
  const month = new Date().toISOString().slice(0, 7);
  const used = state.texts
    .filter((t) => ["scheduled", "sending", "sent"].includes(t.status) && t.sendAt.slice(0, 7) === month)
    .reduce((a, t) => a + (t.texts ?? t.recipients), 0);
  return { used, allowance: TEXTS[church().plan ?? "free"] };
}
/** Demo photos are kept on this device as data links. */
async function keepPhoto(kind: string, photo: Blob): Promise<string> {
  const path = `demo/${kind}/${id("ph")}.jpg`;
  const url = await new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.readAsDataURL(photo);
  });
  demoPhotos.set(path, url);
  try {
    localStorage.setItem(`kinector-photo:${path}`, url);
  } catch {
    /* storage full: keep it for this visit only */
  }
  return path;
}

const DEMO_ROLE: Record<"staff" | "coordinator" | "leader", string> = { staff: "kev", coordinator: "sam", leader: "mar" };

export function setDemoOrgType(t: OrgType) {
  state.orgType = t;
  save();
}

export function resetDemo() {
  localStorage.removeItem(KEY);
  state = seed();
}

export const demoApi: Api = {
  mode: "demo",

  async currentUser() {
    if (!state.meId) return null;
    return wait<Me>({ member: me(), church: church(), isOwner: me().role === "admin" });
  },
  async sendCode(to) {
    if (isEmail(to)) { await wait(null); return; }
    if (to.replace(/\D/g, "").length < 10) throw new Error("Enter a 10-digit mobile number.");
    await wait(null);
  },
  async verifyCode(_phone, code) {
    if (!/^\d{6,10}$/.test(code)) throw new Error("Enter the 6-digit code.");
    return wait({ kind: "pick-role" as const });
  },
  async demoSignInAs(role) {
    state.meId = DEMO_ROLE[role];
    save();
    return wait<Me>({ member: me(), church: church(), isOwner: me().role === "admin" });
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
  async saveGroup(g, gid) {
    if (me().role !== "admin") throw new Error("Only the admin can change groups.");
    const existing = gid ? state.groups.find((x) => x.id === gid) : undefined;
    if (existing) Object.assign(existing, g);
    else state.groups.push({ id: id("g"), ...g });
    save();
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
    if (inv.phone && state.members.some((m) => m.phone === inv.phone)) throw new Error("Someone with that number is already on the team.");
    const email = inv.email?.trim().toLowerCase() ?? "";
    if (email && state.members.some((m) => m.email?.toLowerCase() === email)) throw new Error("Someone with that email is already on the team.");
    const m: Member = {
      id: id("m"), name: inv.name, phone: inv.phone, email, role: inv.role, title: inv.title, groupId: inv.groupId,
      color: COLORS[state.members.length % COLORS.length], availability: "", servingSince: null, joined: false, canSeeContacts: false,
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
    const p = { id: id("pr"), fromMemberId: me().id, status: "New" as const, ownerMemberId: null, createdAt: new Date().toISOString(), replyCount: 0, replies: [], ...input, photos: input.photos ?? [] };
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

  async removeMember(memberId) {
    staffOnly();
    state.members = state.members.filter((m) => m.id !== memberId);
    save();
  },
  async makeAdmin(memberId) {
    adminOnly();
    const m = state.members.find((x) => x.id === memberId);
    if (m) m.role = "admin";
    save();
  },
  async report({ kind, item, reason }) {
    const post = kind === "chat" ? state.chatMessages.find((m) => m.id === item) : kind === "win" ? state.wins.find((w) => w.id === item)
      : state.problems.flatMap((p) => p.replies).find((r) => r.id === item);
    if (!post) throw new Error("That post isn't here anymore.");
    (state.reports ??= []).unshift({
      id: id("rep"), churchId: church().id, item, kind, reason, excerpt: post.body, status: "open", teamName: church().name,
      aboutName: state.members.find((m) => m.id === post.byMemberId)?.name ?? "", createdAt: new Date().toISOString(),
    });
    save();
    await wait(null);
  },
  async listReports() {
    staffOnly();
    return wait((state.reports ?? []).map(({ item: _i, ...r }) => r));
  },
  async resolveReport(rid, remove) {
    staffOnly();
    const r = state.reports?.find((x) => x.id === rid);
    if (!r) return;
    if (remove) {
      state.chatMessages = state.chatMessages.filter((m) => m.id !== r.item);
      state.wins = state.wins.filter((w) => w.id !== r.item);
      for (const p of state.problems) p.replies = p.replies.filter((x) => x.id !== r.item);
    }
    r.status = remove ? "removed" : "kept";
    save();
  },
  async listBlocks() {
    return wait(state.blocks?.[me().id] ?? []);
  },
  async setBlock(memberId, on) {
    const mine = ((state.blocks ??= {})[me().id] ??= []).filter((x) => x !== memberId);
    state.blocks[me().id] = on ? [...mine, memberId] : mine;
    save();
  },
  async deleteMessage(mid) {
    state.chatMessages = state.chatMessages.filter((m) => m.id !== mid);
    save();
  },
  async deleteWin(wid) {
    state.wins = state.wins.filter((w) => w.id !== wid);
    save();
  },
  async teamsOnlyIRun() {
    const m = me();
    const alone = m.role === "admin" && !state.members.some((x) => x.role === "admin" && x.id !== m.id);
    return wait(alone ? [{ id: church().id, name: church().name, people: state.members.length, paid: false }] : []);
  },
  async deleteAccount() {
    state = seed(); // the demo just starts over
    save();
  },
  async savePhone() {},

  async listWins() {
    const mid = state.meId;
    return wait<Win[]>(
      state.wins
        .map(({ cheers, extra, ...w }) => ({ ...w, cheers: cheers.length + extra, cheeredByMe: !!mid && cheers.includes(mid) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  },
  async postWin(body, photos = []) {
    state.wins.push({ id: id("w"), byMemberId: me().id, body, createdAt: new Date().toISOString(), cheers: [], extra: 0, photos });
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

  async textingReady() {
    return wait({ ready: true, number: "15555550110" });
  },
  async smsLists() {
    staffOnly();
    return wait(listsFor(church().type).map((list) => {
      const a = audience(state.students, state.groups, state.contacts, state.consent, [list]);
      return { list, total: a.length, ready: a.filter((x) => x.ok).length, optedOut: a.filter((x) => x.optedOut).length };
    }));
  },
  async listContacts() {
    const viewer = me();
    const blank = { studentPhone: "", parentName: "", parentPhone: "", parent2Name: "", parent2Phone: "", parentEmail: "", parent2Email: "" };
    const visible = state.students.filter((st) =>
      viewer.role === "admin" || viewer.role === "staff" ||
      (viewer.role === "coordinator" && viewer.groupId !== null && st.groupId === viewer.groupId && !!state.contacts[st.id]) ||
      (viewer.role === "leader" && viewer.canSeeContacts && st.leaderMemberId === viewer.id && !!state.contacts[st.id]));
    return wait(visible.map((st) => ({ studentId: st.id, name: st.name, grade: st.grade, ...blank, ...state.contacts[st.id] }))
      .sort((a, b) => a.name.localeCompare(b.name)));
  },
  async setContactAccess(memberId, on) {
    staffOnly();
    const m = state.members.find((x) => x.id === memberId);
    if (m) m.canSeeContacts = on;
    save();
  },
  async consents() {
    if (!["admin", "staff"].includes(me().role)) return wait({});
    return wait(state.consent);
  },
  async saveContact({ studentId, name, grade, ...c }) {
    staffOnly();
    const st = state.students.find((x) => x.id === studentId);
    if (!st) throw new Error("Student not found.");
    Object.assign(st, { name, grade });
    state.contacts[studentId] = c;
    save();
  },
  async setConsent(phone, yes) {
    staffOnly();
    if (state.consent[phone] === "stopped" && yes) throw new Error("This number texted STOP. Only they can turn texts back on, by texting START.");
    state.consent[phone] = yes ? "yes" : "no";
    save();
  },
  async importContacts(rows, haveConsent) {
    staffOnly();
    let added = 0;
    let updated = 0;
    for (const r of rows) {
      let st = state.students.find((x) => x.name.toLowerCase() === r.name.trim().toLowerCase());
      if (st) updated++;
      else {
        st = { id: id("st"), name: r.name.trim(), grade: r.grade, leaderMemberId: null, groupId: null };
        state.students.push(st);
        added++;
      }
      const old = state.contacts[st.id] ?? { studentPhone: "", parentName: "", parentPhone: "", parent2Name: "", parent2Phone: "" };
      state.contacts[st.id] = { ...old, studentPhone: r.studentPhone || old.studentPhone, parentName: r.parentName || old.parentName, parentPhone: r.parentPhone || old.parentPhone };
      if (haveConsent) for (const p of [r.studentPhone, r.parentPhone]) if (p && !state.consent[p]) state.consent[p] = "yes";
    }
    save();
    return wait({ added, updated });
  },
  async pushKey() {
    throw new Error("Phone notifications work in the real app, not the demo.");
  },
  async savePush() {},
  async removePush() {},
  async testPush() {
    return 0;
  },
  async textUsage() {
    return wait(demoTextUsage());
  },
  async sendText({ body, lists, sendAt }) {
    staffOnly();
    if (!body.trim() || !lists.length) throw new Error("Write a message and pick who it goes to.");
    const asked = sendAt ? new Date(sendAt) : new Date();
    const at = nextSendTime(asked);
    const due = at.getTime() <= Date.now() + 30_000;
    const phones = audience(state.students, state.groups, state.contacts, state.consent, lists).filter((a) => a.ok).map((a) => a.phone);
    const need = phones.length * segments(groupTextBody(church().name, body));
    const { used, allowance } = demoTextUsage();
    if (need > allowance - used) throw new Error(`This needs ${need} texts, but your plan has ${Math.max(0, allowance - used)} left this month.`);
    state.texts.push({ texts: need,
      id: id("tx"), body: body.trim(), lists, toPhone: null, sendAt: at.toISOString(), status: due ? "sent" : "scheduled",
      recipients: due ? phones.length : 0, delivered: due ? phones.length : 0, failed: 0, sentByMemberId: me().id, phones: due ? phones : [],
    });
    save();
    return wait({ sendAt: at.toISOString(), delayed: at.getTime() !== asked.getTime(), recipients: phones.length });
  },
  async textPerson(phone, body) {
    staffOnly();
    if (state.consent[phone] === "stopped") throw new Error("This number texted STOP, so it can't get texts until they text START.");
    state.texts.push({
      id: id("tx"), body: body.trim(), lists: [], toPhone: phone, sendAt: new Date().toISOString(), status: "sent",
      recipients: 1, delivered: 1, failed: 0, sentByMemberId: me().id, phones: [phone],
    });
    save();
  },
  async cancelText(tid) {
    staffOnly();
    const t = state.texts.find((x) => x.id === tid && x.status === "scheduled");
    if (t) t.status = "canceled";
    save();
  },
  async listSentTexts() {
    staffOnly();
    return wait(state.texts.filter((t) => !t.toPhone).map(({ phones: _p, ...t }) => t).sort((a, b) => b.sendAt.localeCompare(a.sendAt)));
  },
  async listTextThreads() {
    staffOnly();
    const threads = new Map<string, TextThread>();
    for (const m of [...state.inbound].sort((a, b) => b.at.localeCompare(a.at))) {
      const t = threads.get(m.phone) ?? { phone: m.phone, lastBody: m.body, lastAt: m.at, lastFromThem: true, unread: 0 };
      if (!m.read) t.unread++;
      threads.set(m.phone, t);
    }
    for (const x of state.texts) {
      const t = x.toPhone ? threads.get(x.toPhone) : undefined;
      if (t && x.sendAt > t.lastAt) Object.assign(t, { lastBody: x.body, lastAt: x.sendAt, lastFromThem: false });
    }
    return wait([...threads.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt)));
  },
  async getTextThread(phone) {
    staffOnly();
    const lines: TextLine[] = [
      ...state.inbound.filter((m) => m.phone === phone).map((m) => ({ id: m.id, fromThem: true, body: m.body, at: m.at })),
      ...state.texts.filter((x) => x.status === "sent" && x.phones.includes(phone)).map((x) => ({ id: x.id, fromThem: false, body: x.body, at: x.sendAt, status: "delivered" })),
    ];
    return wait(lines.sort((a, b) => a.at.localeCompare(b.at)));
  },
  async markThreadRead(phone) {
    staffOnly();
    state.inbound.forEach((m) => { if (m.phone === phone) m.read = true; });
    save();
  },

  async listTasks() {
    const viewer = me();
    const staff = viewer.role === "admin" || viewer.role === "staff";
    const inMyGroup = (mid: string | null) => !!mid && state.members.find((x) => x.id === mid)?.groupId === viewer.groupId && viewer.groupId !== null;
    return wait(state.tasks.filter((t) => staff || t.assigneeMemberId === viewer.id ||
      (viewer.role === "coordinator" && (t.createdBy === viewer.id || inMyGroup(t.assigneeMemberId)))));
  },
  async saveTask(input, tid) {
    const viewer = me();
    if (!isOversight(viewer.role)) throw new Error("Ask your coordinator to add tasks.");
    const t = tid ? state.tasks.find((x) => x.id === tid) : undefined;
    if (t) Object.assign(t, input);
    else state.tasks.push({ id: id("tk"), ...input, done: false, createdBy: viewer.id });
    save();
  },
  async setTaskDone(tid, done) {
    const t = state.tasks.find((x) => x.id === tid);
    if (t) t.done = done;
    save();
  },
  async deleteTask(tid) {
    if (!isOversight(me().role)) throw new Error("Only coordinators and staff remove tasks.");
    state.tasks = state.tasks.filter((x) => x.id !== tid);
    save();
  },
  async listEvents() {
    return wait([...state.events].sort((a, b) => a.startsOn.localeCompare(b.startsOn)));
  },
  async saveEvent(input, eid) {
    if (!isOversight(me().role)) throw new Error("Only coordinators and staff add events.");
    const e = eid ? state.events.find((x) => x.id === eid) : undefined;
    if (e) Object.assign(e, input);
    else state.events.push({ id: id("ev"), ...input, going: [], notGoing: [] });
    save();
  },
  async deleteEvent(eid) {
    if (!isOversight(me().role)) throw new Error("Only coordinators and staff remove events.");
    state.events = state.events.filter((x) => x.id !== eid);
    save();
  },
  async rsvp(eventId, going) {
    const mid = me().id;
    const e = state.events.find((x) => x.id === eventId);
    if (!e) return;
    e.going = e.going.filter((x) => x !== mid);
    e.notGoing = e.notGoing.filter((x) => x !== mid);
    if (going === true) e.going.push(mid);
    if (going === false) e.notGoing.push(mid);
    save();
  },
  async listGoals() {
    return wait(state.goals);
  },
  async saveGoal(input, gid) {
    adminOnly();
    const g = gid ? state.goals.find((x) => x.id === gid) : undefined;
    if (g) Object.assign(g, input);
    else state.goals.push({ id: id("gl"), ...input });
    save();
  },
  async deleteGoal(gid) {
    adminOnly();
    state.goals = state.goals.filter((x) => x.id !== gid);
    save();
  },
  async saveFeatures(features) {
    if (me().role !== "admin") throw new Error("Only the main admin changes settings.");
    state.features = features;
    save();
  },
  async listFocus(weekOf) {
    return wait(state.focus[weekOf] ?? []);
  },
  async saveFocus(weekOf, items) {
    if (!["admin", "staff"].includes(me().role)) throw new Error("Only staff set the week's focus.");
    state.focus[weekOf] = items.map((body) => ({ id: id("fx"), body }));
    save();
  },
  async askQuestion(packId, body) {
    const p = state.packs.find((x) => x.id === packId);
    if (!p) throw new Error("Pack not found");
    state.questions.unshift({ id: id("pq"), packId, packTitle: p.title, memberId: me().id, body, answered: false, at: new Date().toISOString() });
    save();
  },
  async listQuestions() {
    const viewer = me();
    const staff = viewer.role === "admin" || viewer.role === "staff";
    return wait(state.questions.filter((q) => staff || q.memberId === viewer.id));
  },
  async markAnswered(qid, answered) {
    if (!["admin", "staff"].includes(me().role)) throw new Error("Only staff mark questions answered.");
    const q = state.questions.find((x) => x.id === qid);
    if (q) q.answered = answered;
    save();
  },
  async goalUpdates(gid) {
    return wait(state.goalUpdates[gid] ?? []);
  },
  async logGoal(gid, amount, note) {
    if (me().role === "leader") throw new Error("Only staff and coordinators log progress.");
    const g = state.goals.find((x) => x.id === gid);
    if (!g || !amount) throw new Error("Goal not found");
    g.current = Math.max(0, g.current + amount);
    (state.goalUpdates[gid] ??= []).unshift({ id: id("gu"), amount, note, by: me().name, at: new Date().toISOString() });
    save();
  },

  async listChats() {
    const viewer = me();
    const list = state.chats.filter((c) => canSeeChat(viewer, c)).map((c): Chat => {
      const msgs = state.chatMessages.filter((m) => m.chatId === c.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const last = msgs[msgs.length - 1];
      const readAt = state.chatReads[`${c.id}:${viewer.id}`] ?? "";
      const other = c.pair ? c.pair.find((x) => x !== viewer.id) ?? null : null;
      return {
        id: c.id, kind: c.kind, name: other ? state.members.find((x) => x.id === other)?.name ?? "Someone" : c.name, otherMemberId: other,
        lastBody: last?.body ?? "", lastAt: last?.createdAt ?? null, lastByMemberId: last?.byMemberId ?? null,
        unread: msgs.filter((m) => m.byMemberId !== viewer.id && m.createdAt > readAt).length,
        canPost: c.kind !== "announcements" || viewer.role === "admin" || viewer.role === "staff",
      };
    });
    return wait(list);
  },
  async chatMessages(chatId) {
    const c = state.chats.find((x) => x.id === chatId);
    if (!c || !canSeeChat(me(), c)) return wait([]);
    return wait(state.chatMessages.filter((m) => m.chatId === chatId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(({ chatId: _c, ...m }) => m));
  },
  async sendChat(chatId, body) {
    const viewer = me();
    const c = state.chats.find((x) => x.id === chatId);
    if (!c || !canSeeChat(viewer, c)) throw new Error("Chat not found.");
    if (c.kind === "announcements" && !["admin", "staff"].includes(viewer.role)) throw new Error("Only staff post announcements.");
    state.chatMessages.push({ id: id("cm"), chatId, byMemberId: viewer.id, body, createdAt: new Date().toISOString() });
    state.chatReads[`${chatId}:${viewer.id}`] = new Date().toISOString();
    save();
  },
  async markChatRead(chatId) {
    state.chatReads[`${chatId}:${me().id}`] = new Date().toISOString();
    save();
  },
  async openDirectChat(memberId) {
    const viewer = me();
    if (memberId === viewer.id || !state.members.some((x) => x.id === memberId)) throw new Error("You can only message people on your team.");
    let c = state.chats.find((x) => x.pair?.includes(viewer.id) && x.pair.includes(memberId));
    if (!c) state.chats.push((c = { id: id("ch"), kind: "direct", name: "", groupId: null, pair: [viewer.id, memberId] }));
    save();
    return wait(c.id);
  },
  onChatActivity() {
    return () => {}; // the demo refreshes on a timer instead
  },

  async setPhoto(memberId, photo) {
    const m = state.members.find((x) => x.id === memberId);
    if (!m) throw new Error("This person isn't on the team.");
    m.photo = photo ? await keepPhoto("people", photo) : null;
    save();
    return wait({ ...m });
  },
  uploadPhoto: (kind, photo) => keepPhoto(kind, photo),
  async photoUrls(paths) {
    const out: Record<string, string> = {};
    for (const p of paths) {
      const u = demoPhotos.get(p) ?? localStorage.getItem(`kinector-photo:${p}`);
      if (u) out[p] = u;
    }
    return wait(out);
  },

  async listHelp() {
    const mine = me().role === "admin" ? state.help : state.help.filter((h) => h.memberId === me().id);
    return wait([...mine].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  },
  async helpReplies(hid) {
    return wait(state.helpReplies[hid] ?? []);
  },
  async askHelp(body) {
    const m = me();
    state.help.unshift({ id: id("hq"), memberId: m.id, askerName: m.name, teamName: church().name, body, status: "open", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    save();
    await wait(null);
  },
  async replyHelp(hid, body) {
    const owner = me().role === "admin";
    (state.helpReplies[hid] ??= []).push({ id: id("hr"), fromOwner: owner, name: owner ? "Kinector" : me().name, body, createdAt: new Date().toISOString() });
    const h = state.help.find((x) => x.id === hid);
    if (h) Object.assign(h, { status: owner ? "answered" : "open", updatedAt: new Date().toISOString() });
    save();
    await wait(null);
  },
  async setHelpStatus(hid, status) {
    const h = state.help.find((x) => x.id === hid);
    if (h) h.status = status;
    save();
    await wait(null);
  },
  async startCheckout() {
    throw new Error("Paying works in the real app. This is the demo, so nothing is charged.");
  },
  async billingPortal() {
    throw new Error("Billing works in the real app. This is the demo.");
  },
  async ownerTeams() {
    ownerOnly();
    return wait([...state.teams].sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.createdAt.localeCompare(a.createdAt)));
  },
  async setTeam(tid, patch) {
    ownerOnly();
    const t = state.teams.find((x) => x.id === tid);
    if (t) Object.assign(t, patch);
    save();
    await wait(null);
  },
  async accessRequests() {
    ownerOnly();
    return wait(state.requests);
  },
  async setRequestStatus(rid, status) {
    ownerOnly();
    const r = state.requests.find((x) => x.id === rid);
    if (r) r.status = status;
    save();
    await wait(null);
  },
  async summarize() {
    return null; // Demo mode has no AI key; the app shows the words as spoken.
  },
};
