import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";
import {
    Plus,
    Loader2,
    Settings2,
    Brain,
    ScanFace,
    Cloud,
    Plug,
    Trash2,
    ChevronRight,
    ExternalLink,
    MessageSquare,
    Zap,
    CheckCircle2,
    AlertCircle,
    RefreshCw,
    Mail,
    Calendar,
    Facebook,
    Linkedin,
    Instagram,
    Twitter,
    Youtube,
    Share2,
    Globe,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { fetchCredentialsAction, deleteCredentialAction } from './_connectors/_actions/actions';

import WhatsappCloudForm from './_connectors/_whatsapp_cloud/WhatsappCloudForm';
import SupabaseForm from './_connectors/_supabase/SupabaseForm';
import GoogleForm from './_connectors/_google/GoogleForm';
import SocialMediaForm from './_connectors/_social/SocialMediaForm';

const CONNECTOR_ICONS = {
    'settings-2': Settings2,
    'brain': Brain,
    'scan-face': ScanFace,
    'cloud': Cloud,
};
const CONNECTOR_COLORS = {
    llm: { bg: 'bg-purple-500/10', border: 'border-purple-500/20', icon: 'text-purple-500', badge: 'bg-purple-500/20 text-purple-400' },
    social: { bg: 'bg-blue-500/10', border: 'border-blue-500/20', icon: 'text-blue-500', badge: 'bg-blue-500/20 text-blue-400' },
    cloud: { bg: 'bg-amber-500/10', border: 'border-amber-500/20', icon: 'text-amber-500', badge: 'bg-amber-500/20 text-amber-400' },
    other: { bg: 'bg-primary-500/10', border: 'border-primary/20', icon: 'text-primary-500', badge: 'bg-primary-500/20 text-primary-400' },
};

const PLATFORM_GROUPS = {
    llm: ['openai', 'gemini', 'anthropic', 'openrouter', 'groq', 'mistral', 'deepseek', 'cohere'],
    social: ['facebook', 'instagram', 'twitter', 'x', 'linkedin', 'youtube', 'pinterest', 'tiktok', 'reddit', 'google'],
    cloud: ['aws', 'gcp', 'azure', 'supabase', 'firebase', 'vercel', 'digitalocean', 'cloudflare'],
    other: ['resend', 'gmail', 'google_places', 'whatsapp_cloud', 'whatsapp_browser', 'discord', 'slack', 'telegram'],
};

const CREDENTIAL_TYPES = [
    { id: 'llm', name: 'LLM', icon: 'brain', description: 'Large Language Models' },
    { id: 'social', name: 'Social', icon: 'scan-face', description: 'Social Media Accounts' },
    { id: 'cloud', name: 'Cloud', icon: 'cloud', description: 'Cloud Services' },
    { id: 'other', name: 'Other', icon: 'settings-2', description: 'Other Credentials' },
];

const AVAILABLE_CONNECTORS = [
    { id: 'gmail', name: 'Gmail', description: 'Connect your Gmail account', category: 'Google', type: 'google_oauth', icon: Mail, color: 'text-red-400 bg-red-500/10 border-red-500/20' },
    { id: 'google_calendar', name: 'Google Calendar', description: 'Sync calendars and events', category: 'Google', type: 'google_oauth', icon: Calendar, color: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
    { id: 'facebook', platform: 'FACEBOOK', name: 'Facebook', description: 'Connect Facebook Pages', category: 'Social', type: 'social', icon: Facebook, color: 'text-blue-500 bg-blue-500/10 border-blue-500/20' },
    { id: 'linkedin', platform: 'LINKEDIN', name: 'LinkedIn', description: 'Connect LinkedIn profile & pages', category: 'Social', type: 'social', icon: Linkedin, color: 'text-sky-400 bg-sky-500/10 border-sky-500/20' },
    { id: 'instagram', platform: 'INSTAGRAM', name: 'Instagram', description: 'Connect Instagram accounts', category: 'Social', type: 'social', icon: Instagram, color: 'text-pink-400 bg-pink-500/10 border-pink-500/20' },
    { id: 'twitter', platform: 'TWITTER', name: 'X / Twitter', description: 'Connect X / Twitter account', category: 'Social', type: 'social', icon: Twitter, color: 'text-zinc-300 bg-zinc-500/10 border-zinc-500/20' },
    { id: 'youtube', platform: 'YOUTUBE', name: 'YouTube', description: 'Connect YouTube channel', category: 'Social', type: 'social', icon: Youtube, color: 'text-red-500 bg-red-500/10 border-red-500/20' },
    { id: 'tiktok', platform: 'TIKTOK', name: 'TikTok', description: 'Connect TikTok account', category: 'Social', type: 'social', icon: Share2, color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20' },
    { id: 'pinterest', platform: 'PINTEREST', name: 'Pinterest', description: 'Connect Pinterest boards', category: 'Social', type: 'social', icon: Globe, color: 'text-rose-400 bg-rose-500/10 border-rose-500/20' },
    { id: 'reddit', platform: 'REDDIT', name: 'Reddit', description: 'Connect Reddit account', category: 'Social', type: 'social', icon: MessageSquare, color: 'text-orange-400 bg-orange-500/10 border-orange-500/20' },
];

export default function ConnectorSetting() {
    const params = useParams();
    const workspaceId = params?.workspaceId;

    const [credentials, setCredentials] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editingAccount, setEditingAccount] = useState(null);
    const [deletingAccountId, setDeletingAccountId] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [showNewFormFor, setShowNewFormFor] = useState(null); // null or 'WHATSAPP_CLOUD', 'SUPABASE', 'SOCIAL'
    const [isAddConnectorOpen, setIsAddConnectorOpen] = useState(false);
    const [activeAccordion, setActiveAccordion] = useState('');
    const [selectedSocialPlatform, setSelectedSocialPlatform] = useState(null);

    const fetchCredentials = async () => {
        if (!workspaceId) return;
        setLoading(true);
        try {
            const data = await fetchCredentialsAction(workspaceId);
            setCredentials(data || []);
        } catch (error) {
            console.error("Failed to fetch credentials:", error);
            toast.error("Failed to load credentials");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (workspaceId) {
            fetchCredentials();
        }
    }, [workspaceId]);

    const handleSuccess = () => {
        fetchCredentials();
        setEditingAccount(null);
        setShowNewFormFor(null);
        setSelectedSocialPlatform(null);
    };

    const handleSelectConnector = (connector) => {
        if (connector.type === 'google_oauth') {
            if (!workspaceId) {
                toast.error('Workspace ID is missing');
                return;
            }
            const returnTo = window.location.pathname;
            window.location.href = `/api/connect/google?workspaceId=${workspaceId}&service=${connector.id}&returnTo=${encodeURIComponent(returnTo)}`;
            return;
        }

        if (connector.type === 'social') {
            setIsAddConnectorOpen(false);
            setEditingAccount(null);
            setSelectedSocialPlatform(connector.platform);
            setShowNewFormFor('SOCIAL');
            setActiveAccordion('social');
        }
    };

    const handleDeleteCredential = async (id) => {
        setIsDeleting(true);
        const toastId = toast.loading('Deleting credential...');
        try {
            const result = await deleteCredentialAction(workspaceId, id);
            if (result.success) {
                toast.success('Credential deleted', { id: toastId });
                fetchCredentials();
                setDeletingAccountId(null);
            } else {
                toast.error(result.message || 'Failed to delete', { id: toastId });
            }
        } catch (e) {
            toast.error('An error occurred', { id: toastId });
        } finally {
            setIsDeleting(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
            </div>
        );
    }

    const whatsappCloudAccounts = credentials.filter(c => c.platform?.toUpperCase() === 'WHATSAPP_CLOUD');
    const supabaseAccounts = credentials.filter(c => c.platform?.toUpperCase() === 'SUPABASE');
    const googleAccounts = credentials.filter(c => ['GOOGLE', 'GMAIL', 'GOOGLE_CALENDAR'].includes(c.platform?.toUpperCase()));
    const socialAccounts = credentials.filter(c => c.type?.toLowerCase() === 'social');

    return (
        <div className="space-y-4">
            <div className="flex justify-end">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsAddConnectorOpen(true)}
                    className="border-dashed border-white/20 hover:border-primary/50 text-xs h-9"
                >
                    <Plus className="w-3.5 h-3.5 mr-2" />
                    Add New Connector
                </Button>
            </div>
            <Accordion type="single" collapsible value={activeAccordion} onValueChange={setActiveAccordion} className="w-full space-y-2">
                {/* Whatsapp Cloud API */}
                <AccordionItem value="whatsapp-cloud" className="border border-white/10 rounded-lg bg-background/10 overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-card transition-all">
                        <div className="flex items-center gap-3 w-full">
                            <div className="p-2 bg-primary-500/10 rounded-lg border border-primary/20">
                                <MessageSquare className="w-4 h-4 text-primary-500" />
                            </div>
                            <div className="flex flex-col items-start gap-0.5">
                                <span className="text-sm font-bold text-white">
                                    Whatsapp Cloud API
                                </span>
                                <span className="text-xs text-zinc-500">Connect to Meta Business Platform</span>
                            </div>
                            <div className="ml-auto mr-4">
                                {whatsappCloudAccounts.length > 0 ? (
                                    <Badge className="bg-primary-500/10 text-primary-500 border-primary/20 text-xs">
                                        {whatsappCloudAccounts.length} {whatsappCloudAccounts.length === 1 ? 'Account' : 'Accounts'} Connected
                                    </Badge>
                                ) : (
                                    <Badge variant="outline" className="text-xs opacity-50">Not Configured</Badge>
                                )}
                            </div>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4 pt-2 border-t border-white/5">
                        <div className="space-y-4">
                            {showNewFormFor !== 'WHATSAPP_CLOUD' && (!editingAccount || editingAccount.platform !== 'WHATSAPP_CLOUD') ? (
                                <div className="space-y-3">
                                    {whatsappCloudAccounts.length > 0 ? (
                                        <div className="grid grid-cols-1 gap-2">
                                            {whatsappCloudAccounts.map((account) => (
                                                <div
                                                    key={account.id}
                                                    className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/10 hover:border-primary/30 transition-colors"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                                                            <MessageSquare className="w-4 h-4 text-primary" />
                                                        </div>
                                                        <div>
                                                            <div className="text-sm font-bold text-white">{account.profileName}</div>
                                                            <div className="text-[10px] text-zinc-500 uppercase tracking-tight">
                                                                {account.details?.phoneNumberId || 'WhatsApp Business'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant={account.status === 'connected' ? 'default' : 'destructive'} className="text-[10px] h-5">
                                                            {account.status}
                                                        </Badge>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-zinc-400 hover:text-white"
                                                            onClick={() => setEditingAccount(account)}
                                                        >
                                                            <Settings2 className="w-4 h-4" />
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-zinc-500 hover:text-red-400"
                                                            onClick={() => setDeletingAccountId(account.id)}
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-6 border-2 border-dashed border-white/5 rounded-xl">
                                            <p className="text-xs text-zinc-500 mb-4">No WhatsApp accounts connected yet.</p>
                                        </div>
                                    )}

                                    <Button
                                        variant="outline"
                                        className="w-full border-dashed border-white/20 hover:border-primary/50 text-xs h-9"
                                        onClick={() => setShowNewFormFor('WHATSAPP_CLOUD')}
                                    >
                                        <Plus className="w-3.5 h-3.5 mr-2" />
                                        Connect New Account
                                    </Button>
                                </div>
                            ) : (showNewFormFor === 'WHATSAPP_CLOUD' || (editingAccount && editingAccount.platform === 'WHATSAPP_CLOUD')) && (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between mb-2">
                                        <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                                            {editingAccount ? 'Edit Account' : 'New Connection'}
                                        </h3>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 text-[10px] hover:bg-white/5"
                                            onClick={() => {
                                                setShowNewFormFor(null);
                                                setEditingAccount(null);
                                            }}
                                        >
                                            Back to List
                                        </Button>
                                    </div>
                                    <WhatsappCloudForm
                                        initialData={editingAccount}
                                        onSuccess={handleSuccess}
                                    />
                                </div>
                            )}
                        </div>
                    </AccordionContent>
                </AccordionItem>

                {/* Supabase */}
                <AccordionItem value="supabase" className="border border-white/10 rounded-lg bg-background/10 overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-card transition-all">
                        <div className="flex items-center gap-3 w-full">
                            <div className="p-2 bg-primary-500/10 rounded-lg border border-primary/20">
                                <Cloud className="w-4 h-4 text-primary-500" />
                            </div>
                            <div className="flex flex-col items-start gap-0.5">
                                <span className="text-sm font-bold text-white">
                                    Supabase
                                </span>
                                <span className="text-xs text-zinc-500">Cloud Database & Authentication</span>
                            </div>
                            <div className="ml-auto mr-4">
                                {supabaseAccounts.length > 0 ? (
                                    <Badge className="bg-primary-500/10 text-primary-500 border-primary/20 text-xs">
                                        {supabaseAccounts.length} {supabaseAccounts.length === 1 ? 'Account' : 'Accounts'} Connected
                                    </Badge>
                                ) : (
                                    <Badge variant="outline" className="text-xs opacity-50">Not Configured</Badge>
                                )}
                            </div>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4 pt-2 border-t border-white/5">
                        <div className="space-y-4">
                            {showNewFormFor !== 'SUPABASE' && (!editingAccount || editingAccount.platform !== 'SUPABASE') ? (
                                <div className="space-y-3">
                                    {supabaseAccounts.length > 0 ? (
                                        <div className="grid grid-cols-1 gap-2">
                                            {supabaseAccounts.map((account) => (
                                                <div
                                                    key={account.id}
                                                    className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/10 hover:border-primary/30 transition-colors"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                                                            <Cloud className="w-4 h-4 text-primary" />
                                                        </div>
                                                        <div>
                                                            <div className="text-sm font-bold text-white">{account.profileName}</div>
                                                            <div className="text-[10px] text-zinc-500 truncate max-w-[200px]">
                                                                {account.details?.supabaseUrl}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant={account.status === 'connected' ? 'default' : 'destructive'} className="text-[10px] h-5">
                                                            {account.status}
                                                        </Badge>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-zinc-400 hover:text-white"
                                                            onClick={() => setEditingAccount(account)}
                                                        >
                                                            <Settings2 className="w-4 h-4" />
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-zinc-500 hover:text-red-400"
                                                            onClick={() => setDeletingAccountId(account.id)}
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-6 border-2 border-dashed border-white/5 rounded-xl">
                                            <p className="text-xs text-zinc-500 mb-4">No Supabase accounts connected yet.</p>
                                        </div>
                                    )}

                                    <Button
                                        variant="outline"
                                        className="w-full border-dashed border-white/20 hover:border-primary/50 text-xs h-9"
                                        onClick={() => setShowNewFormFor('SUPABASE')}
                                    >
                                        <Plus className="w-3.5 h-3.5 mr-2" />
                                        Connect New Account
                                    </Button>
                                </div>
                            ) : (showNewFormFor === 'SUPABASE' || (editingAccount && editingAccount.platform === 'SUPABASE')) && (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between mb-2">
                                        <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                                            {editingAccount ? 'Edit Account' : 'New Connection'}
                                        </h3>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 text-[10px] hover:bg-white/5"
                                            onClick={() => {
                                                setShowNewFormFor(null);
                                                setEditingAccount(null);
                                            }}
                                        >
                                            Back to List
                                        </Button>
                                    </div>
                                    <SupabaseForm
                                        initialData={editingAccount}
                                        onSuccess={handleSuccess}
                                    />
                                </div>
                            )}
                        </div>
                    </AccordionContent>
                </AccordionItem>

                {/* Social Media */}
                <AccordionItem value="social" className="border border-white/10 rounded-lg bg-background/10 overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-card transition-all">
                        <div className="flex items-center gap-3 w-full">
                            <div className="p-2 bg-blue-500/10 rounded-lg border border-blue-500/20">
                                <ScanFace className="w-4 h-4 text-blue-500" />
                            </div>
                            <div className="flex flex-col items-start gap-0.5">
                                <span className="text-sm font-bold text-white">
                                    Social Media
                                </span>
                                <span className="text-xs text-zinc-500">Facebook, Twitter, LinkedIn & more</span>
                            </div>
                            <div className="ml-auto mr-4">
                                {socialAccounts.length > 0 ? (
                                    <Badge className="bg-blue-500/10 text-blue-500 border-blue-500/20 text-xs">
                                        {socialAccounts.length} {socialAccounts.length === 1 ? 'Account' : 'Accounts'} Connected
                                    </Badge>
                                ) : (
                                    <Badge variant="outline" className="text-xs opacity-50">Not Configured</Badge>
                                )}
                            </div>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4 pt-2 border-t border-white/5">
                        <div className="space-y-4">
                            {showNewFormFor !== 'SOCIAL' && (!editingAccount || editingAccount.type !== 'social') ? (
                                <div className="space-y-3">
                                    {socialAccounts.length > 0 ? (
                                        <div className="grid grid-cols-1 gap-2">
                                            {socialAccounts.map((account) => (
                                                <div
                                                    key={account.id}
                                                    className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/10 hover:border-primary/30 transition-colors"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center">
                                                            <ScanFace className="w-4 h-4 text-blue-500" />
                                                        </div>
                                                        <div>
                                                            <div className="text-sm font-bold text-white">{account.profileName}</div>
                                                            <div className="text-[10px] text-zinc-500 uppercase tracking-tight">
                                                                {account.platform}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant={account.status === 'connected' ? 'default' : 'destructive'} className="text-[10px] h-5">
                                                            {account.status}
                                                        </Badge>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-zinc-400 hover:text-white"
                                                            onClick={() => setEditingAccount(account)}
                                                        >
                                                            <Settings2 className="w-4 h-4" />
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-zinc-500 hover:text-red-400"
                                                            onClick={() => setDeletingAccountId(account.id)}
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-6 border-2 border-dashed border-white/5 rounded-xl">
                                            <p className="text-xs text-zinc-500 mb-4">No social media accounts connected yet.</p>
                                        </div>
                                    )}

                                    <Button
                                        variant="outline"
                                        className="w-full border-dashed border-white/20 hover:border-primary/50 text-xs h-9"
                                        onClick={() => setShowNewFormFor('SOCIAL')}
                                    >
                                        <Plus className="w-3.5 h-3.5 mr-2" />
                                        Connect New Social Account
                                    </Button>
                                </div>
                            ) : (showNewFormFor === 'SOCIAL' || (editingAccount && editingAccount.type === 'social')) && (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between mb-2">
                                        <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                                            {editingAccount ? 'Edit Account' : 'New Social Connection'}
                                        </h3>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 text-[10px] hover:bg-white/5"
                                            onClick={() => {
                                                setShowNewFormFor(null);
                                                setEditingAccount(null);
                                                setSelectedSocialPlatform(null);
                                            }}
                                        >
                                            Back to List
                                        </Button>
                                    </div>
                                    <SocialMediaForm
                                        initialData={editingAccount}
                                        defaultPlatform={selectedSocialPlatform}
                                        onSuccess={handleSuccess}
                                    />
                                </div>
                            )}
                        </div>
                    </AccordionContent>
                </AccordionItem>

                {/* Google Connector */}
                <AccordionItem value="google" className="border border-white/10 rounded-lg bg-background/10 overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-card transition-all">
                        <div className="flex items-center gap-3">
                            <div className="p-2 rounded-md bg-rose-500/10 text-rose-500">
                                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.9 3.34-2.12 4.36-1.5 1.26-3.86 2.12-7.72 2.12-6.14 0-10.92-4.96-10.92-11.1s4.78-11.1 10.92-11.1c3.32 0 5.72 1.3 7.5 3.02l2.32-2.32c-2.02-1.92-4.92-3.44-9.82-3.44-8.98 0-16.34 7.36-16.34 16.34s7.36 16.34 16.34 16.34c4.84 0 8.52-1.6 11.38-4.54 2.86-2.86 3.76-6.88 3.76-10.3 0-.98-.08-1.92-.24-2.82h-14.92z"/>
                                </svg>
                            </div>
                            <div className="text-left">
                                <h2 className="text-sm font-semibold tracking-tight">Google Connector</h2>
                                <p className="text-xs text-zinc-500">Google Cloud, Search, and API credentials</p>
                            </div>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4 pt-2">
                        <div className="space-y-4 pt-2">
                            {showNewFormFor === 'GOOGLE' || (editingAccount && ['GOOGLE', 'GMAIL', 'GOOGLE_CALENDAR'].includes(editingAccount.platform?.toUpperCase())) ? (
                                <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-4">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                                            {editingAccount ? 'Edit Account' : 'New Google Connection'}
                                        </h3>
                                        <Button 
                                            variant="ghost" 
                                            size="sm" 
                                            className="h-7 text-[10px] hover:bg-white/5"
                                            onClick={() => {
                                                setShowNewFormFor(null);
                                                setEditingAccount(null);
                                            }}
                                        >
                                            Cancel
                                        </Button>
                                    </div>
                                    <GoogleForm 
                                        initialData={editingAccount} 
                                        onSuccess={() => {
                                            setShowNewFormFor(null);
                                            setEditingAccount(null);
                                            fetchCredentials();
                                        }} 
                                    />
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {googleAccounts.length > 0 ? (
                                        <div className="grid grid-cols-1 gap-2">
                                            {googleAccounts.map((account) => (
                                                <div 
                                                    key={account.id}
                                                    className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/10 hover:border-primary/30 transition-colors"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-full bg-rose-500/10 flex items-center justify-center">
                                                            <div className="text-[10px] font-bold text-rose-500">G</div>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs font-medium text-zinc-200">{account.profileName}</p>
                                                            <p className="text-[10px] text-zinc-500">
                                                                {account.platform === 'GMAIL' ? 'Gmail' : account.platform === 'GOOGLE_CALENDAR' ? 'Google Calendar' : 'Google Cloud Platform'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant={account.status === 'connected' ? 'default' : 'destructive'} className="text-[10px] h-5">
                                                            {account.status}
                                                        </Badge>
                                                        <Button 
                                                            variant="ghost" 
                                                            size="icon" 
                                                            className="h-8 w-8 text-zinc-400 hover:text-white"
                                                            onClick={() => setEditingAccount(account)}
                                                        >
                                                            <Settings2 className="w-4 h-4" />
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="h-8 w-8 text-zinc-500 hover:text-red-400"
                                                            onClick={() => setDeletingAccountId(account.id)}
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-6 px-4 rounded-xl border border-dashed border-white/10 bg-white/5">
                                            <p className="text-xs text-zinc-500 mb-4">No Google accounts connected yet.</p>
                                        </div>
                                    )}
                                    
                                    <Button 
                                        variant="outline" 
                                        className="w-full border-dashed border-white/20 hover:border-primary/50 text-xs h-9"
                                        onClick={() => setShowNewFormFor('GOOGLE')}
                                    >
                                        <Plus className="w-3.5 h-3.5 mr-2" />
                                        Add New Google Account
                                    </Button>
                                </div>
                            )}
                        </div>
                    </AccordionContent>
                </AccordionItem>
            </Accordion>

            {/* Add New Connector Modal */}
            <Dialog open={isAddConnectorOpen} onOpenChange={setIsAddConnectorOpen}>
                <DialogContent className="sm:max-w-[600px] border border-white/10 bg-[#0A0A0A]">
                    <DialogHeader>
                        <DialogTitle className="text-base font-semibold text-white">Add New Connector</DialogTitle>
                        <DialogDescription className="text-xs text-zinc-400">
                            Choose a service or social network to connect.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto pr-1 pt-2">
                        {AVAILABLE_CONNECTORS.map((connector) => {
                            const IconComponent = connector.icon;
                            return (
                                <button
                                    key={connector.id}
                                    type="button"
                                    onClick={() => handleSelectConnector(connector)}
                                    className="flex items-center gap-3 p-3 rounded-lg border border-white/10 bg-white/5 hover:border-primary/40 hover:bg-white/10 transition-colors text-left"
                                >
                                    <div className={`p-2 rounded-lg border ${connector.color}`}>
                                        <IconComponent className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="text-sm font-medium text-white truncate">{connector.name}</div>
                                        <div className="text-[11px] text-zinc-400 truncate">{connector.description}</div>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                                </button>
                            );
                        })}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Modal */}
            <AnimatePresence>
                {deletingAccountId && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                        <motion.div 
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="bg-[#0A0A0A] border border-white/10 rounded-2xl p-6 w-full max-w-md shadow-2xl"
                        >
                            <div className="flex items-center gap-4 mb-6">
                                <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center border border-red-500/20">
                                    <Trash2 className="w-6 h-6 text-red-500" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold text-white">Delete Credential?</h3>
                                    <p className="text-sm text-zinc-400">This action cannot be undone and will remove all associated data.</p>
                                </div>
                            </div>

                            <div className="flex items-center gap-3 justify-end mt-8">
                                <Button
                                    variant="ghost"
                                    onClick={() => setDeletingAccountId(null)}
                                    disabled={isDeleting}
                                    className="text-zinc-400 hover:text-white hover:bg-white/5"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    variant="destructive"
                                    onClick={() => handleDeleteCredential(deletingAccountId)}
                                    disabled={isDeleting}
                                    className="bg-red-500 hover:bg-red-600 text-white min-w-[100px]"
                                >
                                    {isDeleting ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        'Confirm Delete'
                                    )}
                                </Button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};
