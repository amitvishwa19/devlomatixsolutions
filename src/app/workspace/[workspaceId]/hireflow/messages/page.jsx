'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
    Search,
    RefreshCw,
    MessageSquare,
    Phone,
    UserPlus,
    UserCheck,
    Tag,
    Check,
    CheckCheck,
    AlertCircle,
    Loader2,
    ArrowLeft,
    Briefcase,
    FileText,
    ExternalLink,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { useAction } from '@/hooks/use-action';
import { useCrmSocket } from '@/providers/CrmSocketProvider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { getHireflowConversationsAction } from '../_actions/message-actions';
import { getThreadMessages } from '../../konnectx/chats/_actions/get-thread-messages';
import { sendMessage } from '../../konnectx/chats/_actions/send-message';
import { getTemplates } from '../../konnectx/template/_actions/get-templates';
import ChatInputBar from '../../konnectx/chats/_components/ChatInputBar';
import MessageBubble from '../../konnectx/chats/_components/MessageBubble';
import { CandidateModal } from '../_components/CandidateModal';

function MessageStatus({ status }) {
    const s = String(status || '').toUpperCase();
    if (s === 'READ') return <CheckCheck className="w-3 h-3 text-sky-400" />;
    if (s === 'DELIVERED') return <CheckCheck className="w-3 h-3" />;
    if (s === 'FAILED') return <AlertCircle className="w-3 h-3 text-destructive" />;
    return <Check className="w-3 h-3" />;
}

function parseLastMessagePreview(lastMessage) {
    if (!lastMessage) return '';
    if (typeof lastMessage !== 'string') return String(lastMessage.text || '');
    try {
        const parsed = JSON.parse(lastMessage);
        if (parsed?.text) return parsed.text;
        if (parsed?.caption) return parsed.caption;
        if (parsed?.type) return `[${parsed.type}]`;
    } catch {
        // Plain string
    }
    return lastMessage;
}

export default function HireflowMessagesPage() {
    const { workspaceId } = useParams();
    const router = useRouter();
    const { socket, isConnected } = useCrmSocket() || {};

    const [conversations, setConversations] = useState([]);
    const [selectedJid, setSelectedJid] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasMoreByJid, setHasMoreByJid] = useState({});
    const [searchTerm, setSearchTerm] = useState('');
    const [activeFilter, setActiveFilter] = useState('all'); // all | job_application | hireflow | unread
    const [templates, setTemplates] = useState([]);
    const [isCandidateModalOpen, setIsCandidateModalOpen] = useState(false);
    const [isResumeModalOpen, setIsResumeModalOpen] = useState(false);

    const messagesEndRef = useRef(null);

    const { execute: fetchConversations } = useAction(getHireflowConversationsAction, {
        onSuccess: (data) => {
            const list = data?.conversations || [];
            setConversations(list);
            setIsLoading(false);
            setIsRefreshing(false);
            if (!selectedJid && list.length > 0) {
                setSelectedJid(list[0].jid);
            }
        },
        onError: (err) => {
            toast.error(err || 'Failed to load HireFlow messages');
            setIsLoading(false);
            setIsRefreshing(false);
        },
    });

    const { execute: fetchTemplates } = useAction(getTemplates, {
        onSuccess: (data) => {
            if (Array.isArray(data?.templates)) {
                setTemplates(data.templates);
            } else if (Array.isArray(data)) {
                setTemplates(data);
            }
        },
    });

    const { execute: loadThread } = useAction(getThreadMessages, {
        onSuccess: (data, input) => {
            setIsLoadingMore(false);
            const older = data?.messages || [];
            const targetJid = input?.jid;
            if (!targetJid) return;

            setHasMoreByJid((prev) => ({
                ...prev,
                [targetJid]: Boolean(data?.hasMore),
            }));

            if (older.length > 0) {
                setConversations((prev) =>
                    prev.map((c) => {
                        if (c.jid !== targetJid) return c;
                        const existingIds = new Set((c.messages || []).map((m) => m.id));
                        const uniqueOlder = older.filter((m) => !existingIds.has(m.id));
                        return {
                            ...c,
                            messages: [...uniqueOlder, ...(c.messages || [])],
                        };
                    })
                );
            }
        },
        onError: (err) => {
            setIsLoadingMore(false);
            toast.error(err || 'Failed to load older messages');
        },
    });

    const { execute: dispatchMessage } = useAction(sendMessage, {
        onError: (err) => {
            toast.error(err || 'Failed to send WhatsApp message');
        },
    });

    const loadAll = useCallback(
        (silent = false) => {
            if (!workspaceId) return;
            if (!silent) setIsRefreshing(true);
            fetchConversations({ workspaceId, limit: 1500 });
        },
        [workspaceId, fetchConversations]
    );

    useEffect(() => {
        if (!workspaceId) return;
        setIsLoading(true);
        fetchConversations({ workspaceId, limit: 1500 });
        fetchTemplates({ workspaceId });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [workspaceId]);

    useEffect(() => {
        if (!socket || !isConnected) return;

        const handleIncoming = () => {
            loadAll(true);
        };

        socket.on('konnectx:cloud:message:new', handleIncoming);
        return () => {
            socket.off('konnectx:cloud:message:new', handleIncoming);
        };
    }, [socket, isConnected, loadAll]);

    const selectedChat = useMemo(
        () => conversations.find((c) => c.jid === selectedJid) || null,
        [conversations, selectedJid]
    );

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [selectedJid, selectedChat?.messages?.length]);

    const filteredConversations = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return conversations.filter((conv) => {
            if (activeFilter === 'unread' && !(conv.unreadCount > 0)) return false;
            if (activeFilter === 'job_application' && !conv.labelTypes?.includes('job_application')) return false;
            if (activeFilter === 'hireflow' && !conv.labelTypes?.includes('hireflow')) return false;

            if (!q) return true;
            const preview = parseLastMessagePreview(conv.lastMessage).toLowerCase();
            const labels = (conv.matchedLabels || []).join(' ').toLowerCase();
            return (
                (conv.name || '').toLowerCase().includes(q) ||
                (conv.phone || '').toLowerCase().includes(q) ||
                (conv.jid || '').toLowerCase().includes(q) ||
                preview.includes(q) ||
                labels.includes(q)
            );
        });
    }, [conversations, activeFilter, searchTerm]);

    const handleSendText = useCallback(
        async (text) => {
            if (!selectedChat || !workspaceId || !text?.trim()) return;
            const trimmed = text.trim();
            const optimisticId = `temp-${Date.now()}`;
            const nowSec = Math.floor(Date.now() / 1000);

            const optimisticMsg = {
                id: optimisticId,
                jid: selectedChat.jid,
                text: trimmed,
                fromMe: true,
                timestamp: nowSec,
                status: 'SENT',
                metadata: { type: 'text' },
                createdAt: new Date().toISOString(),
            };

            setConversations((prev) =>
                prev.map((c) =>
                    c.jid === selectedChat.jid
                        ? {
                              ...c,
                              lastMessage: JSON.stringify({ text: trimmed, type: 'text', timestamp: nowSec }),
                              timestamp: nowSec,
                              fromMe: true,
                              messages: [...(c.messages || []), optimisticMsg],
                          }
                        : c
                )
            );

            setIsSending(true);
            try {
                const res = await dispatchMessage({
                    workspaceId,
                    to: selectedChat.jid,
                    type: 'text',
                    body: trimmed,
                    text: trimmed,
                });
                if (res?.error) {
                    setConversations((prev) =>
                        prev.map((c) =>
                            c.jid === selectedChat.jid
                                ? { ...c, messages: (c.messages || []).filter((m) => m.id !== optimisticId) }
                                : c
                        )
                    );
                } else {
                    loadAll(true);
                }
            } finally {
                setIsSending(false);
            }
        },
        [selectedChat, workspaceId, dispatchMessage, loadAll]
    );

    const handleLoadOlder = () => {
        if (!selectedChat || isLoadingMore) return;
        const firstMsg = selectedChat.messages?.[0];
        if (!firstMsg) return;
        setIsLoadingMore(true);
        loadThread({
            workspaceId,
            jid: selectedChat.jid,
            beforeTimestamp: firstMsg.timestamp,
            limit: 50,
        });
    };

    return (
        <div className="flex flex-col h-[calc(100vh-5.5rem)] p-4 gap-4 animate-in fade-in duration-500">
            {/* Top Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                        <MessageSquare className="w-5 h-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-xl font-bold">HireFlow Messages</h1>
                            <Badge variant="secondary" className="text-[11px]">
                                {conversations.length}
                            </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            WhatsApp Cloud conversations tagged as <span className="font-medium text-foreground">Job Application</span> or <span className="font-medium text-foreground">HireFlow</span> in KonnectX.
                        </p>
                    </div>
                </div>

                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadAll(false)}
                    disabled={isRefreshing || isLoading}
                    className="gap-2 self-start sm:self-auto"
                >
                    <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                    Refresh
                </Button>
            </div>

            {/* Two-Pane Chat Container */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 border border-border/60 rounded-xl overflow-hidden bg-card/40 backdrop-blur-xl shadow-sm">
                {/* Left Pane: Conversation List */}
                <div
                    className={`md:col-span-4 lg:col-span-4 border-r border-border/50 flex flex-col min-h-0 ${
                        selectedJid ? 'hidden md:flex' : 'flex'
                    }`}
                >
                    <div className="p-3 border-b border-border/50 space-y-2.5 shrink-0">
                        <div className="relative">
                            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Search candidate, phone, tag..."
                                className="pl-9 h-9 bg-background/60"
                            />
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                            {[
                                { id: 'all', label: 'All' },
                                { id: 'job_application', label: 'Job Application' },
                                { id: 'hireflow', label: 'HireFlow' },
                                { id: 'unread', label: 'Unread' },
                            ].map((pill) => (
                                <Button
                                    key={pill.id}
                                    type="button"
                                    size="sm"
                                    variant={activeFilter === pill.id ? 'default' : 'ghost'}
                                    onClick={() => setActiveFilter(pill.id)}
                                    className="h-7 px-2.5 text-[11px] rounded-full"
                                >
                                    {pill.label}
                                </Button>
                            ))}
                        </div>
                    </div>

                    <ScrollArea className="flex-1 min-h-0">
                        {isLoading ? (
                            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
                                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                                <span className="text-xs">Loading HireFlow conversations...</span>
                            </div>
                        ) : filteredConversations.length === 0 ? (
                            <div className="flex flex-col items-center justify-center text-center p-8 text-muted-foreground gap-2">
                                <Briefcase className="w-8 h-8 opacity-40" />
                                <p className="text-sm font-medium text-foreground">No matching messages</p>
                                <p className="text-xs max-w-[240px]">
                                    Tag or categorize a WhatsApp Cloud contact in KonnectX as{' '}
                                    <span className="font-medium">Job Application</span> or{' '}
                                    <span className="font-medium">HireFlow</span> to view it here.
                                </p>
                            </div>
                        ) : (
                            <div className="divide-y divide-border/30">
                                {filteredConversations.map((conv) => {
                                    const isSelected = conv.jid === selectedJid;
                                    const displayName = conv.name || conv.phone || conv.jid;
                                    const initials = String(displayName).slice(0, 2).toUpperCase();
                                    const preview = parseLastMessagePreview(conv.lastMessage);

                                    return (
                                        <button
                                            key={conv.jid}
                                            type="button"
                                            onClick={() => setSelectedJid(conv.jid)}
                                            className={`w-full text-left p-3.5 transition-colors hover:bg-muted/40 flex items-start gap-3 ${
                                                isSelected ? 'bg-primary/10 border-l-2 border-l-primary' : ''
                                            }`}
                                        >
                                            <Avatar className="h-10 w-10 shrink-0">
                                                <AvatarFallback className="bg-primary/15 text-primary text-xs font-semibold">
                                                    {initials}
                                                </AvatarFallback>
                                            </Avatar>

                                            <div className="flex-1 min-w-0 space-y-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-semibold text-sm truncate">
                                                        {displayName}
                                                    </span>
                                                    {conv.timestamp ? (
                                                        <span className="text-[10px] text-muted-foreground shrink-0">
                                                            {formatDistanceToNow(new Date(conv.timestamp * 1000), {
                                                                addSuffix: false,
                                                            })}
                                                        </span>
                                                    ) : null}
                                                </div>

                                                <p className="text-xs text-muted-foreground truncate">
                                                    {preview || 'No messages yet'}
                                                </p>

                                                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                                                    <div className="flex items-center gap-1 flex-wrap">
                                                        {(conv.matchedLabels || []).slice(0, 2).map((lbl) => (
                                                            <Badge
                                                                key={lbl}
                                                                variant="outline"
                                                                className="text-[10px] px-1.5 py-0 h-4 border-primary/30 text-primary bg-primary/5"
                                                            >
                                                                {lbl}
                                                            </Badge>
                                                        ))}
                                                        {conv.candidate ? (
                                                            <Badge
                                                                variant="secondary"
                                                                className="text-[10px] px-1.5 py-0 h-4 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                                            >
                                                                Candidate
                                                            </Badge>
                                                        ) : null}
                                                    </div>

                                                    {conv.unreadCount > 0 ? (
                                                        <Badge className="h-5 min-w-5 px-1.5 text-[10px] rounded-full">
                                                            {conv.unreadCount}
                                                        </Badge>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </ScrollArea>
                </div>

                {/* Right Pane: Active Thread */}
                <div
                    className={`md:col-span-8 lg:col-span-8 flex flex-col min-h-0 ${
                        selectedJid ? 'flex' : 'hidden md:flex'
                    }`}
                >
                    {!selectedChat ? (
                        <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-muted-foreground gap-3">
                            <div className="w-14 h-14 rounded-2xl bg-muted/50 flex items-center justify-center">
                                <MessageSquare className="w-7 h-7 opacity-40" />
                            </div>
                            <div className="space-y-1">
                                <p className="text-sm font-semibold text-foreground">Select a conversation</p>
                                <p className="text-xs max-w-xs">
                                    Choose a candidate thread on the left to view WhatsApp Cloud messages and reply directly from HireFlow.
                                </p>
                            </div>
                        </div>
                    ) : (
                        <>
                            {/* Thread Header */}
                            <div className="px-4 py-3 border-b border-border/50 bg-card/50 flex items-center justify-between gap-3 shrink-0">
                                <div className="flex items-center gap-3 min-w-0">
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="md:hidden shrink-0"
                                        onClick={() => setSelectedJid(null)}
                                    >
                                        <ArrowLeft className="w-4 h-4" />
                                    </Button>
                                    <Avatar className="h-9 w-9 shrink-0">
                                        <AvatarFallback className="bg-primary/15 text-primary text-xs font-semibold">
                                            {String(selectedChat.name || selectedChat.phone || 'C')
                                                .slice(0, 2)
                                                .toUpperCase()}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h2 className="text-sm font-bold truncate">
                                                {selectedChat.name || selectedChat.phone}
                                            </h2>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={selectedChat.resumeUrl ? 'secondary' : 'ghost'}
                                                disabled={!selectedChat.resumeUrl}
                                                onClick={() => setIsResumeModalOpen(true)}
                                                className="h-6 px-2 text-[11px] gap-1"
                                                title={
                                                    selectedChat.resumeUrl
                                                        ? 'View candidate resume'
                                                        : 'No resume attached'
                                                }
                                            >
                                                <FileText className="w-3 h-3" />
                                                {selectedChat.resumeUrl ? 'View Resume' : 'No Resume'}
                                            </Button>
                                            {(selectedChat.matchedLabels || []).map((lbl) => (
                                                <Badge
                                                    key={lbl}
                                                    variant="outline"
                                                    className="text-[10px] h-5 gap-1 border-primary/30 text-primary"
                                                >
                                                    <Tag className="w-2.5 h-2.5" />
                                                    {lbl}
                                                </Badge>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                            <Phone className="w-3 h-3" />
                                            <span>{selectedChat.phone || selectedChat.jid}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                    {selectedChat.candidate ? (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="gap-1.5 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10"
                                            onClick={() => router.push(`/workspace/${workspaceId}/hireflow/candidates`)}
                                        >
                                            <UserCheck className="w-4 h-4" />
                                            View Candidate
                                        </Button>
                                    ) : (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="default"
                                            className="gap-1.5"
                                            onClick={() => setIsCandidateModalOpen(true)}
                                        >
                                            <UserPlus className="w-4 h-4" />
                                            Add as Candidate
                                        </Button>
                                    )}
                                </div>
                            </div>

                            {/* Messages List */}
                            <ScrollArea className="flex-1 min-h-0 px-4 py-4">
                                {hasMoreByJid[selectedChat.jid] !== false && (selectedChat.messages || []).length >= 20 && (
                                    <div className="flex justify-center mb-4">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={handleLoadOlder}
                                            disabled={isLoadingMore}
                                            className="text-xs text-muted-foreground"
                                        >
                                            {isLoadingMore ? (
                                                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                            ) : null}
                                            Load older messages
                                        </Button>
                                    </div>
                                )}

                                {(selectedChat.messages || []).map((msg) => (
                                    <MessageBubble
                                        key={msg.id}
                                        msg={msg}
                                        workspaceId={workspaceId}
                                        templates={templates}
                                        MessageStatus={MessageStatus}
                                    />
                                ))}
                                <div ref={messagesEndRef} />
                            </ScrollArea>

                            {/* Reply Composer */}
                            <ChatInputBar
                                onSendMessage={handleSendText}
                                isSending={isSending}
                                placeholder="Reply to candidate via WhatsApp Cloud..."
                            />
                        </>
                    )}
                </div>
            </div>

            {/* Add as Candidate Modal */}
            <CandidateModal
                isOpen={isCandidateModalOpen}
                onClose={() => setIsCandidateModalOpen(false)}
                workspaceId={workspaceId}
                initialData={
                    selectedChat
                        ? {
                              name: selectedChat.name || '',
                              phone: selectedChat.phone || '',
                              email: selectedChat.contact?.email || '',
                          }
                        : null
                }
                onSuccess={() => loadAll(true)}
            />

            {/* Resume Viewer Modal */}
            <Dialog open={isResumeModalOpen} onOpenChange={setIsResumeModalOpen}>
                <DialogContent className="max-w-4xl h-[85vh] flex flex-col p-0 overflow-hidden">
                    <DialogHeader className="px-5 py-3.5 border-b border-border/50 flex flex-row items-center justify-between space-y-0 shrink-0">
                        <DialogTitle className="text-sm font-bold flex items-center gap-2">
                            <FileText className="w-4 h-4 text-primary" />
                            <span>
                                {selectedChat?.name || selectedChat?.phone || 'Candidate'} — Resume
                            </span>
                        </DialogTitle>
                        {selectedChat?.resumeUrl ? (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5 mr-6"
                                onClick={() => window.open(selectedChat.resumeUrl, '_blank')}
                            >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Open in New Tab
                            </Button>
                        ) : null}
                    </DialogHeader>
                    <div className="flex-1 min-h-0 bg-muted/20">
                        {selectedChat?.resumeUrl ? (
                            <iframe
                                src={`${selectedChat.resumeUrl}#toolbar=0`}
                                className="w-full h-full border-0"
                                title="Candidate Resume"
                            />
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-2 p-6">
                                <FileText className="w-8 h-8 opacity-40" />
                                <p className="text-sm">No resume attached for this contact.</p>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
