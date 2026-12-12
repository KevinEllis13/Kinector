// Plans and prices. Change prices here; nothing else needs to change.
import type { OrgType, Plan } from "../data/types";

export interface PlanInfo {
  key: Plan;
  name: string;
  monthly: number; // dollars per month, 0 = free
  people: number | null; // most people on the team, null = no limit
  pitch: string;
  includes: string[];
  custom?: boolean; // priced per deal: "Contact us"
}

export const PLANS: PlanInfo[] = [
  { key: "free", name: "Free", monthly: 0, people: 10, pitch: "Try it with a small team",
    includes: ["Problems, leaders and check-ins", "Wins and team chats", "Calendar and tasks"] },
  { key: "starter", name: "Starter", monthly: 59, people: 25, pitch: "For one small ministry or team",
    includes: ["Everything in Free", "Weekly packs and training videos", "Attendance and goals"] },
  { key: "team", name: "Team", monthly: 119, people: 75, pitch: "For a full ministry team",
    includes: ["Everything in Starter", "AI assistant and voice summaries", "Photos with name tags blurred", "Focus this week and leader questions"] },
  { key: "growth", name: "Growth", monthly: 199, people: 150, pitch: "For growing ministries",
    includes: ["Everything in Team", "Group texts: 2,500 a month", "Texts to students and parents"] },
  { key: "church", name: "Church", monthly: 349, people: 400, pitch: "For a whole church or organization",
    includes: ["Everything in Growth", "Group texts: 6,000 a month", "More than one ministry or department", "Priority help"] },
  { key: "enterprise", name: "Enterprise", monthly: 0, people: null, custom: true, pitch: "For multi-campus churches and large organizations",
    includes: ["Everything in Church", "Unlimited people", "Custom text amounts", "Setup help and training for your staff"] },
];

/** Group texts included each month. Keep in step with text_allowance() in the database. */
export const TEXTS: Record<Plan, number> = { free: 0, starter: 0, team: 0, growth: 2500, church: 6000, enterprise: 10000 };

export const FOUNDING_OFF = 0.5; // founding teams: half off for life
export const PER_PERSON = 12; // businesses can pay per person per month instead

/** A year costs 10 months: two months free. */
export const yearly = (p: PlanInfo) => p.monthly * 10;
export const planOf = (key: Plan | undefined) => PLANS.find((p) => p.key === (key ?? "free")) ?? PLANS[0];
export const usesPerPerson = (type: OrgType) => type === "business";

export function money(n: number) {
  return n % 1 === 0 ? `$${n}` : `$${n.toFixed(2)}`;
}

/** How full the team is on its plan, for the "8 of 10 people" line. */
export function seats(plan: PlanInfo, count: number) {
  if (plan.people == null) return { label: `${count} people`, over: false, near: false };
  return { label: `${count} of ${plan.people} people`, over: count > plan.people, near: count >= plan.people * 0.8 };
}
