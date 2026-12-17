import { db } from '@/lib/db';
import { konnectLegacyManager } from '@/app/workspace/[workspaceId]/konnectx-legacy/_lib/baileys-manager';

const MAX_TRACKED_IDS = 300;

/**
 * Ensures the Konnect WhatsApp socket is active during a cron hit,
 * waits briefly for any pending messages to sync, and replies to any
 * recent unmatched messages matching active KonnectLegacyChatbotRule rows.
 */
export async function processPendingChatbotReplies({ workspaceId = null, lookbackMinutes = 15 } = {}) {
    if (!workspaceId) {
        const activeAuth = await db.whatsAppAuth.findFirst({
            where: { isActive: true },
            orderBy: { updatedAt: 'desc' },
            select: { sessionId: true },
        });
        workspaceId = activeAuth?.sessionId || null;
    }

    if (!workspaceId) {
        return { success: false, message: 'No active Konnect workspace session found' };
    }

    const settingsKey = `konnect_chatbot_cron_${workspaceId}`;
    const existingSetting = await db.appSettings.findUnique({ where: { key: settingsKey } });
    const prevState =
        existingSetting?.technical && typeof existingSetting.technical === 'object'
            ? existingSetting.technical
            : {};
    const prevProcessedIds = Array.isArray(prevState.processedIds) ? prevState.processedIds : [];
    const processedSet = new Set(prevProcessedIds);

    // 1. Load active rules first
    const rules = await db.konnectLegacyChatbotRule.findMany({
        where: { workspaceId, active: true },
        orderBy: { createdAt: 'asc' },
    });

    if (!rules || rules.length === 0) {
        return { success: true, workspaceId, rulesCount: 0, matchedCount: 0, repliedCount: 0 };
    }

    // 2. Wake up Baileys socket so any offline/pending messages arrive
    try {
        await konnectLegacyManager.ensureActiveSocket(workspaceId);
        for (let i = 0; i < 5; i++) {
            const st = konnectLegacyManager.getSessionState(workspaceId);
            if (st.sock && st.status === 'CONNECTED') break;
            await new Promise((r) => setTimeout(r, 1000));
        }
    } catch (err) {
        console.warn('[CHATBOT_CRON] ensureActiveSocket warn:', err.message);
    }

    const state = konnectLegacyManager.getSessionState(workspaceId);
    const normalizeJid = (val) => (val || '').replace(/:\d+@/, '@');
    const myJid = normalizeJid(state.sock?.user?.id || state.sock?.authState?.creds?.me?.id);
    const myLid = normalizeJid(state.sock?.user?.lid || state.sock?.authState?.creds?.me?.lid);

    // 3. Fetch recent incoming (or self-chat) messages
    const since = new Date(Date.now() - lookbackMinutes * 60 * 1000);
    const recentMsgs = await db.konnectLegacyMessage.findMany({
        where: {
            workspaceId,
            createdAt: { gte: since },
        },
        orderBy: { createdAt: 'asc' },
        take: 50,
    });

    let matchedCount = 0;
    let repliedCount = 0;
    const errors = [];

    for (const msg of recentMsgs) {
        const msgKey = msg.waId || msg.id;
        if (processedSet.has(msgKey)) continue;

        if (!msg.jid || msg.jid === 'status@broadcast' || msg.jid.includes('@g.us') || msg.jid.includes('@newsletter')) {
            processedSet.add(msgKey);
            continue;
        }

        if (msg.fromMe) {
            const targetJid = normalizeJid(msg.jid);
            const isSelfChat = (myJid && targetJid === myJid) || (myLid && targetJid === myLid);
            if (!isSelfChat) {
                processedSet.add(msgKey);
                continue;
            }
        }

        const normalizedText = (msg.text || '').trim().toLowerCase();
        if (!normalizedText) {
            processedSet.add(msgKey);
            continue;
        }

        const matchedRule = rules.find((rule) => {
            const keyword = (rule.keyword || '').trim().toLowerCase();
            if (!keyword) return false;
            switch (rule.matchType) {
                case 'exact':
                    return normalizedText === keyword;
                case 'starts_with':
                    return normalizedText.startsWith(keyword);
                case 'contains':
                default:
                    return normalizedText.includes(keyword);
            }
        });

        if (!matchedRule?.response) {
            processedSet.add(msgKey);
            continue;
        }

        matchedCount += 1;
        try {
            const sent = await konnectLegacyManager.sendMessage(workspaceId, msg.jid, matchedRule.response);
            processedSet.add(msgKey);
            if (sent?.key?.id) processedSet.add(sent.key.id);
            repliedCount += 1;
        } catch (err) {
            errors.push({ id: msgKey, keyword: matchedRule.keyword, error: err.message });
        }
    }

    await db.appSettings.upsert({
        where: { key: settingsKey },
        update: {
            technical: {
                lastCheckedAt: new Date().toISOString(),
                processedIds: Array.from(processedSet).slice(-MAX_TRACKED_IDS),
            },
        },
        create: {
            key: settingsKey,
            technical: {
                lastCheckedAt: new Date().toISOString(),
                processedIds: Array.from(processedSet).slice(-MAX_TRACKED_IDS),
            },
        },
    });

    return {
        success: errors.length === 0,
        workspaceId,
        socketStatus: state.status || 'UNKNOWN',
        checked: recentMsgs.length,
        matchedCount,
        repliedCount,
        ...(errors.length > 0 ? { errors } : {}),
    };
}
