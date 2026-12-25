// Team chats: everyone, announcements, one per group (boys and girls apart), coordinators, and direct messages.
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useMe } from "../auth/AuthProvider";
import { api, type Chat } from "../data";
import { chatKeys, useAction, useChatMessages, useChats, useMemberLookup, useMembers, useNotBlocked } from "../data/hooks";
import { firstName, relTime } from "../lib/format";
import { Avatar, BackButton, ErrorNote, Loading, MicButton } from "../components/bits";
import { Icon } from "../components/Icon";
import { PostMenu } from "../components/PostMenu";
import { Sheet } from "../components/Sheet";
import { SayItSheet } from "../voice/flows";

const ORDER: Record<Chat["kind"], number> = { announcements: 0, all: 1, group: 2, coordinators: 3, direct: 4 };
const ABOUT: Record<Chat["kind"], string> = {
  announcements: "From staff to everyone", all: "The whole team", group: "Leaders and coordinators in this group",
  coordinators: "Coordinators and staff", direct: "Just the two of you",
};

/** New messages show up right away: the live backend pushes them; the demo checks every few seconds. */
function useLiveChats() {
  const qc = useQueryClient();
  useEffect(() => api.onChatActivity(() => {
    void qc.invalidateQueries({ queryKey: chatKeys.list });
    void qc.invalidateQueries({ queryKey: ["chatMessages"] });
  }), [qc]);
}

export function useUnreadChats() {
  const chats = useChats();
  return (chats.data ?? []).reduce((a, c) => a + c.unread, 0);
}

export function Chats() {
  useLiveChats();
  const chats = useChats();
  const who = useMemberLookup();
  const [picking, setPicking] = useState(false);
  const notBlocked = useNotBlocked();
  const list = [...(chats.data ?? [])].map((c) => (notBlocked({ byMemberId: c.lastByMemberId }) ? c : { ...c, lastBody: "", lastByMemberId: null })).filter((c) => c.kind !== "direct" || notBlocked({ byMemberId: c.otherMemberId })).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (b.lastAt ?? "").localeCompare(a.lastAt ?? "") || a.name.localeCompare(b.name));
  const team = list.filter((c) => c.kind !== "direct");
  const direct = list.filter((c) => c.kind === "direct");

  const row = (c: Chat) => (
    <Link key={c.id} className="li" to={`/chats/${c.id}`}>
      {c.kind === "direct" ? <Avatar m={who(c.otherMemberId)} /> : <span className="av" style={{ background: "var(--priSoft)", color: "var(--priText)" }}><Icon name={c.kind === "announcements" ? "alert" : "chat"} size={20} /></span>}
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="ttl">{c.name}</div>
        <div className="meta" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {c.lastBody ? `${c.lastByMemberId ? firstName(who(c.lastByMemberId)?.name ?? "") + ": " : ""}${c.lastBody}` : ABOUT[c.kind]}
        </div>
      </div>
      <div style={{ textAlign: "right" }}>
        {c.lastAt && <div className="meta">{relTime(c.lastAt)}</div>}
        {c.unread > 0 && <span className="badge b-o">{c.unread}</span>}
      </div>
    </Link>
  );

  return (
    <>
      <h1>Chats</h1>
      <p className="sub">Talk with your team. Boys' and girls' groups each have their own chat.</p>
      {chats.isLoading ? <Loading /> : <div className="list">{team.map(row)}</div>}
      <ErrorNote error={chats.error} />
      <h2>Direct messages <button className="link" onClick={() => setPicking(true)}>New message</button></h2>
      {direct.length ? <div className="list">{direct.map(row)}</div> : <p className="sub">No direct messages yet.</p>}
      {picking && <PickPerson onClose={() => setPicking(false)} />}
    </>
  );
}

function PickPerson({ onClose }: { onClose: () => void }) {
  const { member } = useMe();
  const members = useMembers();
  const nav = useNavigate();
  const open = useAction((id: string) => api.openDirectChat(id), [chatKeys.list]);
  const people = (members.data ?? []).filter((m) => m.id !== member.id);
  return (
    <Sheet title="Message someone" onClose={onClose}>
      <div className="list" style={{ maxHeight: "60vh", overflow: "auto" }}>
        {people.map((m) => (
          <button key={m.id} className="li" disabled={open.isPending} onClick={() => open.mutate(m.id, { onSuccess: (chatId) => nav(`/chats/${chatId}`) })}>
            <Avatar m={m} /><div className="grow"><div className="ttl">{m.name}</div><div className="meta">{m.title}</div></div>
          </button>
        ))}
      </div>
      <ErrorNote error={open.error} />
    </Sheet>
  );
}

export function ChatView() {
  useLiveChats();
  const { id = "" } = useParams();
  const { member } = useMe();
  const chats = useChats();
  const msgs = useChatMessages(id);
  const who = useMemberLookup();
  const [text, setText] = useState("");
  const [voice, setVoice] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const chat = chats.data?.find((c) => c.id === id);
  const send = useAction((body: string) => api.sendChat(id, body), [chatKeys.messages(id), chatKeys.list]);
  const read = useAction(() => api.markChatRead(id), [chatKeys.list]);
  const shown = (msgs.data ?? []).filter(useNotBlocked());
  const count = shown.length;

  useEffect(() => {
    if (count) {
      read.mutate(undefined);
      end.current?.scrollIntoView({ block: "end" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, count]);

  if (chats.isLoading) return <Loading />;
  if (!chat) return <><BackButton to="/chats" /><p className="sub">This chat isn't available to you.</p></>;

  return (
    <>
      <BackButton to="/chats" />
      <h1>{chat.name}</h1>
      <p className="sub">{ABOUT[chat.kind]}</p>
      {msgs.isLoading ? <Loading /> : count ? shown.map((m) => {
        const by = who(m.byMemberId);
        const mine = m.byMemberId === member.id;
        return (
          <div key={m.id} className={`msg ${mine ? "me" : ""}`}>
            {!mine && <Avatar m={by} />}
            <div className="bub"><div className="who">{mine ? "You" : by?.name ?? "Someone"} · {relTime(m.createdAt)}</div>{m.body}</div>
            <PostMenu kind="chat" id={m.id} byMemberId={m.byMemberId} />
          </div>
        );
      }) : <p className="sub">No messages yet. Say hi!</p>}
      <div ref={end} />
      <ErrorNote error={send.error} />
      {chat.canPost ? (
        <form className="row" style={{ marginTop: 8 }} onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send.mutate(text.trim(), { onSuccess: () => setText("") });
        }}>
          <input className="grow" aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${chat.name}`}
            style={{ border: "1.5px solid var(--line)", background: "var(--card)", borderRadius: 99, padding: "12px 16px", fontSize: 16 }} />
          <button className="btn sm" disabled={!text.trim() || send.isPending}>Send</button>
          <MicButton small label="Send a voice message" onClick={() => setVoice(true)} />
        </form>
      ) : <p className="note">Only staff post here.</p>}
      {voice && <SayItSheet title="Voice message" hint="Speak your message." onClose={() => setVoice(false)}
        onUse={(t) => send.mutate(t)} />}
    </>
  );
}
