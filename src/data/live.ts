// The real backend: Supabase (database, phone sign-in, and the AI function).
// The database's own privacy rules decide what each person can see; this file just asks.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Api, AttendanceNight, Checkin, Group, Me, Member, Pack, PackInput, Problem, ProblemDetail, Student, Win } from "./types";
import { normalizePhone } from "../lib/format";

type Row = Record<string, any>;

const toMember = (r: Row): Member => ({
  id: r.id, name: r.name, phone: r.phone, role: r.role, title: r.title ?? "", groupId: r.group_id,
  color: r.color, availability: r.availability ?? "", servingSince: r.serving_since, joined: !!r.user_id,
});

const toProblem = (r: Row): Problem => ({
  id: r.id, fromMemberId: r.from_member_id, title: r.title, what: r.what, who: r.who, help: r.help,
  urgency: r.urgency, status: r.status, ownerMemberId: r.owner_member_id, transcript: r.transcript,
  createdAt: r.created_at, replyCount: r.problem_replies?.[0]?.count ?? 0,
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
    const church = check(await sb.from("churches").select("id, name, ministries(name)").eq("id", row.church_id).single()) as Row;
    me = {
      member: toMember(row),
      church: { id: church.id, name: church.name, ministry: church.ministries?.[0]?.name ?? "Ministry" },
    };
    return me;
  }

  return {
    mode: "live",

    async currentUser() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      return loadMe();
    },
    async sendCode(phone) {
      const p = normalizePhone(phone);
      if (p.length < 11) throw new Error("Enter a 10-digit mobile number.");
      check(await sb.auth.signInWithOtp({ phone: "+" + p }));
    },
    async verifyCode(phone, code) {
      check(await sb.auth.verifyOtp({ phone: "+" + normalizePhone(phone), token: code, type: "sms" }));
      const m = await loadMe();
      return m ? { kind: "ok", me: m } : { kind: "not-invited" };
    },
    async createChurch({ church, ministry, name }) {
      check(await sb.rpc("create_church", { church_name: church, ministry_name: ministry, my_name: name }));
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
      const row = check(
        await sb.from("members").insert({
          church_id: church.id, name: inv.name, phone: normalizePhone(inv.phone), role: inv.role,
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
          urgency: p.urgency, transcript: p.transcript,
        }).select().single(),
      ) as Row;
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
      check(await sb.from("problem_replies").insert({ church_id: church.id, problem_id: pid, by_member_id: member.id, body }));
    },

    async listWins() {
      const { church, member } = ctx();
      const rows = check(
        await sb.from("wins").select("*, win_cheers(member_id)").eq("church_id", church.id).order("created_at", { ascending: false }).limit(100),
      ) as Row[];
      return rows.map((r): Win => ({
        id: r.id, byMemberId: r.by_member_id, body: r.body, createdAt: r.created_at,
        cheers: r.win_cheers?.length ?? 0, cheeredByMe: (r.win_cheers ?? []).some((c: Row) => c.member_id === member.id),
      }));
    },
    async postWin(body) {
      const { church, member } = ctx();
      check(await sb.from("wins").insert({ church_id: church.id, by_member_id: member.id, body }));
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

    async summarize(kind, text, context) {
      const today = new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
      const { data, error } = await sb.functions.invoke("summarize", { body: { kind, text, context, today } });
      if (error || !data?.result) return null;
      return data.result as Record<string, unknown>;
    },
  };
}
