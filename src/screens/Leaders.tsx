import { useState } from "react";
import { PhotoButtons } from "../photos/ProfilePhoto";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMe } from "../auth/AuthProvider";
import { api, type Member, type Role } from "../data";
import { keys, useAction, useCheckins, useGroups, useLastConnected, useMembers } from "../data/hooks";
import { daysSince, firstName, formatPhone, isEmail, isStaff, monthYear, normalizePhone, relTime, ROLE_LABEL, shortDate } from "../lib/format";
import { Avatar, BackButton, ErrorNote, LastBadge, Loading } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { CheckinSheet } from "../voice/flows";

/** Staff see everyone; coordinators see the leaders in their own group. */
export function visibleLeaders(viewer: Member, all: Member[]): Member[] {
  if (isStaff(viewer.role)) return all.filter((m) => m.id !== viewer.id && m.role !== "admin");
  if (viewer.role === "coordinator") return all.filter((m) => m.role === "leader" && m.groupId && m.groupId === viewer.groupId);
  return [];
}

export function Leaders() {
  const { member } = useMe();
  const members = useMembers();
  const groups = useGroups();
  const last = useLastConnected();
  const [inviting, setInviting] = useState(false);
  if (members.isLoading) return <Loading />;

  const groupName = (id: string | null) => groups.data?.find((g) => g.id === id)?.name ?? "";
  const list = visibleLeaders(member, members.data ?? []).sort(
    (a, b) => (daysSince(last.data?.[b.id]) ?? 9999) - (daysSince(last.data?.[a.id]) ?? 9999),
  );

  return (
    <>
      <h1>Leaders</h1>
      <p className="sub">{member.role === "coordinator" ? "The leaders you oversee" : "Everyone on the team"} · longest since connected first</p>
      <p className="note"><span className="badge b-g">under 14 days</span> <span className="badge b-y">14–30</span> <span className="badge b-r">over 30</span></p>
      <div className="list">
        {list.length ? list.map((m) => (
          <Link key={m.id} className="li" to={`/leaders/${m.id}`}>
            <Avatar m={m} />
            <div className="grow">
              <div className="ttl">{m.name}</div>
              <div className="meta">{m.role === "leader" ? [m.title, groupName(m.groupId)].filter(Boolean).join(" · ") : m.title || ROLE_LABEL[m.role]}</div>
            </div>
            {!m.joined && !last.data?.[m.id] ? <span className="badge b-b">Invited</span> : <LastBadge iso={last.data?.[m.id]} />}
          </Link>
        )) : <div className="li meta">No leaders yet. Invite your first one below.</div>}
      </div>
      <button className="btn full" onClick={() => setInviting(true)}>
        <Icon name="phone" size={18} style={{ verticalAlign: -3 }} /> Invite by phone or email
      </button>
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
    </>
  );
}

function InviteSheet({ onClose }: { onClose: () => void }) {
  const { member } = useMe();
  const groups = useGroups();
  const toast = useToast();
  const roles: Role[] = member.role === "admin" ? ["leader", "coordinator", "staff", "admin"]
    : isStaff(member.role) ? ["leader", "coordinator", "staff"] : ["leader"];
  const openGroups = (groups.data ?? []).filter((g) => g.isOpen);
  const [f, setF] = useState({ name: "", phone: "", email: "", role: "leader" as Role, groupId: member.role === "coordinator" ? member.groupId : null as string | null, title: "" });
  const invite = useAction(() => api.inviteMember({ ...f, phone: f.phone.trim() ? normalizePhone(f.phone) : "", email: f.email.trim().toLowerCase(), name: f.name.trim(), title: f.title.trim() }), [keys.members]);
  const phoneOk = normalizePhone(f.phone).length === 11, emailOk = isEmail(f.email);
  const valid = f.name.trim() && (phoneOk || emailOk) && (!f.phone.trim() || phoneOk) && (!f.email.trim() || emailOk);

  return (
    <Sheet title="Invite someone" onClose={onClose}>
      <p className="sub">They sign in with a code sent to their phone or email. Add one or both. No passwords. Share the app link with them after you add them.</p>
      <form onSubmit={(e) => {
        e.preventDefault();
        invite.mutate(undefined, { onSuccess: () => { toast(`${f.name.trim()} added. They can sign in now.`); onClose(); } });
      }}>
        <div className="field"><label htmlFor="in-name">Name</label>
          <input id="in-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Jordan Lee" /></div>
        <div className="field"><label htmlFor="in-phone">Mobile number</label>
          <input id="in-phone" type="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: formatPhone(e.target.value) })} placeholder="(555) 123-4567" /></div>
        <div className="field"><label htmlFor="in-email">Email</label>
          <input id="in-email" type="email" inputMode="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="jordan@example.com" /></div>
        <div className="field"><label htmlFor="in-role">Role</label>
          <select id="in-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select></div>
        <div className="field"><label htmlFor="in-group">Group</label>
          <select id="in-group" value={f.groupId ?? ""} onChange={(e) => setF({ ...f, groupId: e.target.value || null })} disabled={member.role === "coordinator"}>
            <option value="">No group</option>
            {openGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="in-title">What they lead (optional)</label>
          <input id="in-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="9th grade guys" /></div>
        <ErrorNote error={invite.error} />
        <button className="btn full" disabled={!valid || invite.isPending}>{invite.isPending ? "Adding…" : "Add to the team"}</button>
      </form>
    </Sheet>
  );
}

function MessageButton({ p }: { p: Member }) {
  const { member } = useMe();
  const nav = useNavigate();
  const open = useAction((id: string) => api.openDirectChat(id), [["chats"]]);
  if (p.id === member.id) return null;
  return (
    <button className="btn line full" style={{ marginBottom: 8 }} disabled={open.isPending}
      onClick={() => open.mutate(p.id, { onSuccess: (chatId) => nav(`/chats/${chatId}`) })}>
      <Icon name="chat" size={18} style={{ verticalAlign: -3 }} /> Message {firstName(p.name)}
    </button>
  );
}

/** Staff decide which leaders may see their own students' family phone numbers. */
function ContactAccess({ p }: { p: Member }) {
  const { member } = useMe();
  const toast = useToast();
  const set = useAction((on: boolean) => api.setContactAccess(p.id, on), [keys.members]);
  if (!isStaff(member.role)) return null;
  return (
    <div className="card">
      <label className="row" style={{ fontSize: 15 }}>
        <input type="checkbox" checked={p.canSeeContacts} disabled={set.isPending}
          onChange={(e) => { const on = e.target.checked; set.mutate(on, { onSuccess: () => toast(on ? "Approved" : "Turned off") }); }} />
        <span className="grow">Can see family phone numbers<br /><span className="meta">Only for {firstName(p.name)}'s own students. Off unless you approve.</span></span>
      </label>
      <ErrorNote error={set.error} />
    </div>
  );
}

/** Staff take someone off the team; the main admin can hand over or share the admin role. */
function ManagePerson({ p }: { p: Member }) {
  const { member } = useMe();
  const nav = useNavigate();
  const toast = useToast();
  const [ask, setAsk] = useState<"remove" | "admin" | null>(null);
  const remove = useAction(() => api.removeMember(p.id), [keys.members]);
  const promote = useAction(() => api.makeAdmin(p.id), [keys.members]);
  if (p.id === member.id || !isStaff(member.role) || (p.role === "admin" && member.role !== "admin")) return null;
  const name = firstName(p.name);
  return (
    <>
      <h2>Manage {name}</h2>
      <div className="btns">
        {member.role === "admin" && p.role !== "admin" && p.joined && <button className="btn line sm" onClick={() => setAsk("admin")}>Make an admin</button>}
        <button className="btn line sm" style={{ color: "var(--red)" }} onClick={() => setAsk("remove")}>Remove from the team</button>
      </div>
      {ask === "remove" && (
        <Sheet title={`Remove ${name}?`} onClose={() => setAsk(null)}>
          <p>{name} loses access to everything right away. Invite them again if you change your mind.</p>
          <ErrorNote error={remove.error} />
          <button className="btn full danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: () => { toast(`${name} was removed`); nav("/leaders"); } })}>Remove {name}</button>
        </Sheet>
      )}
      {ask === "admin" && (
        <Sheet title={`Make ${name} an admin?`} onClose={() => setAsk(null)}>
          <p>Admins can see and change everything, including settings and other people's roles.</p>
          <ErrorNote error={promote.error} />
          <button className="btn full" disabled={promote.isPending} onClick={() => promote.mutate(undefined, { onSuccess: () => { toast(`${name} is now an admin`); setAsk(null); } })}>Make {name} an admin</button>
        </Sheet>
      )}
    </>
  );
}

export function LeaderProfile() {
  const { id = "" } = useParams();
  const members = useMembers();
  const groups = useGroups();
  const last = useLastConnected();
  const notes = useCheckins(id);
  const [logging, setLogging] = useState(false);
  const me = useMe();
  if (members.isLoading) return <Loading />;
  const p = members.data?.find((m) => m.id === id);
  if (!p) return <><BackButton to="/leaders" /><p className="empty">This person isn't on the team.</p></>;
  const group = groups.data?.find((g) => g.id === p.groupId)?.name ?? "";
  const canSetPhoto = me.member.role === "admin" || (isStaff(me.member.role) && p.role !== "admin");

  return (
    <>
      <BackButton />
      <div className="card center">
        <Avatar m={p} size="lg" />
        <h1 style={{ fontSize: 22 }}>{p.name}</h1>
        <div className="meta">{ROLE_LABEL[p.role]}{p.title ? ` · ${p.title}` : ""}</div>
        {canSetPhoto && <PhotoButtons m={p} />}
        <div style={{ marginTop: 8 }}>Last connected <LastBadge iso={last.data?.[p.id]} /></div>
      </div>
      <div className="card">
        <dl className="kv">
          <dt>Group</dt><dd>{group || "—"}</dd>
          <dt>Phone</dt><dd>{p.phone ? <a href={`tel:+${p.phone}`}>{formatPhone(p.phone)}</a> : "—"}</dd>
          {p.email ? <><dt>Email</dt><dd><a href={`mailto:${p.email}`}>{p.email}</a></dd></> : null}
          <dt>Serving since</dt><dd>{monthYear(p.servingSince) || "—"}</dd>
          <dt>Availability</dt><dd>{p.availability || "—"}</dd>
          <dt>Signed in</dt><dd>{p.joined ? "Yes" : "Not yet"}</dd>
        </dl>
      </div>
      {p.role === "leader" && <ContactAccess p={p} />}
      <MessageButton p={p} />
      <button className="btn full" onClick={() => setLogging(true)}>
        <Icon name="mic" size={18} style={{ verticalAlign: -3 }} /> Log a check-in
      </button>
      <h2>Check-in notes <span className="badge b-b">Staff &amp; coordinators only</span></h2>
      {notes.isLoading ? <Loading /> : notes.data?.length ? notes.data.map((n) => (
        <div className="card" key={n.id}>
          <div className="row"><div className="grow ttl">{n.topic}</div><span className="meta" title={relTime(n.createdAt)}>{shortDate(n.createdAt)}</span></div>
          <p style={{ margin: "6px 0" }}>{n.summary}</p>
          {n.followUp && <div className="meta">Follow-up: {n.followUp}</div>}
          {n.byName && <div className="meta">by {n.byName}</div>}
        </div>
      )) : <p className="sub">No check-ins yet.</p>}
      <ManagePerson p={p} />
      {logging && <CheckinSheet about={p} onClose={() => setLogging(false)} />}
    </>
  );
}
