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

export function App() {
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  if (!me) return <SignIn />;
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
          <Route path="more" element={<More />} />
          <Route path="profile" element={<Profile />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
