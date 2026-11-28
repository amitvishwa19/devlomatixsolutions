'use server';

import { z } from "zod";
import { createSafeAction } from "@/utils/CreateSafeAction";
import { db } from "@/lib/db";
import { ensureWorkspaceAccess } from "@/lib/auth-utils";
import { getConversations } from "../../konnectx/chats/_actions/get-conversations";

const GetHireflowConversationsSchema = z.object({
    workspaceId: z.string(),
    limit: z.number().optional(),
});

function normalizePhoneLast10(raw) {
    const digits = String(raw || "").split("@")[0].replace(/\D/g, "");
    return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizeLabel(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isHireflowLabel(value) {
    const norm = normalizeLabel(value);
    if (!norm) return false;
    return norm === "jobapplication" || norm === "hireflow" || norm.includes("jobapplication") || norm.includes("hireflow");
}

function classifyLabelType(value) {
    const norm = normalizeLabel(value);
    if (norm.includes("jobapplication")) return "job_application";
    if (norm.includes("hireflow")) return "hireflow";
    return null;
}

const handler = async ({ workspaceId, limit }) => {
    try {
        const session = await ensureWorkspaceAccess(workspaceId);
        if (!session?.user) {
            return { error: "Session expired. Please sign in again." };
        }
        const userId = session.user.userId || session.user.id;

        const [convResult, workspace, candidates] = await Promise.all([
            getConversations({ workspaceId, limit: limit || 1500 }),
            db.server.findUnique({
                where: { id: workspaceId },
                include: { members: true },
            }).catch(() => null),
            db.candidate.findMany({
                where: { workspaceId },
                select: {
                    id: true,
                    name: true,
                    email: true,
                    phone: true,
                    resumeUrl: true,
                    applications: {
                        orderBy: { appliedAt: 'desc' },
                        take: 1,
                        select: { resumeUrl: true },
                    },
                },
            }).catch((err) => {
                console.error("[getHireflowConversationsAction] Candidate query error:", err);
                return [];
            }),
        ]);

        if (convResult?.error) {
            return { error: convResult.error };
        }

        const workspaceUserIds = [
            ...new Set([
                userId,
                workspace?.userId,
                ...((workspace?.members || []).map((m) => m.userId)),
            ].filter(Boolean)),
        ];

        const contacts = await db.contact.findMany({
            where: {
                OR: [
                    { workspaceId },
                    { userId: { in: workspaceUserIds } },
                ],
            },
            select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                category: true,
                tags: true,
                candidateId: true,
                whatsappName: true,
                groups: {
                    select: { id: true, name: true },
                },
            },
        }).catch(() => []);

        const contactByPhone = new Map();
        for (const c of contacts) {
            const key = normalizePhoneLast10(c.phone);
            if (!key) continue;
            const existing = contactByPhone.get(key);
            if (!existing) {
                contactByPhone.set(key, c);
            } else {
                // Merge tags/groups/category if multiple contact rows share phone
                const mergedTags = Array.from(new Set([...(existing.tags || []), ...(c.tags || [])]));
                const mergedGroups = [...(existing.groups || []), ...(c.groups || [])];
                contactByPhone.set(key, {
                    ...existing,
                    name: existing.name || c.name,
                    email: existing.email || c.email,
                    category: existing.category || c.category,
                    candidateId: existing.candidateId || c.candidateId,
                    tags: mergedTags,
                    groups: mergedGroups,
                });
            }
        }

        const candidateById = new Map();
        const candidateByPhone = new Map();
        for (const cand of candidates) {
            candidateById.set(cand.id, cand);
            const key = normalizePhoneLast10(cand.phone);
            if (key && !candidateByPhone.has(key)) {
                candidateByPhone.set(key, cand);
            }
        }

        const rawConversations = convResult?.data?.conversations || [];
        const filtered = [];

        for (const conv of rawConversations) {
            const phoneKey = normalizePhoneLast10(conv.jid);
            const contact = phoneKey ? contactByPhone.get(phoneKey) : null;

            const candidateLabels = new Set();
            const labelTypes = new Set();

            const collectLabel = (val) => {
                if (!val) return;
                if (isHireflowLabel(val)) {
                    candidateLabels.add(String(val).trim());
                    const kind = classifyLabelType(val);
                    if (kind) labelTypes.add(kind);
                }
            };

            if (contact) {
                (contact.tags || []).forEach(collectLabel);
                collectLabel(contact.category);
                (contact.groups || []).forEach((g) => collectLabel(g.name));
            }

            for (const m of conv.messages || []) {
                const meta = m.metadata || {};
                collectLabel(meta.segmentName);
                collectLabel(meta.segmentId);
                collectLabel(meta.tag);
                if (Array.isArray(meta.tags)) {
                    meta.tags.forEach(collectLabel);
                }
            }

            if (candidateLabels.size === 0) continue;

            const linkedCandidate =
                (contact?.candidateId && candidateById.get(contact.candidateId)) ||
                (phoneKey && candidateByPhone.get(phoneKey)) ||
                null;

            let resumeUrl =
                linkedCandidate?.resumeUrl ||
                linkedCandidate?.applications?.[0]?.resumeUrl ||
                null;

            if (resumeUrl && resumeUrl.includes('cpjjmcqftkgnmrghgsfq.supabase.co') && process.env.NEXT_PUBLIC_SUPABASE_URL) {
                resumeUrl = resumeUrl.replace('https://cpjjmcqftkgnmrghgsfq.supabase.co', process.env.NEXT_PUBLIC_SUPABASE_URL);
            }

            if (!resumeUrl) {
                const msgs = conv.messages || [];
                for (let i = msgs.length - 1; i >= 0; i--) {
                    const meta = msgs[i]?.metadata || {};
                    const mediaId =
                        meta.mediaId ||
                        meta.document?.id ||
                        meta.raw?.document?.id ||
                        null;
                    const docUrl =
                        meta.mediaUrl ||
                        meta.url ||
                        meta.document?.url ||
                        meta.raw?.document?.url ||
                        null;
                    const msgType = String(meta.type || meta.mediaType || '').toLowerCase();
                    const isDoc =
                        msgType === 'document' ||
                        (docUrl && String(docUrl).toLowerCase().includes('.pdf'));

                    if (isDoc && mediaId) {
                        resumeUrl = `/api/wa/media?mediaId=${encodeURIComponent(mediaId)}&workspaceId=${encodeURIComponent(workspaceId)}`;
                        break;
                    }
                    if (isDoc && docUrl && !String(docUrl).includes('lookaside.fbsbx.com')) {
                        resumeUrl = docUrl;
                        break;
                    }
                }
            }

            filtered.push({
                ...conv,
                name: conv.name || contact?.name || contact?.whatsappName || null,
                phone: phoneKey || conv.jid?.split("@")[0] || "",
                resumeUrl,
                contact: contact
                    ? {
                          id: contact.id,
                          name: contact.name,
                          email: contact.email,
                          phone: contact.phone,
                          category: contact.category,
                          tags: contact.tags || [],
                          groups: (contact.groups || []).map((g) => g.name),
                          candidateId: contact.candidateId || linkedCandidate?.id || null,
                      }
                    : null,
                candidate: linkedCandidate,
                matchedLabels: Array.from(candidateLabels),
                labelTypes: Array.from(labelTypes),
            });
        }

        return {
            data: {
                success: true,
                activePhoneId: convResult?.data?.activePhoneId || null,
                activeCredentialId: convResult?.data?.activeCredentialId || null,
                conversations: filtered,
            },
        };
    } catch (error) {
        console.error("[getHireflowConversationsAction] Error:", error);
        return { error: error.message || "Failed to fetch HireFlow messages" };
    }
};

export const getHireflowConversationsAction = createSafeAction(
    GetHireflowConversationsSchema,
    handler
);
