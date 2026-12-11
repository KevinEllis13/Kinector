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
};

export const useGroups = () => useQuery({ queryKey: keys.groups, queryFn: api.listGroups });
export const useMembers = () => useQuery({ queryKey: keys.members, queryFn: api.listMembers });
export const useLastConnected = () => useQuery({ queryKey: keys.last, queryFn: api.lastConnected });
export const useCheckins = (id: string) => useQuery({ queryKey: keys.checkins(id), queryFn: () => api.listCheckins(id) });
export const useProblems = () => useQuery({ queryKey: keys.problems, queryFn: api.listProblems });
export const useProblem = (id: string) => useQuery({ queryKey: keys.problem(id), queryFn: () => api.getProblem(id) });
export const useWins = () => useQuery({ queryKey: keys.wins, queryFn: api.listWins });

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
