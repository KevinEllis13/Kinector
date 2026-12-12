// Ready-made goal ideas for each kind of team. They show as quick picks when the admin
// sets goals, and they are what the goal helper falls back on when AI is not set up.
import type { GoalIdea, OrgType } from "../data/types";

interface Idea extends GoalIdea {
  words: RegExp; // words in what the admin said that point to this idea
}

const idea = (title: string, target: number, unit: string, category: string, why: string, words: RegExp): Idea =>
  ({ title, target, unit, category, why, words });

const IDEAS: Record<OrgType, Idea[]> = {
  church: [
    idea("Baptisms", 25, "people", "Faith steps", "Celebrate people going public with their faith.", /baptis/i),
    idea("First-time salvations", 40, "people", "Faith steps", "Every person hears the gospel and gets a chance to respond.", /salvation|saved|gospel|accept|christ|jesus|decision/i),
    idea("Rededications", 20, "people", "Faith steps", "Make room for people coming back to faith.", /rededicat|come back|return/i),
    idea("People in a small group", 70, "people", "Growth", "Real growth happens in smaller circles.", /small group|discipl|grow/i),
    idea("Reading the Bible each week", 50, "people", "Growth", "Build a habit that lasts after they leave.", /bible|scripture|read|devotion/i),
    idea("Average weekly attendance", 100, "people", "Reach", "More people in the room means more people hear the message.", /attend|room|bigger|more (students|people|kids)/i),
    idea("First-time guests who come back", 30, "guests", "Reach", "Turn first visits into belonging.", /guest|visitor|new (students|people|kids)|invite|outreach/i),
    idea("New leaders trained", 10, "leaders", "Leaders", "Keep groups small enough that everyone is known.", /leader|volunteer|train/i),
    idea("Serve and mission hours", 500, "hours", "Serve", "Faith grows when it's put to work.", /serv|mission|outreach|communit/i),
    idea("Signed up for camp or retreat", 40, "signed up", "Events", "Camps and retreats are where many take their next step.", /camp|retreat|trip/i),
  ],
  school: [
    idea("Average daily attendance", 95, "percent", "Attendance", "Students learn when they're here.", /attend|absent|present/i),
    idea("Students on honor roll", 120, "students", "Learning", "Celebrate hard work in class.", /grade|honor|gpa|academ|learn/i),
    idea("Students in a club or team", 300, "students", "Belonging", "Every student has a place.", /club|team|activit|belong/i),
    idea("Parent volunteer hours", 400, "hours", "Families", "Families make the school stronger.", /parent|famil|volunteer/i),
    idea("Teachers trained", 20, "teachers", "Staff", "Better training, better classrooms.", /teacher|staff|train/i),
  ],
  sports: [
    idea("Wins this season", 15, "wins", "Results", "Compete hard every game.", /win|season|champion|playoff/i),
    idea("Practice attendance", 90, "percent", "Commitment", "Great teams show up.", /practice|attend|show up/i),
    idea("Athletes with passing grades", 30, "athletes", "Student-athletes", "School comes first.", /grade|school|academ|class/i),
    idea("Community service hours", 200, "hours", "Character", "Give back to the town that cheers for you.", /serv|communit|volunteer|character/i),
    idea("Coaches trained", 6, "coaches", "Coaches", "Better coaching, better players.", /coach|train/i),
  ],
  nonprofit: [
    idea("People served", 1000, "people", "Impact", "This is why we exist.", /serve|help|impact|people|famil/i),
    idea("Volunteer hours", 2000, "hours", "Volunteers", "Volunteers multiply what we can do.", /volunteer|hour/i),
    idea("New donors", 50, "donors", "Funding", "A wider base keeps the mission going.", /donor|give|giving|fund|money|raise/i),
    idea("Dollars raised", 100000, "dollars", "Funding", "Fund the mission.", /raise|dollar|budget|fund/i),
    idea("Partner organizations", 10, "partners", "Partners", "We go further together.", /partner|church|business|communit/i),
  ],
  business: [
    idea("New customers", 200, "customers", "Growth", "Grow by serving more people well.", /customer|client|grow|sales/i),
    idea("Monthly revenue", 50000, "dollars", "Growth", "Keep the business healthy.", /revenue|sales|money|profit/i),
    idea("Five-star reviews", 100, "reviews", "Customers", "Happy customers tell others.", /review|rating|happy|service/i),
    idea("Team trainings finished", 24, "trainings", "Team", "A growing team grows the business.", /train|team|staff|skill/i),
    idea("Team members who'd recommend working here", 90, "percent", "Team", "Great places to work keep great people.", /culture|morale|retain|team/i),
  ],
  other: [
    idea("People reached", 100, "people", "Reach", "Grow the number of people you reach.", /reach|people|grow|more/i),
    idea("Team members trained", 10, "people", "Team", "A trained team does more.", /train|team|leader|volunteer/i),
    idea("Events held", 12, "events", "Events", "Bring people together regularly.", /event|gather|meet/i),
    idea("Hours served", 300, "hours", "Serve", "Give back.", /serv|volunteer|hour/i),
  ],
};

export function goalIdeas(type: OrgType): GoalIdea[] {
  return IDEAS[type].map(({ words: _w, ...g }) => g);
}

/** Without AI: the picked ideas, plus any idea whose words show up in what the admin said. */
export function ideasFor(type: OrgType, said: string, picked: string[], existing: string[]): GoalIdea[] {
  const have = new Set(existing.map((t) => t.toLowerCase()));
  const out = IDEAS[type].filter((i) => picked.includes(i.title) || (said && i.words.test(said)));
  return out.filter((i) => !have.has(i.title.toLowerCase())).slice(0, 8).map(({ words: _w, ...g }) => g);
}

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Clean what the AI sent back; anything odd is dropped. */
export function cleanIdeas(o: Record<string, unknown> | null): GoalIdea[] {
  const list = o && Array.isArray(o.goals) ? o.goals : [];
  return list
    .map((g: Record<string, unknown>) => ({
      title: s(g.title).slice(0, 80),
      target: Math.round(Number(g.target)),
      unit: s(g.unit).slice(0, 30),
      category: s(g.category).slice(0, 30),
      why: s(g.why).slice(0, 160),
    }))
    .filter((g) => g.title && g.target > 0)
    .slice(0, 8);
}
