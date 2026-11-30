'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Brain, BookOpen, Plug, Clock, Plus, Trash2, Play, Sparkles, Loader2, MessageSquare, Send, QrCode, RefreshCw, Unplug } from 'lucide-react';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
    listAgentMemoriesAction,
    upsertAgentMemoryAction,
    deleteAgentMemoryAction,
    listAgentSkillsAction,
    upsertAgentSkillAction,
    deleteAgentSkillAction,
    listMcpServersAction,
    upsertMcpServerAction,
    deleteMcpServerAction,
    listAgentSchedulesAction,
    createAgentScheduleAction,
    toggleAgentScheduleAction,
    deleteAgentScheduleAction,
    getWhatsappBridgeAction,
    saveWhatsappBridgeAction,
    testWhatsappBridgeAction,
    connectFlowgenixWhatsappQrAction,
    getFlowgenixWhatsappQrStatusAction,
    disconnectFlowgenixWhatsappQrAction,
} from '../../_action/hermes-actions';

export function HermesTab({ workspaceId }) {
    const [subTab, setSubTab] = useState('memory');
    const [loading, setLoading] = useState(true);
    const [memories, setMemories] = useState([]);
    const [skills, setSkills] = useState([]);
    const [mcpServers, setMcpServers] = useState([]);
    const [schedules, setSchedules] = useState([]);

    const [memForm, setMemForm] = useState({ scope: 'WORKSPACE', key: '', content: '' });
    const [skillForm, setSkillForm] = useState({ name: '', description: '', instructions: '' });
    const [mcpForm, setMcpForm] = useState({ name: '', url: '' });
    const [schedForm, setSchedForm] = useState({ name: '', cronExpression: '0 9 * * *', prompt: '' });
    const [runningScheduleId, setRunningScheduleId] = useState(null);

    const [waCredentials, setWaCredentials] = useState([]);
    const [waAgents, setWaAgents] = useState([]);
    const [waConfig, setWaConfig] = useState({
        enabled: false,
        credentialId: '',
        targetAgent: 'agent/main',
        allowedPhones: '',
        allowAllSenders: false,
        triggerPrefix: '',
    });
    const [savingWa, setSavingWa] = useState(false);
    const [waTestTo, setWaTestTo] = useState('');
    const [waTestMsg, setWaTestMsg] = useState('Hello from FlowGenix! Your WhatsApp agent bridge is ready.');
    const [sendingWaTest, setSendingWaTest] = useState(false);

    const [qrState, setQrState] = useState({ status: 'DISCONNECTED', qrCode: null, phoneNumber: null, deviceName: null });
    const [connectingQr, setConnectingQr] = useState(false);

    const refreshQrStatus = useCallback(async () => {
        if (!workspaceId) return;
        const res = await getFlowgenixWhatsappQrStatusAction(workspaceId);
        if (res.success && res.data) {
            setQrState(res.data);
        }
    }, [workspaceId]);

    const refreshAll = useCallback(async () => {
        if (!workspaceId) return;
        setLoading(true);
        try {
            const [m, s, mcp, sch, wa, qr] = await Promise.all([
                listAgentMemoriesAction(workspaceId),
                listAgentSkillsAction(workspaceId),
                listMcpServersAction(workspaceId),
                listAgentSchedulesAction(workspaceId),
                getWhatsappBridgeAction(workspaceId),
                getFlowgenixWhatsappQrStatusAction(workspaceId),
            ]);
            if (m.success) setMemories(m.data || []);
            if (s.success) setSkills(s.data || []);
            if (mcp.success) setMcpServers(mcp.data || []);
            if (sch.success) setSchedules(sch.data || []);
            if (wa.success && wa.data) {
                if (wa.data.config) setWaConfig(wa.data.config);
                setWaCredentials(wa.data.credentials || []);
                setWaAgents(wa.data.agents || []);
            }
            if (qr.success && qr.data) {
                setQrState(qr.data);
            }
        } finally {
            setLoading(false);
        }
    }, [workspaceId]);

    useEffect(() => {
        if (qrState.status !== 'CONNECTING' && qrState.status !== 'QR_REQUIRED') return;
        const timer = setInterval(() => {
            refreshQrStatus();
        }, 2500);
        return () => clearInterval(timer);
    }, [qrState.status, refreshQrStatus]);

    useEffect(() => {
        refreshAll();
    }, [refreshAll]);

    const handleSaveMemory = async (e) => {
        e.preventDefault();
        if (!memForm.key.trim() || !memForm.content.trim()) return toast.error('Key and content required');
        const res = await upsertAgentMemoryAction(workspaceId, memForm);
        if (!res.success) return toast.error(res.error || 'Failed to save memory');
        toast.success('Memory saved');
        setMemForm({ scope: 'WORKSPACE', key: '', content: '' });
        refreshAll();
    };

    const handleSaveSkill = async (e) => {
        e.preventDefault();
        if (!skillForm.name.trim() || !skillForm.instructions.trim()) {
            return toast.error('Skill name and instructions required');
        }
        const res = await upsertAgentSkillAction(workspaceId, skillForm);
        if (!res.success) return toast.error(res.error || 'Failed to save skill');
        toast.success('Skill saved');
        setSkillForm({ name: '', description: '', instructions: '' });
        refreshAll();
    };

    const handleSaveMcp = async (e) => {
        e.preventDefault();
        if (!mcpForm.name.trim() || !mcpForm.url.trim()) return toast.error('Name and MCP endpoint URL required');
        const res = await upsertMcpServerAction(workspaceId, mcpForm);
        if (!res.success) return toast.error(res.error || 'Failed to add MCP server');
        toast.success('MCP server connected');
        setMcpForm({ name: '', url: '' });
        refreshAll();
    };

    const handleSaveSchedule = async (e) => {
        e.preventDefault();
        if (!schedForm.name.trim() || !schedForm.prompt.trim()) return toast.error('Name and prompt required');
        const res = await createAgentScheduleAction(workspaceId, schedForm);
        if (!res.success) return toast.error(res.error || 'Failed to create schedule');
        toast.success('Autonomous schedule created');
        setSchedForm({ name: '', cronExpression: '0 9 * * *', prompt: '' });
        refreshAll();
    };

    const handleRunScheduleNow = async (sched) => {
        setRunningScheduleId(sched.id);
        try {
            const res = await fetch('/api/flowgenix/cron', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ workspaceId, scheduleId: sched.id }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data.error || 'Execution failed');
            toast.success(`Executed "${sched.name}"`);
            refreshAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setRunningScheduleId(null);
        }
    };

    return (
        <div className="space-y-4 p-2">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-sm font-bold flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-primary" />
                        FlowGenix Autonomous Core
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Persistent Memory, Progressive-Disclosure Skills (SKILL.md), MCP Tool Servers, and Cron Schedules.
                    </p>
                </div>
                {loading ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /> : null}
            </div>

            <Tabs value={subTab} onValueChange={setSubTab} className="space-y-4">
                <TabsList className="bg-muted/40 p-1 rounded-lg">
                    <TabsTrigger value="memory" className="gap-1.5 text-xs">
                        <Brain className="w-3.5 h-3.5" /> Memory ({memories.length})
                    </TabsTrigger>
                    <TabsTrigger value="skills" className="gap-1.5 text-xs">
                        <BookOpen className="w-3.5 h-3.5" /> Skills ({skills.length})
                    </TabsTrigger>
                    <TabsTrigger value="mcp" className="gap-1.5 text-xs">
                        <Plug className="w-3.5 h-3.5" /> MCP ({mcpServers.length})
                    </TabsTrigger>
                    <TabsTrigger value="schedules" className="gap-1.5 text-xs">
                        <Clock className="w-3.5 h-3.5" /> Schedules ({schedules.length})
                    </TabsTrigger>
                    <TabsTrigger value="whatsapp" className="gap-1.5 text-xs">
                        <MessageSquare className="w-3.5 h-3.5" /> WhatsApp {waConfig.enabled ? '• Live' : ''}
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="memory" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card className="lg:col-span-1">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Add Persistent Memory</CardTitle>
                            <CardDescription className="text-xs">Injected across sessions into FlowGenix agents.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleSaveMemory} className="space-y-3">
                                <Input
                                    placeholder="Key (e.g. hiring_tone, tech_stack)"
                                    value={memForm.key}
                                    onChange={(e) => setMemForm({ ...memForm, key: e.target.value })}
                                />
                                <Textarea
                                    rows={4}
                                    placeholder="Fact, preference, or environment rule..."
                                    value={memForm.content}
                                    onChange={(e) => setMemForm({ ...memForm, content: e.target.value })}
                                />
                                <Button type="submit" size="sm" className="w-full gap-1.5">
                                    <Plus className="w-3.5 h-3.5" /> Save Memory
                                </Button>
                            </form>
                        </CardContent>
                    </Card>

                    <Card className="lg:col-span-2">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Curated Memory Store</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {memories.length === 0 ? (
                                <p className="text-xs text-muted-foreground">No memories saved yet. Agents can also save them automatically via memory_save.</p>
                            ) : (
                                memories.map((m) => (
                                    <div key={m.id} className="flex items-start justify-between gap-3 p-3 rounded-lg border border-border/50 bg-background/50">
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <Badge variant="outline" className="text-[10px]">{m.scope}</Badge>
                                                <span className="text-xs font-bold">{m.key}</span>
                                            </div>
                                            <p className="text-xs text-muted-foreground whitespace-pre-wrap">{m.content}</p>
                                        </div>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7 text-destructive shrink-0"
                                            onClick={async () => {
                                                await deleteAgentMemoryAction(workspaceId, m.id);
                                                refreshAll();
                                            }}
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </Button>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="skills" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card className="lg:col-span-1">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Create SKILL.md</CardTitle>
                            <CardDescription className="text-xs">Loaded on demand via load_skill tool.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleSaveSkill} className="space-y-3">
                                <Input
                                    placeholder="Skill slug (e.g. screen-resume)"
                                    value={skillForm.name}
                                    onChange={(e) => setSkillForm({ ...skillForm, name: e.target.value })}
                                />
                                <Input
                                    placeholder="Short description (when to use)"
                                    value={skillForm.description}
                                    onChange={(e) => setSkillForm({ ...skillForm, description: e.target.value })}
                                />
                                <Textarea
                                    rows={6}
                                    placeholder="Step-by-step instructions (Markdown)..."
                                    value={skillForm.instructions}
                                    onChange={(e) => setSkillForm({ ...skillForm, instructions: e.target.value })}
                                />
                                <Button type="submit" size="sm" className="w-full gap-1.5">
                                    <Plus className="w-3.5 h-3.5" /> Save Skill
                                </Button>
                            </form>
                        </CardContent>
                    </Card>

                    <Card className="lg:col-span-2">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Skill Library</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {skills.length === 0 ? (
                                <p className="text-xs text-muted-foreground">No skills yet. Agents can auto-author skills using save_skill.</p>
                            ) : (
                                skills.map((sk) => (
                                    <div key={sk.id} className="p-3 rounded-lg border border-border/50 bg-background/50 space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-bold font-mono">{sk.name}</span>
                                                {sk.autoGenerated ? <Badge className="text-[10px]">Auto-learned</Badge> : null}
                                                <Badge variant="secondary" className="text-[10px]">{sk.usageCount} uses</Badge>
                                            </div>
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-7 w-7 text-destructive"
                                                onClick={async () => {
                                                    await deleteAgentSkillAction(workspaceId, sk.id);
                                                    refreshAll();
                                                }}
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </Button>
                                        </div>
                                        <p className="text-xs text-muted-foreground">{sk.description}</p>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="mcp" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card className="lg:col-span-1">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Connect MCP Server</CardTitle>
                            <CardDescription className="text-xs">Exposes JSON-RPC MCP tools as mcp__server__tool.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleSaveMcp} className="space-y-3">
                                <Input
                                    placeholder="Server name (e.g. github, postgres)"
                                    value={mcpForm.name}
                                    onChange={(e) => setMcpForm({ ...mcpForm, name: e.target.value })}
                                />
                                <Input
                                    placeholder="https://your-mcp-server.com/mcp"
                                    value={mcpForm.url}
                                    onChange={(e) => setMcpForm({ ...mcpForm, url: e.target.value })}
                                />
                                <Button type="submit" size="sm" className="w-full gap-1.5">
                                    <Plus className="w-3.5 h-3.5" /> Add MCP Server
                                </Button>
                            </form>
                        </CardContent>
                    </Card>

                    <Card className="lg:col-span-2">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Connected MCP Servers</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {mcpServers.length === 0 ? (
                                <p className="text-xs text-muted-foreground">No MCP servers configured.</p>
                            ) : (
                                mcpServers.map((srv) => (
                                    <div key={srv.id} className="flex items-center justify-between p-3 rounded-lg border border-border/50 bg-background/50">
                                        <div>
                                            <p className="text-xs font-bold">{srv.name}</p>
                                            <p className="text-[11px] text-muted-foreground font-mono">{srv.url}</p>
                                        </div>
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7 text-destructive"
                                            onClick={async () => {
                                                await deleteMcpServerAction(workspaceId, srv.id);
                                                refreshAll();
                                            }}
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </Button>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="schedules" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card className="lg:col-span-1">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Schedule Autonomous Job</CardTitle>
                            <CardDescription className="text-xs">Run an agent prompt on a cron schedule.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleSaveSchedule} className="space-y-3">
                                <Input
                                    placeholder="Job name (e.g. Daily Candidate Digest)"
                                    value={schedForm.name}
                                    onChange={(e) => setSchedForm({ ...schedForm, name: e.target.value })}
                                />
                                <Input
                                    placeholder="Cron expression (e.g. 0 9 * * *)"
                                    value={schedForm.cronExpression}
                                    onChange={(e) => setSchedForm({ ...schedForm, cronExpression: e.target.value })}
                                />
                                <Textarea
                                    rows={4}
                                    placeholder="Prompt for the agent to run..."
                                    value={schedForm.prompt}
                                    onChange={(e) => setSchedForm({ ...schedForm, prompt: e.target.value })}
                                />
                                <Button type="submit" size="sm" className="w-full gap-1.5">
                                    <Plus className="w-3.5 h-3.5" /> Create Schedule
                                </Button>
                            </form>
                        </CardContent>
                    </Card>

                    <Card className="lg:col-span-2">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Autonomous Schedules</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {schedules.length === 0 ? (
                                <p className="text-xs text-muted-foreground">No scheduled agent jobs yet.</p>
                            ) : (
                                schedules.map((sch) => (
                                    <div key={sch.id} className="p-3 rounded-lg border border-border/50 bg-background/50 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-bold">{sch.name}</span>
                                                <Badge variant="outline" className="text-[10px] font-mono">{sch.cronExpression}</Badge>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Switch
                                                    checked={sch.enabled}
                                                    onCheckedChange={async (checked) => {
                                                        await toggleAgentScheduleAction(workspaceId, sch.id, checked);
                                                        refreshAll();
                                                    }}
                                                />
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 px-2 text-xs gap-1"
                                                    disabled={runningScheduleId === sch.id}
                                                    onClick={() => handleRunScheduleNow(sch)}
                                                >
                                                    {runningScheduleId === sch.id ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                    ) : (
                                                        <Play className="w-3 h-3" />
                                                    )}
                                                    Run
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7 text-destructive"
                                                    onClick={async () => {
                                                        await deleteAgentScheduleAction(workspaceId, sch.id);
                                                        refreshAll();
                                                    }}
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </Button>
                                            </div>
                                        </div>
                                        <p className="text-xs text-muted-foreground">{sch.prompt}</p>
                                        {sch.lastOutput ? (
                                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/5 p-2 rounded">
                                                Last run: {sch.lastOutput.slice(0, 240)}
                                            </p>
                                        ) : null}
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="whatsapp" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card className="lg:col-span-3">
                        <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                            <div>
                                <CardTitle className="text-sm flex items-center gap-2">
                                    <QrCode className="w-4 h-4 text-primary" />
                                    Link Personal WhatsApp via QR Code
                                    <Badge
                                        variant={qrState.status === 'CONNECTED' ? 'default' : 'outline'}
                                        className="text-[10px]"
                                    >
                                        {qrState.status}
                                    </Badge>
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Scan with WhatsApp Linked Devices to chat directly with your FlowGenix agent (supports &quot;Message Yourself&quot;).
                                </CardDescription>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={refreshQrStatus}
                                    className="h-8 gap-1.5 text-xs"
                                >
                                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                                </Button>
                                {qrState.status === 'CONNECTED' ? (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="destructive"
                                        className="h-8 gap-1.5 text-xs"
                                        onClick={async () => {
                                            await disconnectFlowgenixWhatsappQrAction(workspaceId);
                                            toast.success('WhatsApp disconnected');
                                            refreshQrStatus();
                                        }}
                                    >
                                        <Unplug className="w-3.5 h-3.5" /> Disconnect
                                    </Button>
                                ) : (
                                    <Button
                                        type="button"
                                        size="sm"
                                        className="h-8 gap-1.5 text-xs"
                                        disabled={connectingQr}
                                        onClick={async () => {
                                            setConnectingQr(true);
                                            try {
                                                const res = await connectFlowgenixWhatsappQrAction(workspaceId, { forceNewQr: true });
                                                if (!res.success) throw new Error(res.error || 'Failed to start QR session');
                                                if (res.data) setQrState(res.data);
                                                toast.success('QR session started — scan the code below');
                                            } catch (err) {
                                                toast.error(err.message);
                                            } finally {
                                                setConnectingQr(false);
                                            }
                                        }}
                                    >
                                        {connectingQr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
                                        Generate QR Code
                                    </Button>
                                )}
                            </div>
                        </CardHeader>
                        <CardContent>
                            {qrState.status === 'CONNECTED' ? (
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs">
                                    <div className="flex flex-col gap-0.5">
                                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                            Connected: {qrState.phoneNumber || 'WhatsApp Linked'} ({qrState.deviceName || 'Linked Device'})
                                        </span>
                                        <span className="text-muted-foreground">
                                            Send a message to yourself or from an allowed number to talk to your FlowGenix agent.
                                        </span>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-8 gap-1.5 text-xs shrink-0"
                                        disabled={sendingWaTest}
                                        onClick={async () => {
                                            setSendingWaTest(true);
                                            try {
                                                const res = await testWhatsappBridgeAction(workspaceId, {
                                                    viaQr: true,
                                                    to: qrState.phoneNumber || '',
                                                    message: 'Hello from FlowGenix! Test message to your connected number.',
                                                });
                                                if (!res.success) throw new Error(res.error || 'Failed to send test');
                                                toast.success(`Test message sent to ${res.to || 'self'}!`);
                                            } catch (err) {
                                                toast.error(err.message);
                                            } finally {
                                                setSendingWaTest(false);
                                            }
                                        }}
                                    >
                                        {sendingWaTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                                        Send Test to Self
                                    </Button>
                                </div>
                            ) : qrState.qrCode ? (
                                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-lg border border-border/50 bg-background/60">
                                    <img
                                        src={qrState.qrCode}
                                        alt="WhatsApp QR Code"
                                        className="w-48 h-48 rounded-lg border bg-white p-2"
                                    />
                                    <div className="space-y-1.5 text-xs text-muted-foreground">
                                        <p className="font-semibold text-foreground">Scan with WhatsApp:</p>
                                        <p>1. Open WhatsApp on your phone</p>
                                        <p>2. Tap Menu (⋮) or Settings → Linked Devices → Link a Device</p>
                                        <p>3. Point your camera at this QR code</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {qrState.status === 'CONNECTING' ? (
                                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                            <Loader2 className="w-4 h-4 animate-spin text-primary" />
                                            <span>Connecting to WhatsApp and generating QR code...</span>
                                        </div>
                                    ) : (
                                        <p className="text-xs text-muted-foreground">
                                            Click <strong>Generate QR Code</strong> to link your WhatsApp account, or configure WhatsApp Cloud API below.
                                        </p>
                                    )}
                                    {qrState.lastError ? (
                                        <p className="text-xs text-destructive">
                                            Last error: {qrState.lastError}
                                        </p>
                                    ) : null}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="lg:col-span-2">
                        <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                            <div>
                                <CardTitle className="text-sm">WhatsApp Agent Bridge</CardTitle>
                                <CardDescription className="text-xs">
                                    Talk with your FlowGenix agent directly on WhatsApp (uses Memory, Skills & MCP tools).
                                </CardDescription>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-medium">{waConfig.enabled ? 'Enabled' : 'Disabled'}</span>
                                <Switch
                                    checked={waConfig.enabled}
                                    onCheckedChange={(checked) => setWaConfig((p) => ({ ...p, enabled: checked }))}
                                />
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">WhatsApp Cloud Number</Label>
                                    <Select
                                        value={waConfig.credentialId || 'auto'}
                                        onValueChange={(val) =>
                                            setWaConfig((p) => ({ ...p, credentialId: val === 'auto' ? '' : val }))
                                        }
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Select WhatsApp Cloud credential" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="auto">Default Workspace WhatsApp</SelectItem>
                                            {waCredentials.map((c) => (
                                                <SelectItem key={c.id} value={c.id}>
                                                    {c.displayPhone} ({c.phoneNumberId || c.id.slice(0, 8)})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-1.5">
                                    <Label className="text-xs">Target FlowGenix Agent</Label>
                                    <Select
                                        value={waConfig.targetAgent || 'agent/main'}
                                        onValueChange={(val) => setWaConfig((p) => ({ ...p, targetAgent: val }))}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Select Agent" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="agent/main">Master Orchestrator (agent/main)</SelectItem>
                                            {waAgents.map((a) => (
                                                <SelectItem key={a.id} value={`agent/${a.name}`}>
                                                    {a.name} {a.role ? `(${a.role})` : ''}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs">Allowed Sender Phone Numbers (comma-separated)</Label>
                                <Input
                                    placeholder="e.g. 916353608548, 919876543210"
                                    value={waConfig.allowedPhones}
                                    onChange={(e) => setWaConfig((p) => ({ ...p, allowedPhones: e.target.value }))}
                                />
                                <p className="text-[11px] text-muted-foreground">
                                    Only these numbers can chat with your FlowGenix agent unless &quot;Allow all senders&quot; is turned on.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Optional Trigger Prefix (e.g. /ai)</Label>
                                    <Input
                                        placeholder="Leave blank to reply to all messages"
                                        value={waConfig.triggerPrefix}
                                        onChange={(e) => setWaConfig((p) => ({ ...p, triggerPrefix: e.target.value }))}
                                    />
                                </div>

                                <div className="flex items-center justify-between p-2.5 rounded-lg border border-border/50">
                                    <Label className="text-xs cursor-pointer">Allow all senders</Label>
                                    <Switch
                                        checked={waConfig.allowAllSenders}
                                        onCheckedChange={(checked) =>
                                            setWaConfig((p) => ({ ...p, allowAllSenders: checked }))
                                        }
                                    />
                                </div>
                            </div>

                            <Button
                                type="button"
                                size="sm"
                                disabled={savingWa}
                                onClick={async () => {
                                    setSavingWa(true);
                                    try {
                                        const res = await saveWhatsappBridgeAction(workspaceId, waConfig);
                                        if (!res.success) throw new Error(res.error || 'Failed to save');
                                        toast.success('WhatsApp bridge settings saved');
                                    } catch (err) {
                                        toast.error(err.message);
                                    } finally {
                                        setSavingWa(false);
                                    }
                                }}
                            >
                                {savingWa ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : null}
                                Save WhatsApp Settings
                            </Button>
                        </CardContent>
                    </Card>

                    <Card className="lg:col-span-1">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-sm">Test WhatsApp Delivery</CardTitle>
                            <CardDescription className="text-xs">Send a test message from FlowGenix to your WhatsApp.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Input
                                placeholder="Your WhatsApp number (e.g. 916353608548)"
                                value={waTestTo}
                                onChange={(e) => setWaTestTo(e.target.value)}
                            />
                            <Textarea
                                rows={4}
                                value={waTestMsg}
                                onChange={(e) => setWaTestMsg(e.target.value)}
                            />
                            <Button
                                type="button"
                                size="sm"
                                className="w-full gap-1.5"
                                disabled={sendingWaTest}
                                onClick={async () => {
                                    if (!waTestTo.trim()) return toast.error('Enter a recipient phone number');
                                    setSendingWaTest(true);
                                    try {
                                        const res = await testWhatsappBridgeAction(workspaceId, {
                                            to: waTestTo,
                                            message: waTestMsg,
                                        });
                                        if (!res.success) throw new Error(res.error || 'Failed to send test');
                                        toast.success('Test WhatsApp message sent!');
                                    } catch (err) {
                                        toast.error(err.message);
                                    } finally {
                                        setSendingWaTest(false);
                                    }
                                }}
                            >
                                {sendingWaTest ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <Send className="w-3.5 h-3.5" />
                                )}
                                Send Test Message
                            </Button>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
