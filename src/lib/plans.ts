// Plans and prices. Change prices here; nothing else needs to change.
import type { OrgType, Plan } from "../data/types";

export interface PlanInfo {
  key: Plan;
  name: string;
  monthly: number; // dollars per month, 0 = free
  people: number | null; // most people on the team, null = no limit
  pitch: string;
  includes: string[];
}

export const PLANS: PlanInfo[] = [
  { key: "free", name: "Free", monthly: 0, people: 10, pitch: "Try it with a small team",
    includes: ["Problems, leaders and check-ins", "Wins and team chats", "Calendar and tasks"] },
  { key: "starter", name: "Starter", monthly: 29, people: 40, pitch: "For one ministry or team",
    includes: ["Everything in Free", "Weekly packs and training videos", "Attendance and goals"] },
  { key: "growth", name: "Growth", monthly: 59, people: 100, pitch: "For growing teams",
    includes: ["Everything in Starter", "Group texts: 1,500 a month", "AI assistant and voice summaries", "Photos with name tags blurred"] },
  { key: "unlimited", name: "Unlimited", monthly: 119, people: null, pitch: "For a whole church or organization",
    includes: ["Everything in Growth", "Unlimited people", "Group texts: 4,000 a month", "More than one ministry or department", "Priority help"] },
];

/** Group texts included each month. Keep in step with text_allowance() in the database. */
export const TEXTS: Record<Plan, number> = { free: 0, starter: 0, growth: 1500, unlimited: 4000 };

export const FOUNDING_OFF = 0.5; // founding teams: half off for life
export const PER_PERSON = 6; // businesses can pay per person per month instead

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
