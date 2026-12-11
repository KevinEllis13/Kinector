// Features a team's main admin can switch off in Settings, so small teams keep it simple.
// Anything not listed here (problems, leaders, check-ins) is always on.
import type { Church, Feature } from "../data/types";

export const FEATURES: { key: Feature; label: string; about: string }[] = [
  { key: "chats", label: "Team chats", about: "Group chats and direct messages" },
  { key: "texts", label: "Group texts", about: "Texting people and families who don't use the app" },
  { key: "assistant", label: "AI assistant", about: "Drafts replies, check-ins and emails for staff" },
  { key: "packs", label: "Weekly packs", about: "Leader guides, the training video pop-up and leader questions" },
  { key: "focus", label: "Focus this week", about: "The top things everyone should focus on" },
  { key: "attendance", label: "Attendance", about: "Rosters, headcounts and missing alerts" },
  { key: "calendar", label: "Calendar", about: "Events and RSVPs, and this week's events on Home" },
  { key: "tasks", label: "Tasks", about: "To-dos you assign" },
  { key: "goals", label: "Goals", about: "Yearly goals and progress" },
  { key: "wins", label: "Wins", about: "Sharing wins to encourage the team" },
  { key: "photos", label: "Photos", about: "Photos on problems and wins, with name tags blurred" },
];

export const isOn = (church: Church, f: Feature) => church.features?.[f] !== false;
