'use client'
import React, { useContext, useEffect, useState } from 'react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSubTrigger, DropdownMenuTrigger, } from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback, AvatarImage, } from "@/components/ui/avatar"
import { Captions, CircleQuestionMark, CircleUserRound, EllipsisVertical, LogOut, Megaphone, Moon, RefreshCcw, ScanEye, Settings, ShieldUser, Sun, Network, UserCheck, UserX, Search, Loader2 } from 'lucide-react'
import { useModal } from '@/hooks/useModal'
import { useSession, signOut } from 'next-auth/react'
import { useRouter, useParams } from 'next/navigation'
import { toast } from 'sonner'
import { useApp } from '@/providers/AppProvider'
import { useAccess } from '@/providers/WorkspaceProvider'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getInitials } from '@/utils/functions'
import { normalizeIdentifier } from '@/lib/rbac-utils'
import SettingModal from '../[workspaceId]/system/_components/SettingModal'



export default function OrgAuthBlock({ side = 'right', align = 'start', sideOffset = 0, collapsed }) {
    const [open, setOpen] = useState(false)
    const { data: session, update: updateSession } = useSession()
    const { onOpen } = useModal()
    const router = useRouter()
    const params = useParams()
    const workspaceId = params?.workspaceId

    // Hooks from providers
    const { themeToggle, theme } = useApp()
    const { users = [], isSuperAdmin, fetchAccessData } = useAccess() || {}

    const light = theme === 'light'
    const isImpersonating = Boolean(session?.user?.isImpersonating)
    const hasSuperAdminRole = Boolean(
        normalizeIdentifier(session?.user?.role) === 'superadmin' ||
        (session?.user?.roles || []).some((r) =>
            normalizeIdentifier(r?.title || r?.name || r) === 'superadmin'
        )
    )
    const canImpersonate = Boolean(
        isSuperAdmin ||
        hasSuperAdminRole ||
        isImpersonating
    )

    const [impersonateModalOpen, setImpersonateModalOpen] = useState(false)
    const [impersonateSearch, setImpersonateSearch] = useState('')
    const [isSwitchingUser, setIsSwitchingUser] = useState(false)

    const clearSidebarNavCache = () => {
        if (typeof window !== 'undefined' && workspaceId) {
            try {
                localStorage.removeItem(`workspace_sidebar_nav_${workspaceId}`)
            } catch {}
        }
    }

    const handleImpersonateUser = async (targetUser) => {
        if (!targetUser?.id) return
        setIsSwitchingUser(true)
        const toastId = toast.loading(`Switching session to ${targetUser.displayName || targetUser.email}...`)
        try {
            await updateSession({ impersonateUserId: targetUser.id })
            clearSidebarNavCache()
            setImpersonateModalOpen(false)
            router.refresh()
            toast.success(`Now viewing as ${targetUser.displayName || targetUser.email}`, { id: toastId })
        } catch (err) {
            toast.error(err?.message || 'Failed to impersonate user', { id: toastId })
        } finally {
            setIsSwitchingUser(false)
        }
    }

    const handleStopImpersonating = async () => {
        setIsSwitchingUser(true)
        const toastId = toast.loading('Restoring your admin session...')
        try {
            await updateSession({ stopImpersonation: true })
            clearSidebarNavCache()
            router.refresh()
            toast.success('Returned to your original account', { id: toastId })
        } catch (err) {
            toast.error(err?.message || 'Failed to restore session', { id: toastId })
        } finally {
            setIsSwitchingUser(false)
        }
    }

    const filteredUsers = (users || []).filter((u) => {
        if (!u?.id) return false
        const q = impersonateSearch.trim().toLowerCase()
        if (!q) return true
        return (
            (u.displayName || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q)
        )
    })



    const [settingModalOpen, setSettingModalOpen] = useState(false)
    const [settingModalTab, setSettingModalTab] = useState('general')

    const [documentModal, setDocumentModal] = useState({
        isOpen: false,
        mode: 'add',
        settings: null
    })

    console.log(session?.user?.image)


    return (
        <div className=''>
            <DropdownMenu onOpenChange={() => { setOpen(!open) }}>


                <DropdownMenuTrigger asChild className=''>
                    {session ? (
                        <div variant="ghost" className={`p-1 ${open && 'bg-card'} rounded-md flex flex-row items-center justify-between cursor-pointer text-primary transition-all duration-300`}>

                            <div className='flex flex-row items-center gap-2'>
                                <Avatar className='w-10 rounded-md border border-border/50'>
                                    <AvatarImage src={session?.user?.image || "https://lh3.googleusercontent.com/a/ACg8ocKFKuVVmRRA0xuXy97X6b9NOS1zP6n-xV8g-MLOtyE0AZswtH1K=s96-c"} alt="@shadcn" className='' />
                                    <AvatarFallback className='rounded-md capitalize font-bold text-xl border'>{getInitials(session?.user?.displayName)}</AvatarFallback>
                                </Avatar>
                                {!collapsed && (
                                    <div className='flex flex-col min-w-0'>
                                        <div className='flex items-center gap-1.5'>
                                            <span className='text-sm font-semibold truncate'>{session?.user?.displayName}</span>
                                            {isImpersonating ? (
                                                <Badge variant='outline' className='text-[9px] px-1 py-0 h-4 border-amber-500/40 text-amber-600 dark:text-amber-400'>
                                                    Impersonating
                                                </Badge>
                                            ) : null}
                                        </div>
                                        <span className='text-muted-foreground truncate text-xs'>{session?.user?.email}</span>
                                    </div>
                                )}
                            </div>
                            {!collapsed && (
                                <div>
                                    <EllipsisVertical size={20} />
                                </div>
                            )}

                        </div>
                    ) : (
                        <div className='flex flex-row items-center gap-1'>
                            <Skeleton className="h-[48px] w-[56px] rounded-xl" />
                            <Skeleton className="h-[48px] w-full rounded-xl" />
                        </div>
                    )}
                </DropdownMenuTrigger>

                {!collapsed && (

                    <DropdownMenuContent className="w-64 ml-2 rounded-md border p-2 mb-2 shadow-soft animate-fade-in" side={side} align={align} sideOffset={sideOffset}>

                        <DropdownMenuLabel className="p-0 font-normal">
                            <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                                <Avatar className="h-8 w-8 rounded-md border border-border/50">
                                    <AvatarImage src={session?.user?.image || "https://lh3.googleusercontent.com/a/ACg8ocKFKuVVmRRA0xuXy97X6b9NOS1zP6n-xV8g-MLOtyE0AZswtH1K=s96-c"} alt="@shadcn" className='' />
                                    <AvatarFallback className='rounded-xl'>{session?.user?.displayName?.substring(0, 1)}</AvatarFallback>
                                </Avatar>
                                <div className="grid flex-1 text-left text-sm leading-tight">
                                    <span className="truncate font-medium">{session?.user?.displayName}</span>
                                    <span className="text-muted-foreground truncate text-xs">
                                        {session?.user?.email}
                                    </span>
                                </div>
                            </div>
                        </DropdownMenuLabel>

                        <DropdownMenuSeparator />

                        <DropdownMenuGroup className='text-xs'>

                            {isImpersonating ? (
                                <DropdownMenuItem
                                    className='flex flex-row gap-2 text-xs text-amber-600 dark:text-amber-400 font-medium'
                                    disabled={isSwitchingUser}
                                    onClick={handleStopImpersonating}
                                >
                                    <UserX size={15} />
                                    Stop Impersonating ({session?.user?.impersonatedBy?.displayName || 'Admin'})
                                </DropdownMenuItem>
                            ) : null}

                            {canImpersonate ? (
                                <DropdownMenuItem
                                    className='flex flex-row gap-2 text-xs'
                                    onClick={() => {
                                        if (!users?.length) fetchAccessData?.()
                                        setImpersonateSearch('')
                                        setImpersonateModalOpen(true)
                                    }}
                                >
                                    <UserCheck size={15} className='text-muted-foreground' />
                                    Impersonate User
                                </DropdownMenuItem>
                            ) : null}

                            <DropdownMenuItem className='flex flex-row gap-2 text-xs'>
                                <CircleUserRound size={15} className='text-muted-foreground' />
                                Account
                            </DropdownMenuItem>


                            <DropdownMenuItem className='flex flex-row gap-2' onClick={() => {
                                setSettingModalTab('org_builder')
                                setSettingModalOpen(true)
                            }}>
                                <Network size={15} className='text-muted-foreground' />
                                Org Builder
                            </DropdownMenuItem>

                            <DropdownMenuItem className='flex flex-row gap-2' onClick={() => {
                                setSettingModalTab('general')
                                setSettingModalOpen(true)
                            }}>
                                <Settings size={15} className='text-muted-foreground' />
                                Settings
                            </DropdownMenuItem>

                            <DropdownMenuItem className='flex flex-row gap-2' onClick={() => {
                                setDocumentModal({
                                    isOpen: true
                                })
                            }}>
                                <CircleQuestionMark size={15} className='text-muted-foreground' />
                                Docs
                            </DropdownMenuItem>

                            <DropdownMenuItem className='flex flex-row gap-2'>
                                <Megaphone size={15} className='text-muted-foreground' />
                                Notification
                            </DropdownMenuItem>

                            <DropdownMenuItem className='flex flex-row gap-2 items-center justify-between'>
                                <div className='flex flex-row gap-2 items-center'>
                                    <ScanEye size={15} className='text-muted-foreground' />
                                    Appearence
                                </div>
                                <div className='flex flex-row gap-4 items-center'>
                                    <div className={`p-1 rounded-md border ${!light && 'bg-gray-500'}`} onClick={themeToggle} >
                                        <Moon size={15} className='cursor-pointer' />
                                    </div>
                                    <div className={`p-1 rounded-md border ${light && 'bg-gray-500'}`} onClick={themeToggle} >
                                        <Sun size={15} className='cursor-pointer' />
                                    </div>
                                </div>
                            </DropdownMenuItem>

                        </DropdownMenuGroup>

                        <DropdownMenuSeparator />

                        <DropdownMenuItem className='flex flex-row gap-2' onSelect={() => {
                            router.push('/')
                            signOut()
                        }}>
                            <LogOut size={15} className='text-muted-foreground' />
                            Log out
                        </DropdownMenuItem>

                    </DropdownMenuContent>

                )}


            </DropdownMenu>
            <SettingModal
                open={settingModalOpen}
                defaultTab={settingModalTab}
                onClose={() => setSettingModalOpen(false)}
            />

            <Dialog open={impersonateModalOpen} onOpenChange={setImpersonateModalOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-base flex items-center gap-2">
                            <UserCheck className="w-4 h-4 text-primary" />
                            Impersonate User
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Switch your active session to view the workspace as another user. You can exit anytime from the account menu.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3">
                        <div className="relative">
                            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={impersonateSearch}
                                onChange={(e) => setImpersonateSearch(e.target.value)}
                                placeholder="Search by name or email..."
                                className="pl-9 h-9"
                            />
                        </div>

                        <ScrollArea className="h-64 pr-2">
                            {filteredUsers.length === 0 ? (
                                <p className="text-xs text-muted-foreground text-center py-8">
                                    No matching users found.
                                </p>
                            ) : (
                                <div className="space-y-1.5">
                                    {filteredUsers.map((u) => {
                                        const isCurrent = u.id === session?.user?.userId
                                        return (
                                            <button
                                                key={u.id}
                                                type="button"
                                                disabled={isSwitchingUser || isCurrent}
                                                onClick={() => handleImpersonateUser(u)}
                                                className="w-full flex items-center justify-between gap-2 p-2.5 rounded-lg border border-border/50 hover:bg-muted/50 transition-colors text-left disabled:opacity-50"
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <Avatar className="h-8 w-8 rounded-md shrink-0">
                                                        <AvatarImage src={u.avatar || undefined} />
                                                        <AvatarFallback className="rounded-md text-xs">
                                                            {getInitials(u.displayName || u.email || 'U')}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold truncate">
                                                            {u.displayName || u.username || u.email}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground truncate">
                                                            {u.email}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {isCurrent ? (
                                                        <Badge variant="secondary" className="text-[10px]">Current</Badge>
                                                    ) : isSwitchingUser ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : (
                                                        <Badge variant="outline" className="text-[10px]">
                                                            {u.roles?.[0]?.title || u.role || 'User'}
                                                        </Badge>
                                                    )}
                                                </div>
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                        </ScrollArea>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}