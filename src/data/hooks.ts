// Data hooks for screens. React Query caches results and refreshes after changes.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from ".";

export const keys = {
  groups: ["groups"] as const,
  members: ["members"] as const,
  last: ["lastConnected"] as const,
  checkins: (id: string) => ["checkins", id] as const,
  problems: ["problems"] as const,
  problem: (id: string) => ["problem", id] as const,
  wins: ["wins"] as const,
  blocks: ["blocks"] as const,
};

export const useGroups = () => useQuery({ queryKey: keys.groups, queryFn: api.listGroups });
export const useMembers = () => useQuery({ queryKey: keys.members, queryFn: api.listMembers });
export const useLastConnected = () => useQuery({ queryKey: keys.last, queryFn: api.lastConnected });
export const useCheckins = (id: string) => useQuery({ queryKey: keys.checkins(id), queryFn: () => api.listCheckins(id) });
export const useProblems = () => useQuery({ queryKey: keys.problems, queryFn: api.listProblems });
export const useProblem = (id: string) => useQuery({ queryKey: keys.problem(id), queryFn: () => api.getProblem(id) });
export const useWins = () => useQuery({ queryKey: keys.wins, queryFn: api.listWins });

export const useBlocks = () => useQuery({ queryKey: keys.blocks, queryFn: api.listBlocks });
/** Hides posts by people you've blocked. */
export function useNotBlocked() {
  const { data } = useBlocks();
  return (p: { byMemberId: string | null }) => !p.byMemberId || !data?.includes(p.byMemberId);
}

/** A change that refreshes the given lists when it succeeds. */
export function useAction<A, R = unknown>(fn: (a: A) => Promise<R>, refresh: readonly (readonly unknown[])[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(refresh.map((k) => qc.invalidateQueries({ queryKey: k }))),
  });
}

/** Look up a member by id from the cached team list. */
export function useMemberLookup() {
  const { data } = useMembers();
  const map = new Map((data ?? []).map((m) => [m.id, m]));
  return (id: string | null | undefined) => (id ? map.get(id) : undefined);
}

export const packKeys = { packs: ["packs"] as const, progress: (id: string) => ["packProgress", id] as const };
export const attKeys = { students: ["students"] as const, since: (d: string) => ["attendance", d] as const, all: ["attendance"] as const };

export const usePacks = () => useQuery({ queryKey: packKeys.packs, queryFn: api.listPacks });
export const usePackProgress = (id: string) => useQuery({ queryKey: packKeys.progress(id), queryFn: () => api.packProgress(id) });
export const useStudents = () => useQuery({ queryKey: attKeys.students, queryFn: api.listStudents });
export const useAttendanceSince = (date: string) => useQuery({ queryKey: attKeys.since(date), queryFn: () => api.attendanceSince(date) });

export const textKeys = {
  ready: ["textingReady"] as const, usage: ["textUsage"] as const, lists: ["smsLists"] as const, contacts: ["contacts"] as const, consents: ["consents"] as const,
  sent: ["sentTexts"] as const, threads: ["textThreads"] as const, thread: (p: string) => ["textThread", p] as const,
};
export const useTextingReady = () => useQuery({ queryKey: textKeys.ready, queryFn: api.textingReady });
export const useTextUsage = () => useQuery({ queryKey: textKeys.usage, queryFn: api.textUsage });
export const useSmsLists = () => useQuery({ queryKey: textKeys.lists, queryFn: api.smsLists });
export const useContacts = () => useQuery({ queryKey: textKeys.contacts, queryFn: api.listContacts });
export const useConsents = () => useQuery({ queryKey: textKeys.consents, queryFn: api.consents });
export const useSentTexts = () => useQuery({ queryKey: textKeys.sent, queryFn: api.listSentTexts });
export const useTextThreads = () => useQuery({ queryKey: textKeys.threads, queryFn: api.listTextThreads, refetchInterval: 30_000 });
export const useTextThread = (p: string) => useQuery({ queryKey: textKeys.thread(p), queryFn: () => api.getTextThread(p), refetchInterval: 15_000 });

/** Who a phone number belongs to, from the family contact list. */
export function usePhoneBook() {
  const { data } = useContacts();
  const book = new Map<string, { name: string; about: string; studentId: string }>();
  for (const c of data ?? []) {
    const first = c.name.split(/\s+/)[0];
    if (c.studentPhone) book.set(c.studentPhone, { name: c.name, about: `Student · grade ${c.grade || "?"}`, studentId: c.studentId });
    if (c.parentPhone && !book.has(c.parentPhone)) book.set(c.parentPhone, { name: c.parentName || "Parent", about: `${first}'s parent`, studentId: c.studentId });
    if (c.parent2Phone && !book.has(c.parent2Phone)) book.set(c.parent2Phone, { name: c.parent2Name || "Parent", about: `${first}'s parent`, studentId: c.studentId });
  }
  return book;
}

export const chatKeys = { list: ["chats"] as const, messages: (id: string) => ["chatMessages", id] as const };
export const useChats = () => useQuery({ queryKey: chatKeys.list, queryFn: api.listChats, refetchInterval: 20_000 });
export const useChatMessages = (id: string) => useQuery({ queryKey: chatKeys.messages(id), queryFn: () => api.chatMessages(id), refetchInterval: 5_000 });

export const planKeys = { tasks: ["tasks"] as const, events: ["events"] as const, goals: ["goals"] as const };
export const useTasks = () => useQuery({ queryKey: planKeys.tasks, queryFn: api.listTasks });
export const useEvents = () => useQuery({ queryKey: planKeys.events, queryFn: api.listEvents });
export const useGoals = () => useQuery({ queryKey: planKeys.goals, queryFn: api.listGoals });

export const weekKeys = { focus: (w: string) => ["focus", w] as const, questions: ["packQuestions"] as const };
export const useFocus = (weekOf: string) => useQuery({ queryKey: weekKeys.focus(weekOf), queryFn: () => api.listFocus(weekOf) });
export const useQuestions = () => useQuery({ queryKey: weekKeys.questions, queryFn: api.listQuestions, refetchInterval: 60_000 });
