"use client"

import Link from "next/link"
import { useState } from "react"
import { Building2, Check, ChevronRight, LogOut, Search, Settings } from "lucide-react"
import { signOut } from "next-auth/react"
import { Button } from "@/app/components/ui/button"
import { Input } from "@/app/components/ui/input"
import { useWorkspace } from "../ClientDashboardLayout"
import { useMembershipStore } from "@/app/stores/useMembershipStore"
import { useUserStore } from "@/app/stores/useUserStore"
import InstallAppCard from "@/app/components/InstallAppCard"

export default function ProfilePage() {
    const { organization, role } = useWorkspace()
    const user = useUserStore(state => state.user)
    const { memberships, loading, membershipsLoaded, membershipError, fetchMemberships } = useMembershipStore()
    const [workspaceSearch, setWorkspaceSearch] = useState("")
    const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Your profile"
    const initials = [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join("").toUpperCase() || "TM"

    const showWorkspaceSearch = memberships.length >= 5
    const loadingMemberships = loading || (!membershipsLoaded && !membershipError)
    const normalizedWorkspaceSearch = workspaceSearch.trim().toLocaleLowerCase()
    const visibleMemberships = memberships.filter(membership => {
        return !showWorkspaceSearch || !normalizedWorkspaceSearch || membership.organization.name.toLocaleLowerCase().includes(normalizedWorkspaceSearch)
    })

    return (
        <div className="workspace-page-surface mobile-page min-w-0 flex-1 text-foreground">
            <div className="mobile-page-content mx-auto min-w-0 max-w-3xl space-y-4 sm:space-y-5">
                <header className="mobile-page-header">
                    <h1 className="text-2xl font-semibold leading-tight tracking-tight">Account &amp; workspaces</h1>
                </header>

                <Link href={`/${organization._id}/profile/account`} aria-label={`Account settings for ${fullName}`} className="flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-5">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold text-foreground" aria-hidden="true">{initials}</span>
                    <div className="min-w-0 flex-1">
                        <h2 className="truncate text-base font-semibold">{fullName}</h2>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{user?.email ?? "Account details"}</p>
                        <p className="mt-1 text-xs font-medium text-primary">Account settings</p>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>

                <section className="rounded-2xl border border-border bg-card p-4 sm:p-5" aria-labelledby="workspaces-heading">
                    <div className="mb-2">
                        <h2 id="workspaces-heading" className="text-sm font-semibold">Workspace access</h2>
                        <p className="mt-1 text-xs text-muted-foreground">Review your role in each workspace. Tap the workspace name at the top to switch.</p>
                    </div>
                    {showWorkspaceSearch && <div className="relative mb-3">
                        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <label htmlFor="profile-workspace-search" className="sr-only">Search workspaces</label>
                        <Input id="profile-workspace-search" type="search" value={workspaceSearch} onChange={event => setWorkspaceSearch(event.target.value)} placeholder="Find a workspace" className="h-10 rounded-xl pl-9" />
                    </div>}
                    <div className="divide-y divide-border/70">
                        {visibleMemberships.map(membership => {
                            const isCurrent = membership.organization._id === organization._id
                            return <div
                                key={membership._id}
                                aria-current={isCurrent ? "true" : undefined}
                                className="flex min-h-14 w-full items-center gap-3 py-2"
                            >
                                <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${isCurrent ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"}`}>
                                    <Building2 className="size-4" aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium">{membership.organization.name}</span>
                                    <span className="mt-0.5 block text-xs capitalize text-muted-foreground">{membership.role}</span>
                                </span>
                                {isCurrent && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary"><Check className="size-3.5" aria-hidden="true" />Current</span>}
                            </div>
                        })}
                        {showWorkspaceSearch && normalizedWorkspaceSearch && visibleMemberships.length === 0 && <p role="status" className="py-3 text-sm text-muted-foreground">No workspaces match “{workspaceSearch.trim()}”.</p>}
                        {membershipError && <div className="space-y-3 py-3">
                            <p role="alert" className="text-sm text-destructive">We couldn’t load your full workspace list. Check your connection and try again.</p>
                            <Button type="button" variant="outline" className="min-h-10 rounded-xl" onClick={() => void fetchMemberships()}>Try again</Button>
                            <div className="flex min-h-12 items-center gap-3 border-t border-border/70 pt-3">
                                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><Building2 className="size-4" aria-hidden="true" /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium">{organization.name}</span>
                                    <span className="mt-0.5 block text-xs capitalize text-muted-foreground">Current workspace · {role}</span>
                                </span>
                                <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                            </div>
                        </div>}
                        {membershipsLoaded && !loadingMemberships && !membershipError && memberships.length === 0 && <div className="flex min-h-14 items-center gap-3 py-2">
                            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><Building2 className="size-4" aria-hidden="true" /></span>
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{organization.name}</span>
                            <Check className="size-4 shrink-0 text-primary" aria-label="Current workspace" />
                        </div>}
                        {loadingMemberships && memberships.length === 0 && <p role="status" aria-live="polite" className="py-3 text-sm text-muted-foreground">Loading workspaces…</p>}
                    </div>
                </section>

                {role === "owner" && <section className="rounded-2xl border border-border bg-card p-4 sm:p-5" aria-labelledby="workspace-tools-heading">
                    <div className="mb-2">
                        <h2 id="workspace-tools-heading" className="text-sm font-semibold">Owner tools</h2>
                        <p className="mt-1 truncate text-xs text-muted-foreground">Manage shared details for {organization.name}.</p>
                    </div>
                    <div className="divide-y divide-border/70">
                        <Link href={`/${organization._id}/settings`} className="flex min-h-16 items-center gap-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><Settings className="size-4" aria-hidden="true" /></span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium">Workspace settings</span>
                                <span className="block text-xs text-muted-foreground">Name, timezone, and workspace details</span>
                            </span>
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        </Link>
                    </div>
                </section>}

                <InstallAppCard />
                <button
                    type="button"
                    onClick={() => void signOut({ callbackUrl: "/login" })}
                    className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left text-sm font-medium text-destructive transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:hidden"
                >
                    <LogOut className="size-4 shrink-0" aria-hidden="true" />
                    Log out
                </button>
            </div>
        </div>
    )
}
