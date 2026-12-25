// Under My profile: people you've blocked, and deleting your account for good.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../data";
import { chatKeys, keys, useAction, useBlocks, useMemberLookup } from "../data/hooks";
import { ErrorNote, Loading } from "../components/bits";
import { Sheet } from "../components/Sheet";
import { sitePage } from "../lib/native";

export function BlockedPeople() {
  const { data } = useBlocks();
  const who = useMemberLookup();
  const undo = useAction((id: string) => api.setBlock(id, false), [keys.blocks, keys.wins, chatKeys.list, ["chatMessages"]]);
  if (!data?.length) return null;
  return (
    <>
      <h2>Blocked people</h2>
      <div className="list">
        {data.map((id) => (
          <div key={id} className="li"><div className="grow ttl">{who(id)?.name ?? "Someone who left"}</div>
            <button className="btn line sm" disabled={undo.isPending} onClick={() => undo.mutate(id)}>Unblock</button></div>
        ))}
      </div>
      <ErrorNote error={undo.error} />
    </>
  );
}

export function PolicyLinks() {
  return (
    <p className="note center" style={{ marginTop: 16 }}>
      <a href={sitePage("privacy")} target="_blank" rel="noreferrer">Privacy</a> · <a href={sitePage("terms")} target="_blank" rel="noreferrer">Terms</a> · <a href={sitePage("support")} target="_blank" rel="noreferrer">Support</a>
    </p>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn line full" style={{ marginTop: 8, color: "var(--red)" }} onClick={() => setOpen(true)}>Delete my account</button>
      {open && <DeleteSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { signedOut } = useAuth();
  const teams = useQuery({ queryKey: ["teamsOnlyIRun"], queryFn: api.teamsOnlyIRun, staleTime: 0 });
  const [typed, setTyped] = useState("");
  const del = useAction(async () => { await api.deleteAccount(teams.data!); }, []);
  const doomed = teams.data ?? [];
  return (
    <Sheet title="Delete your account?" onClose={onClose}>
      {teams.isLoading ? <Loading /> : teams.error ? <ErrorNote error={teams.error} /> : (
        <form onSubmit={(e) => { e.preventDefault(); del.mutate(undefined, { onSuccess: () => void signedOut() }); }}>
          <p>This deletes your sign-in, name, phone, email, photo, chat messages, wins, and the check-in notes about you. It happens right away and can't be undone.</p>
          <p className="meta">Problems, replies and attendance you recorded stay with your team, without your name.</p>
          {doomed.map((t) => (
            <p key={t.id} className="card urgent" style={{ fontSize: 15 }}>
              <b>{t.name} will be deleted too.</b> You're its only admin, so everything in it goes for all {t.people} {t.people === 1 ? "person" : "people"}.
              {t.paid ? " Its paid plan is canceled now, with no more charges." : ""} To keep it, make someone else an admin first (Leaders, then their name).
            </p>
          ))}
          <div className="field"><label htmlFor="del-ok">Type DELETE to confirm</label>
            <input id="del-ok" value={typed} autoCapitalize="characters" autoComplete="off" onChange={(e) => setTyped(e.target.value)} /></div>
          <ErrorNote error={del.error} />
          <button className="btn full danger" disabled={del.isPending || typed.trim().toUpperCase() !== "DELETE"}>{del.isPending ? "Deleting…" : "Delete my account"}</button>
        </form>
      )}
    </Sheet>
  );
}
