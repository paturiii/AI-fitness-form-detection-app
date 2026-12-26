import { queryOptions } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { getTodayDate, type SetData } from "./useWorkoutForm";

export type LastAttempt = { date: string; sets: SetData[] };
export type Options = {
    history: string[];
    suggestions: string[];
    aliases: Record<string, string>;
    lastAttempts?: Record<string, LastAttempt>;
};

export function useExerciseOptions() {
    const { user } = useAuth();
    const today = getTodayDate();
    return queryOptions({
        queryKey: ["exerciseNames", user?.id, today],
        queryFn: () => api<Options>(`/workouts/exercises?today=${today}`),
        enabled: !!user,
        staleTime: 5 * 60 * 1000,
    });
}
