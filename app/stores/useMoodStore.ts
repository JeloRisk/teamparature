import { useMoodAnalyticsStore } from "./useMoodAnalyticsStore"
import { create } from "zustand"

type Mood = "happy" | "neutral" | "sad" | "stressed" | "excited"
type Trend = Record<Mood, number> & { day: string; dateLabel: string }
export type OwnCheckIn = { mood: Mood; date: string; rank?: number }
export type OwnRecentCheckIn = OwnCheckIn & { rank: number }

export interface MoodSummary {
    checkedInToday: boolean
    ownCheckIn?: OwnCheckIn | null
    ownRecentCheckIns?: OwnRecentCheckIn[]
    timezone?: string
    trend?: Trend[]
    previousWeek?: { positive: number; total: number }
    participantsToday?: number
    participantsThisWeek?: number
    activeMemberCount?: number
}

interface MoodState {
    summary: MoodSummary | null
    orgId: string | null
    fetchedAt: number
    error: string | null
    fetchSummary: (orgId: string, force?: boolean) => Promise<void>
    addMood: (data: { orgId: string; mood: Mood; rank: number; note: string }) => Promise<void>
}

const SUMMARY_CACHE_MS = 30_000
const summaryRequests = new Map<string, Promise<void>>()

export const useMoodStore = create<MoodState>((set, get) => ({
    summary: null,
    orgId: null,
    fetchedAt: 0,
    error: null,

    fetchSummary: async (orgId, force = false) => {
        const state = get()
        if (!force && state.orgId === orgId && state.summary && Date.now() - state.fetchedAt < SUMMARY_CACHE_MS) return
        set((state) => ({
            orgId,
            error: null,
            summary: state.orgId === orgId ? state.summary : null,
            fetchedAt: state.orgId === orgId ? state.fetchedAt : 0,
        }))
        const pending = summaryRequests.get(orgId)
        if (pending) return pending
        const request = (async () => {
            try {
                const res = await fetch(`/api/orgs/${orgId}/moods`)
                if (!res.ok) throw new Error("Could not load mood summary")
                const summary: MoodSummary = await res.json()
                if (get().orgId === orgId) set({ summary, fetchedAt: Date.now(), error: null })
            } catch {
                if (get().orgId === orgId) set({ error: "Could not load mood summary" })
            } finally {
                summaryRequests.delete(orgId)
            }
        })()
        summaryRequests.set(orgId, request)
        return request
    },

    addMood: async ({ orgId, ...entry }) => {
        const res = await fetch(`/api/orgs/${orgId}/moods/owner`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(entry),
        })
        if (res.status === 409) {
            if (get().orgId === orgId) await get().fetchSummary(orgId, true)
            return
        }
        if (!res.ok) throw new Error("Could not save your check-in. Please try again.")
        const { mood, date }: OwnCheckIn = await res.json()
        useMoodAnalyticsStore.setState({ fetchedAt: 0 })
        set((state) => state.orgId === orgId && state.summary
            ? { summary: { ...state.summary, checkedInToday: true, ownCheckIn: { mood, date, rank: entry.rank } } }
            : state)
        if (get().orgId === orgId) await get().fetchSummary(orgId, true)
    },
}))
