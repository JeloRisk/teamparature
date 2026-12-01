"use client"

import { useState } from "react"
import { MoreHorizontal, MoreVertical, ShieldCheck, UserMinus } from "lucide-react"
import { Button } from "@/app/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/app/components/ui/dropdown-menu"
import WorkspaceAction from "../WorkspaceAction"

export default function MemberActions({ orgId, id, role, email, isActive = true }: {
    orgId: string; id: string; role: string; email: string; isActive?: boolean
}) {
    const [action, setAction] = useState<"change_role" | "remove_member" | null>(null)
    if (!isActive) return <WorkspaceAction orgId={orgId} action="restore_member" id={id}
        label="Restore member"
        description={`Restore workspace access for ${email}? They will rejoin as a Member and can submit check-ins again. Their past check-ins will remain available. An owner can change their role afterward.`} />

    return <>
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`Manage ${email}`} className="size-11 touch-manipulation rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground active:bg-accent data-[state=open]:bg-accent data-[state=open]:text-accent-foreground">
                    <MoreVertical className="size-5 lg:hidden" aria-hidden="true" /><MoreHorizontal className="hidden size-5 lg:block" aria-hidden="true" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl p-1.5">
                <DropdownMenuItem className="min-h-12 rounded-lg py-2 text-base sm:min-h-9 sm:text-sm" onSelect={() => setAction("change_role")}>
                    <ShieldCheck className="mr-2 size-4" />{role === "owner" ? "Make member" : "Make owner"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="min-h-12 rounded-lg py-2 text-base sm:min-h-9 sm:text-sm text-red-700 dark:text-[#eea09a] focus:bg-red-50 dark:focus:bg-red-950 focus:text-red-800 dark:focus:text-red-300" onSelect={() => setAction("remove_member")}>
                    <UserMinus className="mr-2 size-4" />Remove member
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
        {action && <WorkspaceAction key={action} orgId={orgId} id={id} action={action}
            role={role === "owner" ? "member" : "owner"} initialOpen onClosed={() => setAction(null)}
            label={action === "remove_member" ? "Remove member" : role === "owner" ? "Make member" : "Make owner"}
            description={action === "remove_member"
                ? `Remove ${email} from this workspace? They will lose access. Their past check-ins will remain in reporting.`
                : role === "owner"
                    ? `Make ${email} a Member? Members can submit check-ins and review their own history. They will no longer manage invitations, member roles, team analytics, activity history, or workspace settings.`
                    : `Make ${email} an Owner? Owners can manage invitations, member roles, team analytics, activity history, and workspace settings.`} />}
    </>
}
