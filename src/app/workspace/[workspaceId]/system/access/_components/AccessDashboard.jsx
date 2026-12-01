'use client';

import React, { useMemo, useState } from 'react';
import {
    Activity,
    Key,
    Shield,
    Users,
    Search,
    CheckCircle2,
    XCircle,
    ChevronDown,
    ChevronRight,
    ArrowUpRight,
    Layers,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { StatCard } from './dashboard/StatCard';
import { useAccess } from '@/providers/WorkspaceProvider';
import { getInitials } from '@/utils/functions';

export default function AccessDashboard({ onNavigateTab }) {
    const { users = [], roles = [], permissions = [] } = useAccess() || {};
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedUserIds, setExpandedUserIds] = useState({});
    const [expandedRoleIds, setExpandedRoleIds] = useState({});

    const activeUsers = useMemo(
        () => users.filter((u) => u?.isActive !== false),
        [users]
    );

    const assignedUsersCount = useMemo(
        () => users.filter((u) => Array.isArray(u?.roles) && u.roles.length > 0).length,
        [users]
    );

    const coveragePct = useMemo(() => {
        if (!users.length) return '0%';
        return `${Math.round((assignedUsersCount / users.length) * 100)}%`;
    }, [users.length, assignedUsersCount]);

    const permissionsByCategory = useMemo(() => {
        const map = new Map();
        for (const p of permissions) {
            const cat = p?.category || 'General';
            if (!map.has(cat)) map.set(cat, []);
            map.get(cat).push(p);
        }
        return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }, [permissions]);

    const q = searchQuery.trim().toLowerCase();

    const filteredUsers = useMemo(() => {
        if (!q) return users;
        return users.filter((u) => {
            const roleNames = (u.roles || []).map((r) => r.title || '').join(' ');
            const permVals = (u.roles || [])
                .flatMap((r) => (r.permissions || []).map((p) => `${p.title || ''} ${p.value || ''}`))
                .join(' ');
            return (
                (u.displayName || '').toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                roleNames.toLowerCase().includes(q) ||
                permVals.toLowerCase().includes(q)
            );
        });
    }, [users, q]);

    const filteredRoles = useMemo(() => {
        if (!q) return roles;
        return roles.filter((r) => {
            const permVals = (r.permissions || []).map((p) => `${p.title || ''} ${p.value || ''}`).join(' ');
            return (
                (r.title || '').toLowerCase().includes(q) ||
                (r.description || '').toLowerCase().includes(q) ||
                permVals.toLowerCase().includes(q)
            );
        });
    }, [roles, q]);

    const filteredCategories = useMemo(() => {
        if (!q) return permissionsByCategory;
        return permissionsByCategory
            .map(([cat, list]) => {
                const matched = list.filter(
                    (p) =>
                        cat.toLowerCase().includes(q) ||
                        (p.title || '').toLowerCase().includes(q) ||
                        (p.value || '').toLowerCase().includes(q) ||
                        (p.roles || []).some((r) => (r.title || '').toLowerCase().includes(q))
                );
                return matched.length > 0 ? [cat, matched] : null;
            })
            .filter(Boolean);
    }, [permissionsByCategory, q]);

    const toggleUserExpand = (id) => {
        setExpandedUserIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const toggleRoleExpand = (id) => {
        setExpandedRoleIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    return (
        <div className="space-y-6 pb-8">
            {/* Top KPI Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <StatCard
                    title="Total Users"
                    value={users.length}
                    description={`${activeUsers.length} active • ${users.length - assignedUsersCount} unassigned`}
                    icon={Users}
                />
                <StatCard
                    title="Total Roles"
                    value={roles.length}
                    description="Configured RBAC roles"
                    icon={Shield}
                />
                <StatCard
                    title="Permissions"
                    value={permissions.length}
                    description={`Across ${permissionsByCategory.length} categories`}
                    icon={Key}
                />
                <StatCard
                    title="Role Coverage"
                    value={coveragePct}
                    description={`${assignedUsersCount} of ${users.length} users have roles`}
                    icon={Activity}
                />
            </div>

            {/* Unified Search Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter all users, roles, and permissions..."
                        className="pl-9 h-9"
                    />
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>Showing {filteredUsers.length} users</span>
                    <span>•</span>
                    <span>{filteredRoles.length} roles</span>
                    <span>•</span>
                    <span>{permissions.length} permissions</span>
                </div>
            </div>

            {/* 1. All Users with Roles & Effective Permissions */}
            <Card className="border-border/60">
                <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Users className="w-4 h-4 text-primary" />
                            All Users & Effective Access ({filteredUsers.length})
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Complete list of workspace users, status, assigned roles, and effective permissions.
                        </CardDescription>
                    </div>
                    {onNavigateTab ? (
                        <Button variant="outline" size="sm" onClick={() => onNavigateTab('users')} className="gap-1 text-xs">
                            Manage Users <ArrowUpRight className="w-3.5 h-3.5" />
                        </Button>
                    ) : null}
                </CardHeader>
                <CardContent className="space-y-2">
                    {filteredUsers.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-4 text-center">No users match your filter.</p>
                    ) : (
                        filteredUsers.map((u) => {
                            const userRoles = u.roles || [];
                            const effectivePerms = Array.from(
                                new Map(
                                    userRoles
                                        .flatMap((r) => r.permissions || [])
                                        .map((p) => [p.id || p.value, p])
                                ).values()
                            );
                            const isExpanded = Boolean(expandedUserIds[u.id]);

                            return (
                                <div key={u.id} className="rounded-lg border border-border/50 bg-card/40 overflow-hidden">
                                    <div
                                        onClick={() => toggleUserExpand(u.id)}
                                        className="p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer hover:bg-muted/30 transition-colors"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            {isExpanded ? (
                                                <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                                            ) : (
                                                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                                            )}
                                            <Avatar className="h-8 w-8 shrink-0">
                                                <AvatarImage src={u.avatar || undefined} />
                                                <AvatarFallback className="text-xs font-semibold">
                                                    {getInitials(u.displayName || u.email || 'U')}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-semibold truncate">
                                                        {u.displayName || u.username || u.email}
                                                    </span>
                                                    {u.isActive !== false ? (
                                                        <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-emerald-500/30 text-emerald-600 gap-1">
                                                            <CheckCircle2 className="w-2.5 h-2.5" /> Active
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-destructive/30 text-destructive gap-1">
                                                            <XCircle className="w-2.5 h-2.5" /> Inactive
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 flex-wrap">
                                            {userRoles.length === 0 ? (
                                                <Badge variant="secondary" className="text-[10px]">No RBAC Role</Badge>
                                            ) : (
                                                userRoles.map((r) => (
                                                    <Badge
                                                        key={r.id}
                                                        variant="outline"
                                                        className="text-[11px] font-medium"
                                                        style={r.color ? { borderColor: `${r.color}55`, color: r.color, backgroundColor: `${r.color}12` } : undefined}
                                                    >
                                                        {r.title}
                                                    </Badge>
                                                ))
                                            )}
                                            <Badge variant="secondary" className="text-[10px]">
                                                {effectivePerms.length} perms
                                            </Badge>
                                        </div>
                                    </div>

                                    {isExpanded ? (
                                        <div className="px-4 pb-3 pt-2 border-t border-border/40 bg-muted/15">
                                            {effectivePerms.length === 0 ? (
                                                <p className="text-xs text-muted-foreground">No permissions assigned via roles.</p>
                                            ) : (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {effectivePerms.map((p) => (
                                                        <Badge key={p.id || p.value} variant="outline" className="text-[10px] font-mono">
                                                            {p.value || p.title}
                                                        </Badge>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })
                    )}
                </CardContent>
            </Card>

            {/* 2. All Roles & Assigned Users / Permissions */}
            <Card className="border-border/60">
                <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Shield className="w-4 h-4 text-primary" />
                            All Roles & Assignments ({filteredRoles.length})
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Every role with its assigned users and attached permissions.
                        </CardDescription>
                    </div>
                    {onNavigateTab ? (
                        <Button variant="outline" size="sm" onClick={() => onNavigateTab('roles')} className="gap-1 text-xs">
                            Manage Roles <ArrowUpRight className="w-3.5 h-3.5" />
                        </Button>
                    ) : null}
                </CardHeader>
                <CardContent>
                    {filteredRoles.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-4 text-center">No roles match your filter.</p>
                    ) : (
                        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                            {filteredRoles.map((r) => {
                                const roleUsers = r.users || [];
                                const rolePerms = r.permissions || [];
                                const isExpanded = Boolean(expandedRoleIds[r.id]);

                                return (
                                    <div key={r.id} className="p-3.5 rounded-lg border border-border/50 bg-card/40 flex flex-col justify-between gap-3">
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span
                                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                                        style={{ backgroundColor: r.color || '#6366f1' }}
                                                    />
                                                    <h3 className="text-sm font-bold truncate">{r.title}</h3>
                                                </div>
                                                <Badge variant="secondary" className="text-[10px] shrink-0">
                                                    {roleUsers.length} users • {rolePerms.length} perms
                                                </Badge>
                                            </div>
                                            {r.description ? (
                                                <p className="text-xs text-muted-foreground line-clamp-2">{r.description}</p>
                                            ) : null}

                                            {roleUsers.length > 0 ? (
                                                <div className="flex flex-wrap gap-1 pt-1">
                                                    {roleUsers.slice(0, 5).map((ru) => (
                                                        <Badge key={ru.id} variant="outline" className="text-[10px]">
                                                            {ru.displayName || ru.email}
                                                        </Badge>
                                                    ))}
                                                    {roleUsers.length > 5 ? (
                                                        <Badge variant="outline" className="text-[10px]">+{roleUsers.length - 5} more</Badge>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                        </div>

                                        <div className="pt-2 border-t border-border/40 space-y-2">
                                            <div className="flex flex-wrap gap-1">
                                                {(isExpanded ? rolePerms : rolePerms.slice(0, 4)).map((p) => (
                                                    <Badge key={p.id || p.value} variant="outline" className="text-[10px] font-mono">
                                                        {p.value || p.title}
                                                    </Badge>
                                                ))}
                                                {rolePerms.length === 0 ? (
                                                    <span className="text-[11px] text-muted-foreground">No permissions attached</span>
                                                ) : null}
                                            </div>
                                            {rolePerms.length > 4 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => toggleRoleExpand(r.id)}
                                                    className="text-[11px] font-medium text-primary hover:underline"
                                                >
                                                    {isExpanded ? 'Show less' : `Show all ${rolePerms.length} permissions`}
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* 3. All Permissions Grouped by Category */}
            <Card className="border-border/60">
                <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Key className="w-4 h-4 text-primary" />
                            All Permissions by Category ({permissions.length})
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Full permission catalog grouped by category with assigned roles.
                        </CardDescription>
                    </div>
                    {onNavigateTab ? (
                        <Button variant="outline" size="sm" onClick={() => onNavigateTab('permissions')} className="gap-1 text-xs">
                            Manage Permissions <ArrowUpRight className="w-3.5 h-3.5" />
                        </Button>
                    ) : null}
                </CardHeader>
                <CardContent className="space-y-4">
                    {filteredCategories.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-4 text-center">No permissions match your filter.</p>
                    ) : (
                        filteredCategories.map(([category, perms]) => (
                            <div key={category} className="rounded-lg border border-border/50 p-3 space-y-2.5 bg-card/30">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <Layers className="w-3.5 h-3.5 text-primary" />
                                        <span className="text-xs font-bold uppercase tracking-wider">{category}</span>
                                    </div>
                                    <Badge variant="secondary" className="text-[10px]">{perms.length}</Badge>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {perms.map((p) => (
                                        <div key={p.id} className="p-2 rounded border border-border/40 bg-background/60 space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-medium truncate">{p.title || p.value}</span>
                                            </div>
                                            <p className="text-[10px] font-mono text-muted-foreground truncate">{p.value}</p>
                                            <div className="flex flex-wrap gap-1 pt-0.5">
                                                {(p.roles || []).length === 0 ? (
                                                    <span className="text-[10px] text-muted-foreground">Unassigned</span>
                                                ) : (
                                                    (p.roles || []).map((r) => (
                                                        <Badge key={r.id} variant="outline" className="text-[9px] px-1 py-0 h-4">
                                                            {r.title}
                                                        </Badge>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
