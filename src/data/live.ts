// The real backend: Supabase (database, phone sign-in, and the AI function).
// The database's own privacy rules decide what each person can see; this file just asks.
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Api, AttendanceNight, Chat, Checkin, Consent, Contact, Group, Me, Member, Pack, PackInput, Problem, ProblemDetail, SentText, SmsListInfo, Student,
  TextLine, TextThread, Win,
  AccessRequest, DoomedTeam, HelpReply, HelpRequest, OwnerTeam, Report,
} from "./types";
import { listsFor } from "../lib/words";
import { isEmail, isStaff as isStaffRole, normalizePhone } from "../lib/format";

type Row = Record<string, any>;

const toMember = (r: Row): Member => ({
  id: r.id, name: r.name, phone: r.phone ?? "", email: r.email ?? "", role: r.role, title: r.title ?? "", groupId: r.group_id,
  color: r.color, availability: r.availability ?? "", servingSince: r.serving_since, joined: !!r.user_id,
  canSeeContacts: !!r.can_see_contacts, photo: r.photo ?? null,
});

const toProblem = (r: Row): Problem => ({
  id: r.id, fromMemberId: r.from_member_id, title: r.title, what: r.what, who: r.who, help: r.help,
  urgency: r.urgency, status: r.status, ownerMemberId: r.owner_member_id, transcript: r.transcript,
  createdAt: r.created_at, replyCount: r.problem_replies?.[0]?.count ?? 0, photos: r.photos ?? [],
});

const toPack = (r: Row, mid: string | null): Pack => {
  const pr = ((r.pack_progress ?? []) as Row[]).find((x) => x.member_id === mid);
  return {
    id: r.id, series: r.series, week: r.week, title: r.title, scripture: r.scripture, opener: r.opener,
    questions: r.questions ?? [], activity: r.activity, closing: r.closing, videoTitle: r.video_title, videoUrl: r.video_url,
    files: r.files ?? [], forDate: r.for_date, sendAt: r.send_at, audience: r.audience ?? [],
    mine: { opened: !!pr?.opened_at, watched: !!pr?.watched_at, read: !!pr?.read_at },
  };
};

const packRow = (p: PackInput) => ({
  series: p.series, week: p.week, title: p.title, scripture: p.scripture, opener: p.opener, questions: p.questions,
  activity: p.activity, closing: p.closing, video_title: p.videoTitle, video_url: p.videoUrl, files: p.files,
  for_date: p.forDate, send_at: p.sendAt, audience: p.audience,
});

const toStudent = (r: Row): Student => ({ id: r.id, name: r.name, grade: r.grade, leaderMemberId: r.leader_member_id, groupId: r.group_id });

const toContact = (r: Row): Contact => {
  const c = (Array.isArray(r.student_contacts) ? r.student_contacts[0] : r.student_contacts) ?? {};
  return {
    studentId: r.id, name: r.name, grade: r.grade, studentPhone: c.student_phone ?? "", parentName: c.parent_name ?? "",
    parentPhone: c.parent_phone ?? "", parent2Name: c.parent2_name ?? "", parent2Phone: c.parent2_phone ?? "",
    parentEmail: c.parent_email ?? "", parent2Email: c.parent2_email ?? "",
  };
};

const toSent = (r: Row): SentText => ({
  id: r.id, body: r.body, lists: r.lists ?? [], toPhone: r.to_phone, sendAt: r.send_at, status: r.status,
  recipients: r.recipients, delivered: r.delivered, failed: r.failed, sentByMemberId: r.sent_by,
});

/** Edge Functions return { error } with a helpful message; dig it out. */
async function fnError(error: unknown): Promise<Error> {
  const res = (error as { context?: Response })?.context;
  if (res && typeof res.json === "function") {
    const body = await res.clone().json().catch(() => null);
    if (body?.error) return new Error(String(body.error));
    if (body?.message) return new Error(`${body.message} (${res.status})`);
    if (res.status === 404) return new Error("That part of the server isn't set up yet (function not deployed).");
    if (res.status === 401) return new Error("The server didn't accept your sign-in. Turn off \"Verify JWT\" for this function in Supabase.");
  }
  return error instanceof Error ? error : new Error("Something went wrong. Try again.");
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function liveApi(sb: SupabaseClient): Api {
  let me: Me | null = null;
  const ctx = () => {
    if (!me) throw new Error("Not signed in");
    return me;
  };

  async function loadMe(): Promise<Me | null> {
    const rows = check(await sb.rpc("claim_membership")) as Row[] | null;
    const row = rows?.[0];
    if (!row) return (me = null);
    // "status" arrives with the owner-console update; until it's run, every team counts as approved.
    let withStatus = await sb.from("churches").select("id, name, org_type, features, plan, founding, status, billing_status, billing_period, paid_until, stripe_customer, ministries(name)").eq("id", row.church_id).single();
    if (withStatus.error) withStatus = await sb.from("churches").select("id, name, org_type, features, plan, founding, status, ministries(name)").eq("id", row.church_id).single();
    const church = (withStatus.error
      ? check(await sb.from("churches").select("id, name, org_type, features, plan, founding, ministries(name)").eq("id", row.church_id).single())
      : withStatus.data) as Row;
    const owner = await sb.rpc("is_owner");
    me = {
      member: toMember(row),
      church: { id: church.id, name: church.name, ministry: church.ministries?.[0]?.name ?? "Team", type: church.org_type ?? "church", features: church.features ?? {}, plan: church.plan ?? "free", founding: !!church.founding, status: church.status ?? "approved",
        billing: { status: church.billing_status ?? "none", period: church.billing_period ?? null, paidUntil: church.paid_until ?? null, customer: !!church.stripe_customer } },
      isOwner: owner.data === true,
    };
    return me;
  }

  /** Tell the people who should know, on their phones. Never holds up or breaks the action itself. */
  function notify(kind: "report" | "problem" | "reply" | "chat" | "task" | "pack" | "help" | "help_reply", item: string) {
    void sb.functions.invoke("push", { body: { action: "notify", kind, item } }).catch(() => {});
  }

  return {
    mode: "live",

    async currentUser() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      return loadMe();
    },
    async sendCode(to) {
      if (isEmail(to)) {
        check(await sb.auth.signInWithOtp({ email: to.trim().toLowerCase(), options: { shouldCreateUser: true } }));
        return;
      }
      const p = normalizePhone(to);
      if (p.length < 11) throw new Error("Enter a 10-digit mobile number.");
      check(await sb.auth.signInWithOtp({ phone: "+" + p }));
    },
    async verifyCode(to, code) {
      if (isEmail(to)) check(await sb.auth.verifyOtp({ email: to.trim().toLowerCase(), token: code, type: "email" }));
      else check(await sb.auth.verifyOtp({ phone: "+" + normalizePhone(to), token: code, type: "sms" }));
      const m = await loadMe();
      return m ? { kind: "ok", me: m } : { kind: "not-invited" };
    },
    async createChurch({ church, ministry, name, type }) {
      check(await sb.rpc("create_church", { church_name: church, ministry_name: ministry, my_name: name, kind: type }));
      const m = await loadMe();
      if (!m) throw new Error("The church was created but sign-in failed. Try again.");
      return m;
    },
    async signOut() {
      me = null;
      await sb.auth.signOut();
    },

    async listGroups() {
      const rows = check(await sb.from("groups").select("*").eq("church_id", ctx().church.id).order("sort")) as Row[];
      return rows.map((r): Group => ({ id: r.id, name: r.name, division: r.division, isOpen: r.is_open }));
    },
    async saveGroup(g, gid) {
      const c = ctx().church.id;
      const row = { name: g.name, division: g.division, is_open: g.isOpen };
      if (gid) check(await sb.from("groups").update(row).eq("id", gid));
      else {
        const min = check(await sb.from("ministries").select("id").eq("church_id", c).limit(1).single()) as Row;
        const existing = check(await sb.from("groups").select("sort").eq("church_id", c)) as Row[];
        check(await sb.from("groups").insert({ ...row, church_id: c, ministry_id: min.id, sort: existing.length + 1 }));
      }
    },
    async listMembers() {
      const rows = check(await sb.from("members").select("*").eq("church_id", ctx().church.id).eq("active", true).order("name")) as Row[];
      return rows.map(toMember);
    },
    async lastConnected() {
      const rows = check(await sb.from("member_last_connected").select("*")) as Row[];
      return Object.fromEntries(rows.map((r) => [r.member_id, r.last_connected_at]));
    },
    async inviteMember(inv) {
      const { church, member } = ctx();
      // Someone who was on the team before: bring them back instead of adding them twice.
      const back = [normalizePhone(inv.phone) && `phone.eq.${normalizePhone(inv.phone)}`, isEmail(inv.email ?? "") && `email.eq."${inv.email!.trim().toLowerCase()}"`].filter(Boolean).join(",");
      const old = back ? (check(await sb.from("members").select("id").eq("church_id", church.id).eq("active", false).or(back).limit(1)) as Row[])[0] : undefined;
      if (old && isStaffRole(member.role)) {
        return toMember(check(await sb.from("members").update({ active: true, name: inv.name, role: inv.role, group_id: inv.groupId, title: inv.title }).eq("id", old.id).select().single()) as Row);
      }
      const row = check(
        await sb.from("members").insert({
          church_id: church.id, name: inv.name, phone: normalizePhone(inv.phone) || null,
          email: inv.email?.trim().toLowerCase() || null, role: inv.role,
          group_id: inv.groupId, title: inv.title, invited_by: member.id,
        }).select().single(),
      ) as Row;
      return toMember(row);
    },
    async updateMyProfile(u) {
      const { member } = ctx();
      const row = check(await sb.from("members").update(u).eq("id", member.id).select().single()) as Row;
      const m = toMember(row);
      me = { ...ctx(), member: m };
      return m;
    },

    async removeMember(memberId) {
      check(await sb.from("members").update({ active: false }).eq("id", memberId).select("id").single());
    },
    async makeAdmin(memberId) {
      check(await sb.from("members").update({ role: "admin" }).eq("id", memberId).select("id").single());
    },
    async report({ kind, item, reason }) {
      const { church, member } = ctx();
      const id = crypto.randomUUID();
      check(await sb.from("content_reports").insert({ id, church_id: church.id, reporter_member_id: member.id, kind, item, reason }));
      notify("report", id);
    },
    async listReports() {
      const rows = check(await sb.from("content_reports").select("*").order("created_at", { ascending: false }).limit(200)) as Row[];
      return rows.map((r): Report => ({
        id: r.id, churchId: r.church_id, kind: r.kind, aboutName: r.about_name, teamName: r.team_name, excerpt: r.excerpt,
        reason: r.reason, status: r.status, createdAt: r.created_at,
      }));
    },
    async resolveReport(id, remove) {
      check(await sb.rpc("resolve_report", { report: id, remove }));
    },
    async listBlocks() {
      const res = await sb.from("member_blocks").select("blocked_member_id").eq("church_id", ctx().church.id);
      return res.error ? [] : (res.data as Row[]).map((r) => r.blocked_member_id); // empty until update-7.sql is run
    },
    async setBlock(memberId, on) {
      const { church, member } = ctx();
      if (on) check(await sb.from("member_blocks").upsert({ church_id: church.id, member_id: member.id, blocked_member_id: memberId }));
      else check(await sb.from("member_blocks").delete().eq("member_id", member.id).eq("blocked_member_id", memberId));
    },
    async deleteMessage(id) {
      check(await sb.from("chat_messages").delete().eq("id", id));
    },
    async deleteWin(id) {
      const w = check(await sb.from("wins").select("photos").eq("id", id).maybeSingle()) as Row | null;
      if (w?.photos?.length) await sb.storage.from("photos").remove(w.photos);
      check(await sb.from("wins").delete().eq("id", id));
    },
    async teamsOnlyIRun() {
      return check(await sb.rpc("teams_only_i_run")) as DoomedTeam[];
    },
    async deleteAccount(teams) {
      const mine = me?.member.id; // none if they signed in but aren't on a team
      for (const t of teams.filter((x) => x.paid)) {
        const { error } = await sb.functions.invoke("billing", { body: { action: "cancel", church: t.id } });
        if (error) throw await fnError(error);
      }
      // Photos first, while this person can still reach them: the whole team's if it's going, or just their own.
      const paths: (string | null)[] = [];
      for (const t of teams) {
        for (const table of ["wins", "problems"] as const) {
          paths.push(...(check(await sb.from(table).select("photos").eq("church_id", t.id)) as Row[]).flatMap((r) => r.photos ?? []));
        }
        paths.push(...(check(await sb.from("members").select("photo").eq("church_id", t.id)) as Row[]).map((r) => r.photo));
      }
      if (mine) {
        paths.push(...(check(await sb.from("wins").select("photos").eq("by_member_id", mine)) as Row[]).flatMap((r) => r.photos ?? []));
        paths.push(((check(await sb.from("members").select("photo").eq("id", mine).single())) as Row).photo);
      }
      const files = [...new Set(paths.filter((p): p is string => !!p))];
      for (let i = 0; i < files.length; i += 500) check(await sb.storage.from("photos").remove(files.slice(i, i + 500)));
      check(await sb.rpc("delete_my_account", { delete_my_teams: teams.length > 0 }));
      me = null;
      await sb.auth.signOut({ scope: "local" });
    },

    async listCheckins(memberId) {
      const rows = check(
        await sb.from("checkins").select("*, by:members!checkins_by_member_id_fkey(name)").eq("member_id", memberId)
          .order("created_at", { ascending: false }),
      ) as Row[];
      return rows.map((r): Checkin => ({
        id: r.id, memberId: r.member_id, byName: r.by?.name ?? "", topic: r.topic, summary: r.summary,
        followUp: r.follow_up, createdAt: r.created_at,
      }));
    },
    async addCheckin(i) {
      const { church, member } = ctx();
      check(await sb.from("checkins").insert({
        church_id: church.id, member_id: i.memberId, by_member_id: member.id, topic: i.topic, summary: i.summary, follow_up: i.followUp,
      }));
    },

    async listProblems() {
      const rows = check(
        await sb.from("problems").select("*, problem_replies(count)").eq("church_id", ctx().church.id).order("created_at", { ascending: false }),
      ) as Row[];
      return rows.map(toProblem);
    },
    async getProblem(pid) {
      const row = check(
        await sb.from("problems").select("*, problem_replies(id, by_member_id, body, created_at)").eq("id", pid).maybeSingle(),
      ) as Row | null;
      if (!row) return null;
      const replies = ((row.problem_replies ?? []) as Row[])
        .map((r) => ({ id: r.id, byMemberId: r.by_member_id, body: r.body, createdAt: r.created_at }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { ...toProblem({ ...row, problem_replies: [{ count: replies.length }] }), replies } as ProblemDetail;
    },
    async raiseProblem(p) {
      const { church, member } = ctx();
      const row = check(
        await sb.from("problems").insert({
          church_id: church.id, from_member_id: member.id, title: p.title, what: p.what, who: p.who, help: p.help,
          urgency: p.urgency, transcript: p.transcript, photos: p.photos ?? [],
        }).select().single(),
      ) as Row;
      notify("problem", row.id);
      return toProblem(row);
    },
    async updateProblem(pid, patch) {
      const u: Row = {};
      if (patch.status) u.status = patch.status;
      if (patch.ownerMemberId !== undefined) u.owner_member_id = patch.ownerMemberId;
      check(await sb.from("problems").update(u).eq("id", pid));
    },
    async replyToProblem(pid, body) {
      const { church, member } = ctx();
      const id = crypto.randomUUID();
      check(await sb.from("problem_replies").insert({ id, church_id: church.id, problem_id: pid, by_member_id: member.id, body }));
      notify("reply", id);
    },

    async listWins() {
      const { church, member } = ctx();
      const rows = check(
        await sb.from("wins").select("*, win_cheers(member_id)").eq("church_id", church.id).order("created_at", { ascending: false }).limit(100),
      ) as Row[];
      return rows.map((r): Win => ({
        id: r.id, byMemberId: r.by_member_id, body: r.body, createdAt: r.created_at, photos: r.photos ?? [],
        cheers: r.win_cheers?.length ?? 0, cheeredByMe: (r.win_cheers ?? []).some((c: Row) => c.member_id === member.id),
      }));
    },
    async postWin(body, photos = []) {
      const { church, member } = ctx();
      check(await sb.from("wins").insert({ church_id: church.id, by_member_id: member.id, body, photos }));
    },
    async uploadPhoto(kind, photo) {
      const path = `${ctx().church.id}/${kind}/${crypto.randomUUID()}.jpg`;
      check(await sb.storage.from("photos").upload(path, photo, { contentType: "image/jpeg", upsert: false }));
      return path;
    },
    async setPhoto(memberId, photo) {
      let path: string | null = null;
      if (photo) {
        path = `${ctx().church.id}/people/${crypto.randomUUID()}.jpg`;
        check(await sb.storage.from("photos").upload(path, photo, { contentType: "image/jpeg", upsert: false }));
      }
      const row = check(await sb.from("members").update({ photo: path }).eq("id", memberId).select().single()) as Row;
      const m = toMember(row);
      if (memberId === ctx().member.id) me = { ...ctx(), member: m };
      return m;
    },
    async photoUrls(paths) {
      if (!paths.length) return {};
      const rows = check(await sb.storage.from("photos").createSignedUrls(paths, 3600)) as { path: string | null; signedUrl: string }[];
      return Object.fromEntries(rows.filter((r) => r.path && r.signedUrl).map((r) => [r.path!, r.signedUrl]));
    },
    async toggleCheer(winId) {
      const { church, member } = ctx();
      const existing = check(await sb.from("win_cheers").select("win_id").eq("win_id", winId).eq("member_id", member.id)) as Row[];
      if (existing.length) check(await sb.from("win_cheers").delete().eq("win_id", winId).eq("member_id", member.id));
      else check(await sb.from("win_cheers").insert({ win_id: winId, member_id: member.id, church_id: church.id }));
    },

    async listPacks() {
      const { church, member } = ctx();
      const rows = check(
        await sb.from("packs").select("*, pack_progress(member_id, opened_at, watched_at, read_at)").eq("church_id", church.id)
          .eq("pack_progress.member_id", member.id).order("for_date", { ascending: false }).limit(60),
      ) as Row[];
      return rows.map((r) => toPack(r, member.id));
    },
    async savePack(input, pid) {
      const { church, member } = ctx();
      const row = check(
        pid
          ? await sb.from("packs").update(packRow(input)).eq("id", pid).select().single()
          : await sb.from("packs").insert({ ...packRow(input), church_id: church.id, created_by: member.id }).select().single(),
      ) as Row;
      if (!pid) notify("pack", row.id);
      return toPack(row, null);
    },
    async packProgress(packId) {
      const rows = check(await sb.from("pack_progress").select("*").eq("pack_id", packId)) as Row[];
      return rows.map((r) => ({ memberId: r.member_id, opened: !!r.opened_at, watched: !!r.watched_at, read: !!r.read_at }));
    },
    async markPack(packId, step) {
      const { church, member } = ctx();
      const now = new Date().toISOString();
      const existing = check(await sb.from("pack_progress").select("*").eq("pack_id", packId).eq("member_id", member.id).maybeSingle()) as Row | null;
      const patch: Row = { opened_at: existing?.opened_at ?? now };
      if (step !== "opened") patch[`${step}_at`] = existing?.[`${step}_at`] ?? now;
      if (existing) check(await sb.from("pack_progress").update(patch).eq("pack_id", packId).eq("member_id", member.id));
      else check(await sb.from("pack_progress").insert({ pack_id: packId, member_id: member.id, church_id: church.id, ...patch }));
    },

    async listStudents() {
      const rows = check(await sb.from("students").select("*").eq("church_id", ctx().church.id).eq("active", true).order("name")) as Row[];
      return rows.map(toStudent);
    },
    async addStudent(input) {
      const { church } = ctx();
      const row = check(
        await sb.from("students").insert({ church_id: church.id, name: input.name, grade: input.grade, leader_member_id: input.leaderMemberId }).select().single(),
      ) as Row;
      return toStudent(row);
    },
    async attendanceSince(date) {
      const rows = check(
        await sb.from("attendance").select("leader_member_id, on_date, guests, attendance_marks(student_id)").eq("church_id", ctx().church.id).gte("on_date", date),
      ) as Row[];
      return rows.map((r): AttendanceNight => ({
        leaderMemberId: r.leader_member_id, date: r.on_date, guests: r.guests,
        present: ((r.attendance_marks ?? []) as Row[]).map((m) => m.student_id),
      }));
    },
    async saveAttendance(n) {
      check(await sb.rpc("save_attendance", { leader: n.leaderMemberId, night: n.date, present: n.present, guest_count: n.guests }));
    },

    async pushKey() {
      const { data, error } = await sb.functions.invoke("push", { body: { action: "key" } });
      if (error) throw await fnError(error);
      return String(data.publicKey);
    },
    async savePush(sub) {
      const { church, member } = ctx();
      check(await sb.from("push_subscriptions").upsert({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, member_id: member.id, church_id: church.id }));
    },
    async savePhone(token) {
      check(await sb.rpc("save_phone", { token }));
    },
    async removePush(endpoint) {
      check(await sb.from("push_subscriptions").delete().eq("endpoint", endpoint));
    },
    async testPush() {
      const { data, error } = await sb.functions.invoke("push", { body: { action: "test" } });
      if (error) throw await fnError(error);
      return Number(data.sent ?? 0);
    },
    async textUsage() {
      const rows = check(await sb.rpc("text_usage", { c: ctx().church.id })) as Row[] | null;
      return { used: rows?.[0]?.used ?? 0, allowance: rows?.[0]?.allowance ?? 0 };
    },
    async textingReady() {
      const row = check(await sb.from("churches").select("sms_number").eq("id", ctx().church.id).single()) as Row;
      return { ready: !!row.sms_number, number: row.sms_number ?? null };
    },
    async smsLists() {
      const c = ctx().church.id;
      return Promise.all(listsFor(ctx().church.type).map(async (list): Promise<SmsListInfo> => {
        const rows = check(await sb.rpc("sms_audience", { c, pick: [list] })) as Row[];
        return { list, total: rows.length, ready: rows.filter((r) => r.ok).length, optedOut: rows.filter((r) => r.opted_out).length };
      }));
    },
    async listContacts() {
      const rows = check(
        await sb.from("students").select("id, name, grade, student_contacts(*)").eq("church_id", ctx().church.id).eq("active", true).order("name"),
      ) as Row[];
      // Staff see everyone. Others only get back the families they may see.
      return (isStaffRole(ctx().member.role) ? rows : rows.filter((r) => r.student_contacts)).map(toContact);
    },
    async setContactAccess(memberId, on) {
      check(await sb.from("members").update({ can_see_contacts: on }).eq("id", memberId));
    },
    async consents() {
      const rows = check(await sb.from("sms_consent").select("phone, opted_in, source").eq("church_id", ctx().church.id)) as Row[];
      return Object.fromEntries(rows.map((r): [string, Consent] => [r.phone, r.opted_in ? "yes" : r.source === "reply" ? "stopped" : "no"]));
    },
    async saveContact(c) {
      const church = ctx().church.id;
      check(await sb.from("students").update({ name: c.name, grade: c.grade }).eq("id", c.studentId));
      check(await sb.from("student_contacts").upsert({
        student_id: c.studentId, church_id: church, student_phone: c.studentPhone, parent_name: c.parentName,
        parent_phone: c.parentPhone, parent2_name: c.parent2Name, parent2_phone: c.parent2Phone,
        parent_email: c.parentEmail.trim().toLowerCase(), parent2_email: c.parent2Email.trim().toLowerCase(), updated_at: new Date().toISOString(),
      }));
    },
    async setConsent(phone, yes) {
      check(await sb.from("sms_consent").upsert({ church_id: ctx().church.id, phone, opted_in: yes }));
    },
    async importContacts(rows, haveConsent) {
      const church = ctx().church.id;
      const existing = check(await sb.from("students").select("id, name, student_contacts(*)").eq("church_id", church).eq("active", true)) as Row[];
      const byName = new Map(existing.map((r) => [r.name.trim().toLowerCase(), r]));
      let added = 0;
      let updated = 0;
      const contacts: Row[] = [];
      for (const r of rows) {
        let st = byName.get(r.name.trim().toLowerCase());
        if (st) updated++;
        else {
          st = check(await sb.from("students").insert({ church_id: church, name: r.name.trim(), grade: r.grade }).select("id, name").single()) as Row;
          byName.set(r.name.trim().toLowerCase(), st);
          added++;
        }
        const old = toContact(st);
        contacts.push({
          student_id: st.id, church_id: church, student_phone: r.studentPhone || old.studentPhone,
          parent_name: r.parentName || old.parentName, parent_phone: r.parentPhone || old.parentPhone,
          parent2_name: old.parent2Name, parent2_phone: old.parent2Phone, updated_at: new Date().toISOString(),
        });
      }
      if (contacts.length) check(await sb.from("student_contacts").upsert(contacts));
      if (haveConsent) {
        const known = check(await sb.from("sms_consent").select("phone").eq("church_id", church)) as Row[];
        const skip = new Set(known.map((k) => k.phone)); // never overwrite a STOP or an earlier answer
        const phones = [...new Set(rows.flatMap((r) => [r.studentPhone, r.parentPhone]).filter((p) => p && !skip.has(p)))];
        if (phones.length) check(await sb.from("sms_consent").insert(phones.map((phone) => ({ church_id: church, phone, opted_in: true }))));
      }
      return { added, updated };
    },
    async sendText({ body, lists, sendAt }) {
      const { data, error } = await sb.functions.invoke("sms", { body: { action: "send", churchId: ctx().church.id, body, lists, sendAt } });
      if (error) throw await fnError(error);
      return { sendAt: data.sendAt, delayed: !!data.delayed, recipients: data.recipients ?? 0 };
    },
    async textPerson(phone, body) {
      const { error } = await sb.functions.invoke("sms", { body: { action: "send", churchId: ctx().church.id, body, toPhone: phone } });
      if (error) throw await fnError(error);
    },
    async cancelText(tid) {
      check(await sb.from("sms_messages").update({ status: "canceled" }).eq("id", tid).eq("status", "scheduled"));
    },
    async listSentTexts() {
      const rows = check(
        await sb.from("sms_messages").select("*").eq("church_id", ctx().church.id).is("to_phone", null).order("send_at", { ascending: false }).limit(50),
      ) as Row[];
      return rows.map(toSent);
    },
    async listTextThreads() {
      const church = ctx().church.id;
      const [inbound, outbound] = await Promise.all([
        sb.from("sms_inbound").select("from_phone, body, received_at, read").eq("church_id", church).order("received_at", { ascending: false }).limit(1000),
        sb.from("sms_messages").select("to_phone, body, send_at").eq("church_id", church).not("to_phone", "is", null).order("send_at", { ascending: false }).limit(1000),
      ]);
      const threads = new Map<string, TextThread>();
      for (const r of check(inbound) as Row[]) {
        const t = threads.get(r.from_phone) ?? { phone: r.from_phone, lastBody: r.body, lastAt: r.received_at, lastFromThem: true, unread: 0 };
        if (!r.read) t.unread++;
        threads.set(r.from_phone, t);
      }
      for (const r of check(outbound) as Row[]) {
        const t = threads.get(r.to_phone);
        if (t && r.send_at > t.lastAt) Object.assign(t, { lastBody: r.body, lastAt: r.send_at, lastFromThem: false });
      }
      return [...threads.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
    },
    async getTextThread(phone) {
      const church = ctx().church.id;
      const [inbound, sent] = await Promise.all([
        sb.from("sms_inbound").select("id, body, received_at").eq("church_id", church).eq("from_phone", phone).limit(500),
        sb.from("sms_deliveries").select("id, status, sms_messages(body, send_at, to_phone)").eq("church_id", church).eq("phone", phone).limit(500),
      ]);
      const lines: TextLine[] = [
        ...(check(inbound) as Row[]).map((r) => ({ id: r.id, fromThem: true, body: r.body, at: r.received_at })),
        ...(check(sent) as Row[]).filter((r) => r.sms_messages).map((r) => ({
          id: r.id, fromThem: false, body: r.sms_messages.body, at: r.sms_messages.send_at, status: r.status,
        })),
      ];
      return lines.sort((a, b) => a.at.localeCompare(b.at));
    },
    async markThreadRead(phone) {
      check(await sb.from("sms_inbound").update({ read: true }).eq("church_id", ctx().church.id).eq("from_phone", phone).eq("read", false));
    },

    async listTasks() {
      const rows = check(await sb.from("tasks").select("*").eq("church_id", ctx().church.id).order("due_date", { nullsFirst: false }).limit(500)) as Row[];
      return rows.map((r) => ({ id: r.id, title: r.title, assigneeMemberId: r.assignee_member_id, dueDate: r.due_date, done: r.done, createdBy: r.created_by }));
    },
    async saveTask(t, tid) {
      const { church, member } = ctx();
      const row = { title: t.title, assignee_member_id: t.assigneeMemberId, due_date: t.dueDate };
      if (tid) {
        check(await sb.from("tasks").update(row).eq("id", tid));
      } else {
        const id = crypto.randomUUID();
        check(await sb.from("tasks").insert({ ...row, id, church_id: church.id, created_by: member.id }));
        notify("task", id);
      }
    },
    async setTaskDone(tid, done) {
      check(await sb.from("tasks").update({ done }).eq("id", tid));
    },
    async deleteTask(tid) {
      check(await sb.from("tasks").delete().eq("id", tid));
    },
    async listEvents() {
      const rows = check(await sb.from("events").select("*, event_rsvps(member_id, going)").eq("church_id", ctx().church.id).order("starts_on").limit(500)) as Row[];
      return rows.map((r) => ({
        id: r.id, title: r.title, startsOn: r.starts_on, endsOn: r.ends_on, timeLabel: r.time_label, place: r.place, serving: r.serving, notes: r.notes ?? "",
        going: (r.event_rsvps ?? []).filter((x: Row) => x.going).map((x: Row) => x.member_id),
        notGoing: (r.event_rsvps ?? []).filter((x: Row) => !x.going).map((x: Row) => x.member_id),
      }));
    },
    async saveEvent(e, eid) {
      const { church, member } = ctx();
      const row = { title: e.title, starts_on: e.startsOn, ends_on: e.endsOn, time_label: e.timeLabel, place: e.place, serving: e.serving, notes: e.notes };
      check(eid ? await sb.from("events").update(row).eq("id", eid) : await sb.from("events").insert({ ...row, church_id: church.id, created_by: member.id }));
    },
    async deleteEvent(eid) {
      check(await sb.from("events").delete().eq("id", eid));
    },
    async rsvp(eventId, going) {
      const { church, member } = ctx();
      if (going === null) check(await sb.from("event_rsvps").delete().eq("event_id", eventId).eq("member_id", member.id));
      else check(await sb.from("event_rsvps").upsert({ event_id: eventId, member_id: member.id, church_id: church.id, going }));
    },
    async listGoals() {
      const rows = check(await sb.from("goals").select("*").eq("church_id", ctx().church.id).order("sort").order("created_at")) as Row[];
      return rows.map((r) => ({ id: r.id, title: r.title, current: Number(r.current), target: Number(r.target), unit: r.unit, category: r.category ?? "", why: r.why ?? "", due: r.due ?? null }));
    },
    async saveGoal(g, gid) {
      check(gid ? await sb.from("goals").update(g).eq("id", gid) : await sb.from("goals").insert({ ...g, church_id: ctx().church.id }));
    },
    async deleteGoal(gid) {
      check(await sb.from("goals").delete().eq("id", gid));
    },
    async goalUpdates(gid) {
      const rows = check(await sb.from("goal_updates").select("id, amount, note, created_at, members(name)").eq("goal_id", gid).order("created_at", { ascending: false }).limit(30)) as Row[];
      return rows.map((r) => ({ id: r.id, amount: Number(r.amount), note: r.note, by: r.members?.name ?? "", at: r.created_at }));
    },
    async logGoal(gid, amount, note) {
      check(await sb.from("goal_updates").insert({ church_id: ctx().church.id, goal_id: gid, amount, note }));
    },
    async saveFeatures(features) {
      check(await sb.from("churches").update({ features }).eq("id", ctx().church.id));
      ctx().church.features = features;
    },
    async listFocus(weekOf) {
      const rows = check(await sb.from("focus_items").select("id, body").eq("church_id", ctx().church.id).eq("week_of", weekOf).order("sort")) as Row[];
      return rows.map((r) => ({ id: r.id, body: r.body }));
    },
    async saveFocus(weekOf, items) {
      const { church, member } = ctx();
      check(await sb.from("focus_items").delete().eq("church_id", church.id).eq("week_of", weekOf));
      const rows = items.map((body, sort) => ({ church_id: church.id, week_of: weekOf, body, sort, created_by: member.id }));
      if (rows.length) check(await sb.from("focus_items").insert(rows));
    },
    async askQuestion(packId, body) {
      const { church, member } = ctx();
      check(await sb.from("pack_questions").insert({ church_id: church.id, pack_id: packId, member_id: member.id, body }));
    },
    async listQuestions() {
      const rows = check(await sb.from("pack_questions").select("id, pack_id, member_id, body, answered, created_at, packs(title)")
        .eq("church_id", ctx().church.id).order("created_at", { ascending: false }).limit(100)) as Row[];
      return rows.map((r) => ({ id: r.id, packId: r.pack_id, packTitle: r.packs?.title ?? "", memberId: r.member_id ?? "", body: r.body, answered: r.answered, at: r.created_at }));
    },
    async markAnswered(qid, answered) {
      check(await sb.from("pack_questions").update({ answered }).eq("id", qid));
    },

    async listChats() {
      const { church, member } = ctx();
      check(await sb.rpc("ensure_chats", { c: church.id }));
      const [chats, reads, members] = await Promise.all([
        sb.from("chats").select("id, kind, name, pair, chat_messages(body, created_at, by_member_id)").eq("church_id", church.id)
          .order("created_at", { referencedTable: "chat_messages", ascending: false }).limit(1, { referencedTable: "chat_messages" }),
        sb.from("chat_reads").select("chat_id, read_at").eq("member_id", member.id),
        sb.from("members").select("id, name").eq("church_id", church.id),
      ]);
      const readAt = new Map((check(reads) as Row[]).map((r) => [r.chat_id, r.read_at as string]));
      const names = new Map((check(members) as Row[]).map((r) => [r.id, r.name as string]));
      const rows = check(chats) as Row[];
      // Unread counts: one small query per chat that has something newer than when you last looked.
      return Promise.all(rows.map(async (r): Promise<Chat> => {
        const last = r.chat_messages?.[0];
        const other = r.kind === "direct" ? (r.pair as string).split(":").find((x) => x !== member.id) ?? null : null;
        let unread = 0;
        if (last && last.by_member_id !== member.id && (!readAt.get(r.id) || last.created_at > readAt.get(r.id)!)) {
          let q = sb.from("chat_messages").select("id", { count: "exact", head: true }).eq("chat_id", r.id).neq("by_member_id", member.id);
          if (readAt.get(r.id)) q = q.gt("created_at", readAt.get(r.id)!);
          unread = (await q).count ?? 1;
        }
        return {
          id: r.id, kind: r.kind, name: other ? names.get(other) ?? "Someone" : r.name, otherMemberId: other,
          lastBody: last?.body ?? "", lastAt: last?.created_at ?? null, lastByMemberId: last?.by_member_id ?? null, unread,
          canPost: r.kind !== "announcements" || isStaffRole(member.role),
        };
      }));
    },
    async chatMessages(chatId) {
      const rows = check(
        await sb.from("chat_messages").select("id, by_member_id, body, created_at").eq("chat_id", chatId).order("created_at", { ascending: false }).limit(200),
      ) as Row[];
      return rows.reverse().map((r) => ({ id: r.id, byMemberId: r.by_member_id, body: r.body, createdAt: r.created_at }));
    },
    async sendChat(chatId, body) {
      const { church, member } = ctx();
      const id = crypto.randomUUID();
      check(await sb.from("chat_messages").insert({ id, chat_id: chatId, church_id: church.id, by_member_id: member.id, body }));
      notify("chat", id);
    },
    async markChatRead(chatId) {
      const { church, member } = ctx();
      check(await sb.from("chat_reads").upsert({ chat_id: chatId, member_id: member.id, church_id: church.id, read_at: new Date().toISOString() }));
    },
    async openDirectChat(memberId) {
      return check(await sb.rpc("open_direct_chat", { other: memberId })) as string;
    },
    onChatActivity(cb) {
      const channel = sb.channel("chat-activity")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, () => cb())
        .subscribe();
      return () => { void sb.removeChannel(channel); };
    },

    async listHelp() {
      const rows = check(await sb.from("help_requests").select("*").order("updated_at", { ascending: false })) as Row[];
      return rows.map(toHelp);
    },
    async helpReplies(id) {
      const rows = check(await sb.from("help_replies").select("id, from_owner, name, body, created_at").eq("request_id", id).order("created_at")) as Row[];
      return rows.map((r): HelpReply => ({ id: r.id, fromOwner: r.from_owner, name: r.name, body: r.body, createdAt: r.created_at }));
    },
    async askHelp(body) {
      const { member, church } = ctx();
      const id = crypto.randomUUID();
      check(await sb.from("help_requests").insert({ id, church_id: church.id, member_id: member.id, body }));
      notify("help", id);
    },
    async replyHelp(rid, body) {
      const id = crypto.randomUUID();
      const m = ctx();
      check(await sb.from("help_replies").insert({ id, request_id: rid, from_owner: !!m.isOwner, name: m.isOwner ? "Kinector" : m.member.name, body }));
      notify("help_reply", id);
    },
    async setHelpStatus(id, status) {
      check(await sb.from("help_requests").update({ status }).eq("id", id));
    },
    async startCheckout({ plan, period, perPerson }) {
      const { data, error } = await sb.functions.invoke("billing", { body: { action: "checkout", plan, period, perPerson } });
      if (error) throw await fnError(error);
      return data.url as string;
    },
    async billingPortal() {
      const { data, error } = await sb.functions.invoke("billing", { body: { action: "portal" } });
      if (error) throw await fnError(error);
      return data.url as string;
    },
    async ownerTeams() {
      const rows = check(await sb.rpc("owner_teams")) as Row[];
      return rows.map((r): OwnerTeam => ({
        id: r.id, name: r.name, type: r.org_type ?? "church", status: r.status, plan: r.plan ?? "free", founding: !!r.founding,
        createdAt: r.created_at, adminName: r.admin_name ?? "", adminPhone: r.admin_phone ?? "", people: r.people ?? 0,
      }));
    },
    async setTeam(id, patch) {
      check(await sb.from("churches").update(patch).eq("id", id));
    },
    async accessRequests() {
      const rows = check(await sb.from("access_requests").select("*").order("created_at", { ascending: false })) as Row[];
      return rows.map((r): AccessRequest => ({
        id: r.id, name: r.name, team: r.team, teamType: r.team_type, size: r.size, email: r.email, phone: r.phone, notes: r.notes, status: r.status, createdAt: r.created_at,
      }));
    },
    async setRequestStatus(id, status) {
      check(await sb.from("access_requests").update({ status }).eq("id", id));
    },

    async summarize(kind, text, context) {
      const today = new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
      const { data, error } = await sb.functions.invoke("summarize", { body: { kind, text, context, today } });
      if (error || !data?.result) return null;
      return data.result as Record<string, unknown>;
    },
  };
}

function toHelp(r: Row): HelpRequest {
  return { id: r.id, memberId: r.member_id, askerName: r.asker_name, teamName: r.team_name, body: r.body, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at };
}
