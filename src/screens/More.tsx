import { NotificationSettings } from "../components/Notifications";
import { PhotoButtons } from "../photos/ProfilePhoto";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth, useFeatures, useMe, useWords } from "../auth/AuthProvider";
import { api } from "../data";
import { keys, useAction, useGroups } from "../data/hooks";
import { formatPhone, isOversight, isStaff, ROLE_LABEL } from "../lib/format";
import { Avatar, ErrorNote } from "../components/bits";
import { Icon } from "../components/Icon";
import { Cap } from "../lib/words";
import { useToast } from "../components/Toast";
import { resetDemo, setDemoOrgType } from "../data/demo";
import type { OrgType } from "../data";
import { ORG_TYPES, WORDS } from "../lib/words";

export function More() {
  const words = useWords();
  const { member, church } = useMe();
  const { signOut } = useAuth();
  const f = useFeatures();
  return (
    <>
      <h1>More</h1>
      <div className="more">
        {f.packs && <Link to="/week"><Icon name="book" />Weekly pack<span>{isOversight(member.role) ? "Write and send" : "Guide, video, content"}</span></Link>}
        {f.attendance && <Link to="/attendance"><Icon name="roll" />Attendance<span>{isOversight(member.role) ? "Trends and missing" : "Check off your group"}</span></Link>}
        {f.assistant && isStaff(member.role) && <Link to="/assistant"><Icon name="sms" />Assistant<span>AI drafts texts and emails</span></Link>}
        {f.texts && isStaff(member.role) && <Link to="/texts"><Icon name="sms" />Group texts<span>{Cap(words.people)} and {words.families}</span></Link>}
        {!isStaff(member.role) && (member.role === "coordinator" || member.canSeeContacts) &&
          <Link to="/families"><Icon name="phone" />Family numbers<span>{member.role === "coordinator" ? `Your group's ${words.families}` : `Your ${words.people}' ${words.families}`}</span></Link>}
        {f.tasks && <Link to="/tasks"><Icon name="task" />Tasks<span>{isOversight(member.role) ? "Assign and check off" : "Your to-dos"}</span></Link>}
        {f.calendar && <Link to="/calendar"><Icon name="cal" />Calendar<span>Events and RSVPs</span></Link>}
        {f.goals && <Link to="/goals"><Icon name="goal" />Goals<span>Progress this year</span></Link>}
        {f.wins && <Link to="/wins"><Icon name="star" />Wins<span>Encourage the team</span></Link>}
        {member.role === "admin" && <Link to="/settings"><Icon name="grid" />Settings<span>Turn features on or off</span></Link>}
        {member.role === "admin" && <Link to="/plans"><Icon name="star" />Plan<span>Prices and your plan</span></Link>}
        {member.role === "admin" && <Link to="/groups"><Icon name="people" />Groups<span>Name your team's groups</span></Link>}
        <Link to="/profile"><Icon name="user" />My profile<span>Name, availability</span></Link>
      </div>
      <h2>Your {words.org}</h2>
      <div className="card" style={{ fontSize: 15 }}>
        <b>{church.name}</b> · {church.ministry}<br />
        <span className="meta">Each team has its own private account. Nobody outside it can see anything here.</span>
      </div>
      <button className="btn line full" onClick={signOut}>Sign out</button>
      {api.mode === "demo" && <DemoTypePicker />}
      {api.mode === "demo" && (
        <button className="btn ghost full" style={{ marginTop: 8 }} onClick={async () => { resetDemo(); await signOut(); }}>
          Reset the demo's sample data
        </button>
      )}
      <p className="note center" style={{ marginTop: 16 }}>Kinector · signed in as {member.name} ({ROLE_LABEL[member.role]})</p>
    </>
  );
}

/** Demo only: see how the app reads for a sports team, school, nonprofit… */
function DemoTypePicker() {
  const { church } = useMe();
  return (
    <div className="field" style={{ marginTop: 16 }}>
      <label htmlFor="demo-type">Demo: preview as a different kind of team</label>
      <select id="demo-type" value={church.type} onChange={(e) => { setDemoOrgType(e.target.value as OrgType); window.location.reload(); }}>
        {ORG_TYPES.map((t) => <option key={t} value={t}>{WORDS[t].typeLabel}</option>)}
      </select>
    </div>
  );
}

export function Profile() {
  const { member } = useMe();
  const { setMe, me } = useAuth();
  const groups = useGroups();
  const toast = useToast();
  const [f, setF] = useState({ name: member.name, title: member.title, availability: member.availability });
  const save = useAction(async () => {
    const m = await api.updateMyProfile({ name: f.name.trim(), title: f.title.trim(), availability: f.availability });
    if (me) setMe({ ...me, member: m });
  }, [keys.members]);
  const group = groups.data?.find((g) => g.id === member.groupId)?.name;

  return (
    <>
      <h1>My profile</h1>
      <div className="card center">
        <Avatar m={member} size="lg" />
        <div className="ttl">{member.name}</div>
        <div className="meta">{ROLE_LABEL[member.role]}{group ? ` · ${group}` : ""}</div>
        <PhotoButtons m={member} mine onSaved={(m) => me && setMe({ ...me, member: m })} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(undefined, { onSuccess: () => toast("Profile saved") }); }}>
        <div className="field"><label htmlFor="pf-name">Name</label>
          <input id="pf-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="field"><label htmlFor="pf-title">What you lead</label>
          <input id="pf-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="9th grade guys" /></div>
        <div className="field"><label htmlFor="pf-av">Availability</label>
          <select id="pf-av" value={f.availability} onChange={(e) => setF({ ...f, availability: e.target.value })}>
            {["", "Every Wednesday", "Every other week", "Taking a break"].map((a) => <option key={a} value={a}>{a || "Not set"}</option>)}
          </select></div>
        <div className="card"><dl className="kv"><dt>Phone</dt><dd>{formatPhone(member.phone)}</dd></dl>
          <p className="note" style={{ margin: "6px 0 0" }}>You sign in with this number. Ask staff to change it.</p></div>
        <ErrorNote error={save.error} />
        <button className="btn full" disabled={save.isPending || !f.name.trim()}>{save.isPending ? "Saving…" : "Save"}</button>
      </form>
      <h2>Notifications</h2>
      <NotificationSettings />
    </>
  );
}
