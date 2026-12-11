// Kinector works for any team. The kind of team decides a few everyday words,
// so a youth ministry sees "students and parents" and a sports club sees "athletes and parents".
import type { OrgType, SmsList } from "../data/types";

export const APP_NAME = "Kinector";
export const TAGLINE = "Kinecting your team to its mission and vision.";

export interface Words {
  typeLabel: string; // shown when choosing
  org: string; // "church", "school", "organization"
  orgExample: string;
  program: string; // label for the program/ministry name
  programExample: string;
  people: string; // the people your team serves: "students"
  families: string; // their contacts: "parents"
  splitBySchool: boolean; // Middle School / High School texting lists
  quoteLabel: string; // weekly pack field
  quoteExample: string;
  safety: string; // what to follow when someone is unsafe
}

export const WORDS: Record<OrgType, Words> = {
  church: {
    typeLabel: "Church or ministry", org: "church", orgExample: "Hope Valley Church", program: "Ministry", programExample: "Student Ministries",
    people: "students", families: "parents", splitBySchool: true, quoteLabel: "Scripture", quoteExample: "Luke 2:8–11",
    safety: "your church's child-safety reporting policy",
  },
  school: {
    typeLabel: "School or club", org: "school", orgExample: "Lincoln High School", program: "Program", programExample: "Student Life",
    people: "students", families: "parents", splitBySchool: true, quoteLabel: "Key idea or quote", quoteExample: "“Leave it better than you found it.”",
    safety: "your school's child-safety reporting policy",
  },
  sports: {
    typeLabel: "Sports team or league", org: "organization", orgExample: "Lakeside Tigers", program: "Team or league", programExample: "Basketball",
    people: "athletes", families: "parents", splitBySchool: false, quoteLabel: "Key idea or quote", quoteExample: "“Play for the person next to you.”",
    safety: "your organization's safety reporting policy",
  },
  nonprofit: {
    typeLabel: "Nonprofit or volunteer group", org: "organization", orgExample: "Eastside Food Bank", program: "Program", programExample: "Volunteer Team",
    people: "participants", families: "families", splitBySchool: false, quoteLabel: "Key idea or quote", quoteExample: "“Serve one person well.”",
    safety: "your organization's safety reporting policy",
  },
  business: {
    typeLabel: "Business team", org: "company", orgExample: "Northwind Co.", program: "Department", programExample: "Customer Success",
    people: "clients", families: "contacts", splitBySchool: false, quoteLabel: "Key idea or quote", quoteExample: "“Customers first.”",
    safety: "your company's safety policy",
  },
  other: {
    typeLabel: "Other team", org: "organization", orgExample: "Riverside Community Choir", program: "Team", programExample: "Main Team",
    people: "members", families: "contacts", splitBySchool: false, quoteLabel: "Key idea or quote", quoteExample: "",
    safety: "your organization's safety policy",
  },
};

export const ORG_TYPES = Object.keys(WORDS) as OrgType[];
export const wordsFor = (t: OrgType | undefined) => WORDS[t ?? "church"] ?? WORDS.church;

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The texting lists a team has: by school level for churches and schools, otherwise everyone. */
export function listsFor(t: OrgType | undefined): SmsList[] {
  return wordsFor(t).splitBySchool ? ["hs_students", "hs_parents", "ms_students", "ms_parents"] : ["all_students", "all_parents"];
}

export function listName(list: SmsList, t: OrgType | undefined): string {
  const w = wordsFor(t);
  const who = list.endsWith("students") ? w.people : w.families;
  if (list.startsWith("hs")) return `High School ${who}`;
  if (list.startsWith("ms")) return `Middle School ${who}`;
  return `All ${who}`;
}

export const Cap = cap;
/** "students" -> "student" */
export const one = (plural: string) => plural.replace(/ies$/, "y").replace(/s$/, "");
