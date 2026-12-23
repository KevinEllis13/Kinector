// The "⋯" on a message, win or reply: report it, block the person, or delete it.
import { useState } from "react";
import { useMe } from "../auth/AuthProvider";
import { api, type ReportKind } from "../data";
import { chatKeys, keys, useAction, useMemberLookup } from "../data/hooks";
import { firstName, isStaff } from "../lib/format";
import { ErrorNote } from "./bits";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

const REASONS = ["Mean or bullying", "Offensive or sexual", "Threat or safety concern", "Private information", "Spam or something else"];

export function PostMenu({ kind, id, byMemberId }: { kind: ReportKind; id: string; byMemberId: string | null }) {
  const { member } = useMe();
  const who = useMemberLookup()(byMemberId);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"menu" | "report" | "block" | "delete">("menu");
  const refresh = [chatKeys.list, ["chatMessages"], keys.wins, ["reports"], keys.blocks] as const;
  const report = useAction((reason: string) => api.report({ kind, item: id, reason }), refresh);
  const block = useAction((mid: string) => api.setBlock(mid, true), refresh);
  const remove = useAction(() => (kind === "win" ? api.deleteWin(id) : api.deleteMessage(id)), refresh);

  const mine = byMemberId === member.id;
  const canDelete = kind !== "reply" && (mine || isStaff(member.role));
  if (mine && !canDelete) return null;
  const close = () => { setOpen(false); setStep("menu"); };
  const done = (msg: string) => ({ onSuccess: () => { close(); toast(msg); } });
  const name = firstName(who?.name ?? "this person");
  const thing = kind === "win" ? "win" : "message";

  return (
    <>
      <button className="dots" aria-label={`Options for this ${thing}`} onClick={() => setOpen(true)}><Icon name="more" size={18} /></button>
      {open && (
        <Sheet title={step === "report" ? "What's wrong with it?" : step === "block" ? `Block ${name}?` : step === "delete" ? `Delete this ${thing}?` : "Options"} onClose={close}>
          {step === "menu" && (
            <div className="list" style={{ marginTop: 10 }}>
              {!mine && <button className="li" onClick={() => setStep("report")}>Report this {thing}</button>}
              {!mine && who && <button className="li" onClick={() => setStep("block")}>Block {name}</button>}
              {canDelete && <button className="li" style={{ color: "var(--red)" }} onClick={() => setStep("delete")}>Delete this {thing}</button>}
            </div>
          )}
          {step === "report" && (
            <>
              <p className="meta">Your team's staff and Kinector see the report. {name === "this person" ? "The person" : name} isn't told who sent it. If anyone is in danger, call 911 first.</p>
              <div className="list">
                {REASONS.map((r) => <button key={r} className="li" disabled={report.isPending} onClick={() => report.mutate(r, done("Reported. Thank you."))}>{r}</button>)}
              </div>
            </>
          )}
          {step === "block" && who && (
            <>
              <p>You won't see {name}'s messages or wins, and you won't be able to send each other direct messages. {name} isn't told. You can undo this in My profile.</p>
              <button className="btn full" disabled={block.isPending} onClick={() => block.mutate(who.id, done(`${name} is blocked`))}>Block {name}</button>
            </>
          )}
          {step === "delete" && (
            <>
              <p>It's removed for everyone and can't be brought back.</p>
              <button className="btn full danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined, done("Deleted"))}>Delete</button>
            </>
          )}
          <ErrorNote error={report.error ?? block.error ?? remove.error} />
        </Sheet>
      )}
    </>
  );
}
