import { NextResponse } from "next/server"
import { Types } from "mongoose"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import { requirePermission } from "@/lib/rbac"
import { getWorkspaceTimezone } from "@/lib/workspace-time"
import { fromZonedTime, formatInTimeZone } from "date-fns-tz"
import { Mood } from "@/models/Mood"
import type { HeatmapMood } from "@/lib/mood-heatmap"

function isDateKey(value: string | null): value is string {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const date = new Date(`${value}T00:00:00Z`)
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export async function GET(req: Request, context: { params: Promise<{ orgId: string }> }) {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { orgId } = await context.params
    if (!Types.ObjectId.isValid(orgId)) return NextResponse.json({ error: "Invalid organization" }, { status: 400 })

    const params = new URL(req.url).searchParams
    const date = params.get("date")
    const from = params.get("from")
    const to = params.get("to")
    const hasRange = Boolean(from || to)
    if (hasRange) {
        if (!isDateKey(from) || !isDateKey(to) || from > to) return NextResponse.json({ error: "Choose a valid date range." }, { status: 400 })
        const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1
        if (days > 7) return NextResponse.json({ error: "Activity ranges can be up to seven days." }, { status: 400 })
    } else if (!isDateKey(date)) {
        return NextResponse.json({ error: "Choose a valid date." }, { status: 400 })
    }

    await connectDB()
    const access = await requirePermission(session.user.id, orgId, "view_analytics")
    if (access !== true) return access

    const timezone = await getWorkspaceTimezone(orgId)
    const today = formatInTimeZone(new Date(), timezone, "yyyy-MM-dd")
    const rangeStart = hasRange ? from! : date!
    const rangeEnd = hasRange ? to! : date!
    if (rangeEnd > today) return NextResponse.json({ error: "That date has not occurred yet." }, { status: 400 })

    const nextDay = new Date(`${rangeEnd}T00:00:00Z`)
    nextDay.setUTCDate(nextDay.getUTCDate() + 1)
    const start = fromZonedTime(`${rangeStart}T00:00:00`, timezone)
    const end = fromZonedTime(`${nextDay.toISOString().slice(0, 10)}T00:00:00`, timezone)
    const organization = new Types.ObjectId(orgId)
    const rows = await Mood.find({ organization, date: { $gte: start, $lt: end } })
        .select("mood date")
        .sort({ date: -1, _id: -1 })
        .lean<{ _id: Types.ObjectId; mood: HeatmapMood; date: Date }[]>()

    const checkIns = rows.map(row => ({
        id: String(row._id),
        mood: row.mood,
        date: row.date.toISOString(),
        dateKey: formatInTimeZone(row.date, timezone, "yyyy-MM-dd"),
    }))
    if (hasRange) {
        const checkInsByDate: Record<string, Omit<typeof checkIns[number], "dateKey">[]> = {}
        const cursor = new Date(`${rangeStart}T00:00:00Z`)
        const last = new Date(`${rangeEnd}T00:00:00Z`)
        while (cursor <= last) {
            checkInsByDate[cursor.toISOString().slice(0, 10)] = []
            cursor.setUTCDate(cursor.getUTCDate() + 1)
        }
        for (const { dateKey, ...checkIn } of checkIns) checkInsByDate[dateKey]?.push(checkIn)
        return NextResponse.json({ checkInsByDate })
    }
    return NextResponse.json({ checkIns: checkIns.map(({ dateKey: _dateKey, ...checkIn }) => checkIn) })
}
