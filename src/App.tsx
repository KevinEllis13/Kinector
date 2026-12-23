import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthProvider";
import { Shell } from "./components/Shell";
import { Loading } from "./components/bits";
import { Home } from "./screens/Home";
import { LeaderProfile, Leaders } from "./screens/Leaders";
import { More, Profile } from "./screens/More";
import { ProblemView, Problems } from "./screens/Problems";
import { SignIn } from "./screens/SignIn";
import { Wins } from "./screens/Wins";
import { PackEditor, PackView, Week } from "./screens/Packs";
import { Attendance } from "./screens/Attendance";
import { Groups } from "./screens/Groups";
import { Calendar, Tasks } from "./screens/Plan";
import { Goals } from "./screens/Goals";
import { Assistant } from "./screens/Assistant";
import { Settings } from "./screens/Settings";
import { Plans } from "./screens/Plans";
import { ChatView, Chats } from "./screens/Chats";
import { Families, TextReplies, Texts, TextThreadView } from "./screens/Texts";
import { Reports } from "./screens/Reports";
import { isNativeApp } from "./lib/native";
import { Help, HelpThread } from "./screens/Help";
import { Owner } from "./screens/Owner";
import { Waiting } from "./screens/Waiting";

export function App() {
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  if (!me) return <SignIn />;
  if (me.church.status && me.church.status !== "approved" && !me.isOwner) return <Waiting />;
  return (
    <HashRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="leaders" element={<Leaders />} />
          <Route path="leaders/:id" element={<LeaderProfile />} />
          <Route path="problems" element={<Problems />} />
          <Route path="problems/:id" element={<ProblemView />} />
          <Route path="wins" element={<Wins />} />
          <Route path="week" element={<Week />} />
          <Route path="packs/new" element={<PackEditor />} />
          <Route path="packs/:id" element={<PackView />} />
          <Route path="packs/:id/edit" element={<PackEditor />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="texts" element={<Texts />} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="settings" element={<Settings />} />
          {/* Paying happens on the website only; the iPhone app has no prices or checkout */}
          {!isNativeApp && <Route path="plans" element={<Plans />} />}
          <Route path="reports" element={<Reports />} />
          <Route path="texts/replies" element={<TextReplies />} />
          <Route path="texts/to/:phone" element={<TextThreadView />} />
          <Route path="texts/families" element={<Families />} />
          <Route path="families" element={<Families />} />
          <Route path="chats" element={<Chats />} />
          <Route path="chats/:id" element={<ChatView />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="goals" element={<Goals />} />
          <Route path="groups" element={<Groups />} />
          <Route path="more" element={<More />} />
          <Route path="profile" element={<Profile />} />
          <Route path="help" element={<Help />} />
          <Route path="help/:id" element={<HelpThread />} />
          <Route path="owner" element={<Owner />} />
          <Route path="owner/help/:id" element={<HelpThread owner />} />
          <Route path="owner/:tab" element={<Owner />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
