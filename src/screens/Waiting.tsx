// A new team waits here until Kinector approves it. They can still ask a question.
import { useAuth, useMe } from "../auth/AuthProvider";
import { DeleteAccount } from "./Account";
import { AskHelp } from "./Help";

export function Waiting() {
  const { church } = useMe();
  const { signOut } = useAuth();
  const declined = church.status === "declined";
  return (
    <main style={{ maxWidth: 520, margin: "0 auto", padding: "40px 18px" }}>
      <img src="./icon.svg" alt="" width={64} height={64} style={{ borderRadius: 16, display: "block", margin: "0 auto 12px" }} />
      <h1 style={{ textAlign: "center" }}>{declined ? "This team isn't active" : "Thanks! You're almost in"}</h1>
      <p className="sub" style={{ textAlign: "center" }}>
        {declined
          ? `${church.name} isn't turned on right now. Ask us below if you think that's a mistake.`
          : `We're setting up ${church.name}. You'll be able to use Kinector as soon as we approve your team, usually within a day.`}
      </p>
      <h2>Questions while you wait?</h2>
      <AskHelp />
      <button className="btn line full" onClick={signOut}>Sign out</button>
      <DeleteAccount />
    </main>
  );
}
