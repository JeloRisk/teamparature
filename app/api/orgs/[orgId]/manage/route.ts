import { NextResponse } from "next/server"
import mongoose, { Types } from "mongoose"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { validTimezone } from "@/lib/workspace-time"
import connectDB from "@/lib/mongodb"
import { Organization } from "@/models/Organization"
import { Membership } from "@/models/Membership"
import { Activity } from "@/models/Activity"
import User from "@/models/User"
import { Team } from "@/models/Team"
import { Mood } from "@/models/Mood"
import Invitation from "@/models/Invitation"

class ManagementError extends Error {
    constructor(message: string, public status: number) { super(message) }
}

export async function POST(req: Request, { params }: { params: Promise<{ orgId: string }> }) {
    const auth = await getServerSession(authOptions)
    if (!auth?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { orgId } = await params
    if (!Types.ObjectId.isValid(orgId)) return NextResponse.json({ error: "Invalid workspace" }, { status: 400 })

    try {
        const body = await req.json()
        const actions = ["remove_member", "remove_members", "restore_member", "change_role", "cancel_invitation", "delete_workspace", "update_workspace"]
        if (!actions.includes(body.action)) throw new ManagementError("Invalid action", 400)
        if (body.action === "remove_members" && (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 50 || body.ids.some((id: unknown) => typeof id !== "string" || !Types.ObjectId.isValid(id))))
            throw new ManagementError("Select between 1 and 50 valid members", 400)
        if (!["delete_workspace", "update_workspace", "remove_members"].includes(body.action) && (typeof body.id !== "string" || !Types.ObjectId.isValid(body.id)))
            throw new ManagementError("Invalid record", 400)
        if (body.action === "change_role" && !["owner", "member"].includes(body.role))
            throw new ManagementError("Invalid role", 400)

        if (body.action === "update_workspace") {
            if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100)
                throw new ManagementError("Workspace name must be 1–100 characters", 400)
            if (typeof body.description !== "string" || body.description.length > 1000)
                throw new ManagementError("Description must be at most 1,000 characters", 400)
            if (!validTimezone(body.timezone))
                throw new ManagementError("Choose a valid timezone", 400)
        }

        await connectDB()
        await Activity.init()
        const session = await mongoose.startSession()
        let removedCount = 0
        try {
            await session.withTransaction(async () => {
                // Serialize workspace administration so concurrent owner changes cannot remove the last owner.
                const organization = await Organization.findOneAndUpdate({ _id: orgId }, { $inc: { __v: 1 } }, { session })
                if (!organization) throw new ManagementError("Workspace not found", 404)
                const actor = await Membership.findOne({ organization: orgId, user: auth.user.id, isActive: true }).session(session)
                if (actor?.role !== "owner") throw new ManagementError("Owner access required", 403)

                if (body.action === "remove_members") {
                    const ids = [...new Set(body.ids as string[])]
                    if (ids.length !== body.ids.length) throw new ManagementError("Remove duplicate member selections and try again", 400)
                    const targets = await Membership.find({
                        _id: { $in: ids }, organization: orgId, isActive: true, role: "member",
                    }).session(session)
                    if (targets.length !== ids.length)
                        throw new ManagementError("Some selected members have changed. Refresh the list and try again.", 409)

                    const users = await User.find({ _id: { $in: targets.map(target => target.user) } }).select("email").session(session)
                    const emailsByUser = new Map(users.map(user => [String(user._id), user.email]))
                    for (const target of targets) {
                        target.isActive = false
                        await target.save({ session })
                    }
                    await Activity.create(targets.map(target => ({
                        organization: orgId,
                        actor: auth.user.id,
                        actorName: auth.user.name || auth.user.email || "Workspace owner",
                        action: "member_removed",
                        targetId: target._id,
                        targetLabel: emailsByUser.get(String(target.user)) || "Deleted account",
                        previousRole: target.role,
                        newRole: target.role,
                    })), { session })
                    removedCount = targets.length
                    return
                }

                if (body.action === "update_workspace") {
                    await Organization.updateOne({ _id: orgId }, {
                        $set: { name: body.name.trim(), description: body.description.trim(), timezone: body.timezone },
                    }, { session })
                    await Activity.create([{
                        organization: orgId, actor: auth.user.id, actorName: auth.user.name || auth.user.email || "Workspace owner",
                        action: "workspace_updated", targetId: organization._id, targetLabel: body.name.trim(),
                    }], { session })
                    return
                }

                if (body.action === "delete_workspace") {
                    if (body.name !== organization.name) throw new ManagementError("Enter the workspace name exactly to confirm", 400)
                    await Activity.deleteMany({ organization: orgId }, { session })
                    await Mood.deleteMany({ organization: orgId }, { session })
                    await Invitation.deleteMany({ organization: orgId }, { session })
                    await Membership.deleteMany({ organization: orgId }, { session })
                    await Team.deleteMany({ organization: orgId }, { session })
                    await Organization.deleteOne({ _id: orgId }, { session })
                    return
                }

                if (body.action === "cancel_invitation") {
                    const invitation = await Invitation.findOne({ _id: body.id, organization: orgId }).session(session)
                    if (!invitation) throw new ManagementError("Invitation not found", 404)
                    if (invitation.status === "cancelled") return
                    const expiry = invitation.expiresAt ?? new Date(invitation.createdAt.getTime() + 86400000)
                    if (invitation.status !== "pending" || expiry <= new Date())
                        throw new ManagementError("Only pending invitations can be cancelled", 409)
                    // Use a guarded update so development servers with a cached older
                    // Mongoose enum can still revoke links after this status is introduced.
                    const result = await Invitation.updateOne(
                        { _id: invitation._id, organization: orgId, status: "pending" },
                        { $set: { status: "cancelled" } },
                        { session }
                    )
                    if (result.modifiedCount !== 1)
                        throw new ManagementError("This invitation has changed. Refresh and try again.", 409)
                    await Activity.create([{
                        organization: orgId, actor: auth.user.id, actorName: auth.user.name || auth.user.email || "Workspace owner",
                        action: "invitation_cancelled", targetId: invitation._id, targetLabel: invitation.email,
                    }], { session })
                    return
                }

                if (body.action === "restore_member") {
                    const target = await Membership.findOne({ _id: body.id, organization: orgId }).session(session)
                    if (!target) throw new ManagementError("Member not found", 404)
                    if (target.isActive) return
                    const recipient = await User.findById(target.user).select("email").session(session)
                    if (!recipient) throw new ManagementError("This account no longer exists", 409)
                    const previousRole = target.role
                    target.isActive = true
                    target.role = "member"
                    await target.save({ session })
                    await Activity.create([{
                        organization: orgId, actor: auth.user.id, actorName: auth.user.name || auth.user.email || "Workspace owner",
                        action: "member_restored", targetId: target._id, targetLabel: recipient.email,
                        previousRole, newRole: "member",
                    }], { session })
                    return
                }

                const target = await Membership.findOne({ _id: body.id, organization: orgId, isActive: true }).session(session)
                if (!target) throw new ManagementError("Active member not found", 404)
                if (target.role === "owner" && (body.action === "remove_member" || body.role === "member")) {
                    const owners = await Membership.countDocuments({ organization: orgId, role: "owner", isActive: true }).session(session)
                    if (owners <= 1) throw new ManagementError("Add another owner before removing or demoting the last owner", 409)
                }
                if (body.action === "change_role" && target.role === body.role) return
                const previousRole = target.role
                const recipient = await User.findById(target.user).select("email").session(session)
                if (body.action === "remove_member") target.isActive = false
                else target.role = body.role
                await target.save({ session })
                await Activity.create([{
                    organization: orgId, actor: auth.user.id, actorName: auth.user.name || auth.user.email || "Workspace owner",
                    action: body.action === "remove_member" ? "member_removed" : "role_changed",
                    targetId: target._id, targetLabel: recipient?.email || "Deleted account",
                    previousRole, newRole: target.role,
                }], { session })
            })
        } finally {
            await session.endSession()
        }
        return NextResponse.json({ success: true, ...(removedCount ? { removedCount } : {}) })
    } catch (error) {
        if (error instanceof ManagementError)
            return NextResponse.json({ error: error.message }, { status: error.status })
        console.error("Workspace management failed", error)
        return NextResponse.json({ error: "Could not update the workspace. Please try again." }, { status: 500 })
    }
}
