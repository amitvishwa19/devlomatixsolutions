'use client';

import React, { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
    LayoutDashboard, 
    Layers, 
    Cpu, 
    TrendingDown, 
    Activity, 
    Zap, 
    ShieldCheck, 
    MessageSquare, 
    Bot,
    BarChart3,
    BrainCircuit,
    Code2,
    Wallet,
    Sparkles
} from 'lucide-react';

import { OverviewTab } from './tabs/OverviewTab';
import { CombosTab } from './tabs/CombosTab';
import { ProvidersTab } from './tabs/ProvidersTab';
import { ModelsTab } from './tabs/ModelsTab';
import { AgentsTab } from './tabs/AgentsTab';
import { CompressionTab } from './tabs/CompressionTab';
import { LogsTab } from './tabs/LogsTab';
import { ChatTab } from './tabs/ChatTab';
import { AnalyticsTab } from './tabs/AnalyticsTab';
import { IntegrationsTab } from './tabs/IntegrationsTab';
import { FinOpsTab } from './tabs/FinOpsTab';
import { HermesTab } from './tabs/HermesTab';

export function OmniRouteDashboard({ workspaceId, userId }) {
    const [activeTab, setActiveTab] = useState('overview');

    return (
        <div className="flex flex-col h-full bg-card/20 overflow-hidden shadow-xs">
            {/* Navigation Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between px-2 py-2.5 gap-3 border-b border-border/50 bg-card/60 backdrop-blur-md">
                <div className="flex items-center gap-3">
                    <div className="p-1.5 rounded-lg bg-primary/10 border border-primary/20 text-primary">
                        <Zap className="w-4 h-4 fill-primary/20" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-xs font-bold">FlowGenix AI Gateway</h1>
                            <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 text-[9px] font-mono px-1.5 py-0">
                                250+ Providers
                            </Badge>
                        </div>
                    </div>
                </div>

                {/* Decluttered Tabs Selector */}
                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full md:w-auto overflow-x-auto">
                    <TabsList className="bg-muted/40 p-1 rounded-lg border border-border/40 flex items-center gap-1 w-full md:w-auto">
                        <TabsTrigger value="overview" className="gap-1.5 font-semibold text-xs rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <LayoutDashboard className="h-3.5 w-3.5" /> Overview
                        </TabsTrigger>
                        <TabsTrigger value="combos" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <Layers className="h-3.5 w-3.5" /> Combos
                        </TabsTrigger>
                        <TabsTrigger value="chat" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <MessageSquare className="h-3.5 w-3.5" /> Chat
                        </TabsTrigger>
                        <TabsTrigger value="providers" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <Cpu className="h-3.5 w-3.5" /> Providers
                        </TabsTrigger>
                        <TabsTrigger value="models" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <BrainCircuit className="h-3.5 w-3.5" /> Models
                        </TabsTrigger>
                        <TabsTrigger value="agents" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <Bot className="h-3.5 w-3.5" /> Agents
                        </TabsTrigger>
                        <TabsTrigger value="autonomous" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <Sparkles className="h-3.5 w-3.5" /> Memory & Skills
                        </TabsTrigger>
                        <TabsTrigger value="analytics" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <BarChart3 className="h-3.5 w-3.5" /> Analytics
                        </TabsTrigger>
                        <TabsTrigger value="finops" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <Wallet className="h-3.5 w-3.5" /> FinOps
                        </TabsTrigger>
                        <TabsTrigger value="compression" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <TrendingDown className="h-3.5 w-3.5" /> Compression
                        </TabsTrigger>
                        <TabsTrigger value="logs" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <Activity className="h-3.5 w-3.5" /> Logs
                        </TabsTrigger>
                        <TabsTrigger value="integrations" className="gap-1.5 font-semibold text-xs px-1 py-1 rounded-md text-muted-foreground data-[state=active]:text-foreground data-[state=active]:bg-background shadow-xs">
                            <Code2 className="h-3.5 w-3.5" /> Integrations
                        </TabsTrigger>
                    </TabsList>
                </Tabs>
            </div>

            {/* Content Area */}
            <div className="flex-1 min-h-0 relative overflow-hidden">
                <Tabs value={activeTab} className="h-full flex flex-col">
                    <TabsContent value="overview" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <OverviewTab onNavigateTab={setActiveTab} workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="combos" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <CombosTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="chat" className="mt-0 h-full flex flex-col p-2 overflow-hidden">
                        <ChatTab workspaceId={workspaceId} />
                    </TabsContent>

                    <TabsContent value="providers" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <ProvidersTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="models" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <ModelsTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="agents" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <AgentsTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="autonomous" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <HermesTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="analytics" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <AnalyticsTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="finops" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <FinOpsTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="compression" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <CompressionTab />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="logs" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <LogsTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>

                    <TabsContent value="integrations" className="mt-0 h-full">
                        <ScrollArea className="h-full">
                            <div className="p-2">
                                <IntegrationsTab workspaceId={workspaceId} />
                            </div>
                        </ScrollArea>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
