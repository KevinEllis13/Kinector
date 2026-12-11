import { NavLink, Outlet } from "react-router-dom";
import { useFeatures, useMe } from "../auth/AuthProvider";
import { api } from "../data";
import { useProblems } from "../data/hooks";
import { isOversight } from "../lib/format";
import { Avatar } from "./bits";
import { Icon, type IconName } from "./Icon";
import { useUnreadChats } from "../screens/Chats";
import { useMoreItems } from "../screens/More";

export function Shell() {
  const { member, church } = useMe();
  const { data: problems } = useProblems();
  const open = (problems ?? []).filter((p) => p.status !== "Resolved").length;
  const unread = useUnreadChats();
  const f = useFeatures();

  const all: ([string, IconName, string, number?] | false)[] = isOversight(member.role)
    ? [["/", "home", "Home"], ["/leaders", "people", "Leaders"], f.chats && ["/chats", "chat", "Chats", unread], ["/problems", "alert", "Problems", open], ["/more", "grid", "More"]]
    : [["/", "home", "Home"], f.packs && ["/week", "book", "This week"], f.chats && ["/chats", "chat", "Chats", unread], ["/problems", "alert", "Problems"], ["/more", "grid", "More"]];
  const tabs = all.filter((t): t is [string, IconName, string, number?] => !!t);
  const tabPaths = new Set(tabs.map(([to]) => to));
  const more = useMoreItems().filter(([to]) => !tabPaths.has(to));

  return (
    <>
      <header className="top">
        <div className="brand">
          <div className="row">
            <img src="./icon.svg" alt="" width={34} height={34} style={{ borderRadius: 10, background: "#fff" }} />
            <div>
              <b>Kinector</b>
              <small>{church.name} · {church.ministry}</small>
            </div>
          </div>
          <NavLink to="/profile" aria-label="My profile"><Avatar m={member} size="sm" /></NavLink>
        </div>
      </header>
      {api.mode === "demo" && <div className="demo">Demo · sample data saved on this device only</div>}
      {/* On a computer: a sidebar with every page instead of the bottom tabs */}
      <aside className="side" aria-label="Pages">
        {tabs.filter(([to]) => to !== "/more").map(([to, icon, label, n]) => (
          <NavLink key={to} to={to} end={to === "/"}>
            <Icon name={icon} /><span className="grow">{label}</span>{n ? <span className="dot" aria-label={`${n} new`}>{n}</span> : null}
          </NavLink>
        ))}
        <div className="side-h">More</div>
        {more.map(([to, icon, label]) => <NavLink key={to} to={to}><Icon name={icon} /><span className="grow">{label}</span></NavLink>)}
      </aside>
      <main><Outlet /></main>
      <nav className="nav" style={{ gridTemplateColumns: `repeat(${tabs.length},minmax(0,1fr))` }}>
        {tabs.map(([to, icon, label, n]) => (
          <NavLink key={to} to={to} end={to === "/"}>
            <Icon name={icon} />{label}{n ? <span className="dot" aria-label={`${n} new`}>{n}</span> : null}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
