import { NotificationSettings } from "../components/Notifications";
import { PhotoButtons } from "../photos/ProfilePhoto";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth, useFeatures, useMe, useWords } from "../auth/AuthProvider";
import { api } from "../data";
import { keys, useAction, useGroups } from "../data/hooks";
import { formatPhone, isOversight, isStaff, ROLE_LABEL } from "../lib/format";
import { Avatar, ErrorNote } from "../components/bits";
import { Icon, type IconName } from "../components/Icon";
import { Cap } from "../lib/words";
import { AiSetting } from "../components/AiConsent";
import { isNativeApp } from "../lib/native";
import { BlockedPeople, DeleteAccount, PolicyLinks } from "./Account";
import { useToast } from "../components/Toast";
import { resetDemo, setDemoOrgType } from "../data/demo";
import type { OrgType } from "../data";
import { ORG_TYPES, WORDS } from "../lib/words";

/** The pages under More, for this person (role and feature switches). The computer sidebar uses them too. */
export function useMoreItems(): [string, IconName, string, string][] {
  const words = useWords();
  const { member, isOwner } = useMe();
  const f = useFeatures();
  const items: ([string, IconName, string, string] | false)[] = [
    f.packs && ["/week", "book", "Weekly pack", isOversight(member.role) ? "Write and send" : "Guide, video, content"],
    f.attendance && ["/attendance", "roll", "Attendance", isOversight(member.role) ? "Trends and missing" : "Check off your group"],
    f.assistant && isStaff(member.role) && ["/assistant", "sms", "Assistant", "AI drafts texts and emails"],
    f.texts && isStaff(member.role) && ["/texts", "sms", "Group texts", `${Cap(words.people)} and ${words.families}`],
    !isStaff(member.role) && (member.role === "coordinator" || member.canSeeContacts) &&
      ["/families", "phone", "Family numbers", member.role === "coordinator" ? `Your group's ${words.families}` : `Your ${words.people}' ${words.families}`],
    f.tasks && ["/tasks", "task", "Tasks", isOversight(member.role) ? "Assign and check off" : "Your to-dos"],
    f.calendar && ["/calendar", "cal", "Calendar", "Events and RSVPs"],
    f.goals && ["/goals", "goal", "Goals", "Progress this year"],
    f.wins && ["/wins", "star", "Wins", "Encourage the team"],
    member.role === "admin" && ["/settings", "grid", "Settings", "Turn features on or off"],
    isStaff(member.role) && ["/reports", "alert", "Reports", "Posts someone flagged"],
    !isNativeApp && member.role === "admin" && ["/plans", "star", "Plan", "Prices and your plan"],
    member.role === "admin" && ["/groups", "people", "Groups", "Name your team's groups"],
    ["/profile", "user", "My profile", "Photo, notifications, account"],
    ["/help", "chat", "Help", "Ask the Kinector team"],
    !!isOwner && ["/owner", "grid", "Owner console", "Teams, requests, help"],
  ];
  return items.filter((i): i is [string, IconName, string, string] => !!i);
}

export function More() {
  const words = useWords();
  const { member, church } = useMe();
  const { signOut } = useAuth();
  const items = useMoreItems();
  return (
    <>
      <h1>More</h1>
      <div className="more">
        {items.map(([to, icon, label, about]) => <Link key={to} to={to}><Icon name={icon} />{label}<span>{about}</span></Link>)}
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
  const { setMe, me, signOut } = useAuth();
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
        <div className="card"><dl className="kv"><dt>{member.phone ? "Phone" : "Email"}</dt><dd>{member.phone ? formatPhone(member.phone) : member.email}</dd></dl>
          {member.phone && member.email ? <dl className="kv"><dt>Email</dt><dd>{member.email}</dd></dl> : null}
          <p className="note" style={{ margin: "6px 0 0" }}>You sign in with a code sent here. Ask staff to change it.</p></div>
        <ErrorNote error={save.error} />
        <button className="btn full" disabled={save.isPending || !f.name.trim()}>{save.isPending ? "Saving…" : "Save"}</button>
      </form>
      <h2>Notifications</h2>
      <NotificationSettings />
      <h2>AI</h2>
      <AiSetting />
      <BlockedPeople />
      <h2>Account</h2>
      <button className="btn line full" onClick={signOut}>Sign out</button>
      <DeleteAccount />
      <PolicyLinks />
    </>
  );
}
