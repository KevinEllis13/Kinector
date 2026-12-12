// Admins name the groups people belong to (HS Boys, Varsity, Team A...). Each group gets its own chat.
import { useState } from "react";
import { useMe } from "../auth/AuthProvider";
import { api, type Group } from "../data";
import { keys, useAction, useGroups } from "../data/hooks";
import { BackButton, ErrorNote, Loading } from "../components/bits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";

export function Groups() {
  const { member } = useMe();
  const groups = useGroups();
  const [edit, setEdit] = useState<Group | "new" | null>(null);
  if (member.role !== "admin") return <><BackButton to="/more" /><h1>Groups</h1><p className="sub">Only the admin can change groups.</p></>;
  return (
    <>
      <BackButton to="/more" />
      <h1>Groups</h1>
      <p className="sub">Everyone on the team belongs to one group. Each group has its own chat, and coordinators see only their own group's people.</p>
      {groups.isLoading ? <Loading /> : (
        <div className="list">
          {(groups.data ?? []).map((g) => (
            <button key={g.id} className="li" onClick={() => setEdit(g)}>
              <div className="grow"><div className="ttl">{g.name}</div><div className="meta">{[g.division, g.isOpen ? "Open" : "Not started yet"].filter(Boolean).join(" · ")}</div></div>
              <Icon name="chev" size={18} />
            </button>
          ))}
        </div>
      )}
      <ErrorNote error={groups.error} />
      <button className="btn ghost full" style={{ marginTop: 12 }} onClick={() => setEdit("new")}><Icon name="plus" size={18} style={{ verticalAlign: -3 }} /> Add a group</button>
      {edit && <GroupSheet group={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function GroupSheet({ group, onClose }: { group?: Group; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: group?.name ?? "", division: group?.division ?? "", isOpen: group?.isOpen ?? true });
  const save = useAction(() => api.saveGroup({ ...f, name: f.name.trim() }, group?.id), [keys.groups, ["chats"]]);
  return (
    <Sheet title={group ? "Edit group" : "New group"} onClose={onClose}>
      <div className="field"><label htmlFor="gr-name">Name</label>
        <input id="gr-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="HS Boys, Varsity, Team A…" /></div>
      <div className="field"><label htmlFor="gr-div">Level (for school-age teams)</label>
        <select id="gr-div" value={f.division} onChange={(e) => setF({ ...f, division: e.target.value })}>
          <option value="">None</option><option>High School</option><option>Middle School</option>
        </select></div>
      <label className="row" style={{ fontSize: 15, marginBottom: 12 }}>
        <input type="checkbox" checked={f.isOpen} onChange={(e) => setF({ ...f, isOpen: e.target.checked })} /> Open (people can be added and it shows in lists)
      </label>
      <ErrorNote error={save.error} />
      <button className="btn full" disabled={save.isPending || !f.name.trim()}
        onClick={() => save.mutate(undefined, { onSuccess: () => { toast("Group saved"); onClose(); } })}>{save.isPending ? "Saving…" : "Save"}</button>
    </Sheet>
  );
}
