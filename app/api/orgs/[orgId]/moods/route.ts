import { NextResponse } from "next/server"
import { Types } from "mongoose"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import { Membership } from "@/models/Membership"
import { Mood } from "@/models/Mood"
import { getWorkspaceTimezone, workspaceDayBoundaries } from "@/lib/workspace-time"
import { POST as submitMood } from "./owner/route"

export async function POST(req: Request, context: { params: Promise<{ orgId: string }> }) {
    return submitMood(req, context)
}

export async function GET(_req: Request, { params }: { params: Promise<{ orgId: string }> }) {
    const { orgId } = await params
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (!Types.ObjectId.isValid(orgId)) return NextResponse.json({ error: "Invalid organization" }, { status: 400 })

    await connectDB()
    const organization = new Types.ObjectId(orgId)
    const user = session.user.id
    const membership = await Membership.findOne({ organization, user, isActive: true }).select("role")
    if (!membership) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const timezone = await getWorkspaceTimezone(orgId)
    const days = workspaceDayBoundaries(timezone, 13)
    const currentWeekStart = days[7]
    const today = days[13]
    const tomorrow = days[14]

    const checkInQuery = Mood.findOne({ organization, user, date: { $gte: today, $lt: tomorrow } })
        .sort({ date: -1 })
        .select("mood date rank -_id")
        .lean()

    if (membership.role !== "owner") {
        const [ownCheckIn, ownRecentCheckIns] = await Promise.all([
            checkInQuery,
            Mood.find({ organization, user, date: { $gte: currentWeekStart, $lt: tomorrow } })
                .sort({ date: 1 })
                .select("mood date rank -_id")
                .lean(),
        ])
        return NextResponse.json({ checkedInToday: Boolean(ownCheckIn), ownCheckIn, ownRecentCheckIns, timezone })
    }

    const [ownCheckIn, counts, participantsToday, activeMemberIds, weeklyParticipantIds] = await Promise.all([
        checkInQuery,
        Mood.aggregate([
            { $match: { organization, date: { $gte: days[0], $lt: tomorrow } } },
            { $bucket: {
                groupBy: "$date",
                boundaries: days,
                output: {
                    happy: { $sum: { $cond: [{ $eq: ["$mood", "happy"] }, 1, 0] } },
                    neutral: { $sum: { $cond: [{ $eq: ["$mood", "neutral"] }, 1, 0] } },
                    sad: { $sum: { $cond: [{ $eq: ["$mood", "sad"] }, 1, 0] } },
                    stressed: { $sum: { $cond: [{ $eq: ["$mood", "stressed"] }, 1, 0] } },
                    excited: { $sum: { $cond: [{ $eq: ["$mood", "excited"] }, 1, 0] } },
                },
            } },
        ]),
        Mood.distinct("user", { organization, date: { $gte: today, $lt: tomorrow } }),
        Membership.distinct("user", { organization, isActive: true }),
        Mood.distinct("user", { organization, date: { $gte: currentWeekStart, $lt: tomorrow } }),
    ])

    const activeMemberIdsSet = new Set(activeMemberIds.map((id) => String(id)))
    const participantsThisWeek = weeklyParticipantIds.filter((id) => activeMemberIdsSet.has(String(id))).length

    const countByDate = new Map(counts.map((entry) => [entry._id.getTime(), entry]))
    const trend = days.slice(7, 14).map((date) => {
        const count = countByDate.get(date.getTime())
        return {
            day: date.toLocaleDateString("en-US", { weekday: "short", timeZone: timezone }),
            dateLabel: date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: timezone }),
            happy: count?.happy ?? 0,
            neutral: count?.neutral ?? 0,
            sad: count?.sad ?? 0,
            stressed: count?.stressed ?? 0,
            excited: count?.excited ?? 0,
        }
    })
    const previousWeek = days.slice(0, 7).reduce((total, date) => {
        const count = countByDate.get(date.getTime())
        const dayTotal = count
            ? count.happy + count.neutral + count.sad + count.stressed + count.excited
            : 0
        return {
            positive: total.positive + (count ? count.happy + count.excited : 0),
            total: total.total + dayTotal,
        }
    }, { positive: 0, total: 0 })

    return NextResponse.json({
        checkedInToday: Boolean(ownCheckIn),
        ownCheckIn,
        trend,
        previousWeek,
        participantsToday: participantsToday.length,
        participantsThisWeek,
        activeMemberCount: activeMemberIdsSet.size,
        timezone,
    })
}
