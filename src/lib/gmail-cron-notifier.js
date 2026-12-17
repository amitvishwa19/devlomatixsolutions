import { db } from '@/lib/db';
import { getGmailClient, formatMessage } from '@/lib/gmail';
import { konnectLegacyManager } from '@/app/workspace/[workspaceId]/konnectx-legacy/_lib/baileys-manager';

const DEFAULT_PHONE = '9712340450';
const MAX_TRACKED_IDS = 200;

function normalizeWhatsAppJid(phone) {
    let cleanPhone = String(phone || DEFAULT_PHONE).replace(/[^\d]/g, '');
    if (cleanPhone.length === 10) {
        cleanPhone = `91${cleanPhone}`;
    }
    return {
        cleanPhone,
        jid: `${cleanPhone}@s.whatsapp.net`,
    };
}

function formatISTTime(isoDate) {
    try {
        return new Date(isoDate).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'medium',
            timeStyle: 'short',
        });
    } catch {
        return isoDate;
    }
}

/**
 * Checks connected Gmail account for a workspace and sends WhatsApp intimations
 * via Konnect (konnectLegacyManager) for any newly arrived unread emails.
 */
export async function checkGmailAndNotifyKonnect({
    workspaceId,
    phone = DEFAULT_PHONE,
    maxMessages = 10,
    force = false,
} = {}) {
    if (!workspaceId) {
        return { success: false, message: 'workspaceId is required' };
    }

    const { cleanPhone, jid } = normalizeWhatsAppJid(phone);
    const settingsKey = `gmail_cron_notify_${workspaceId}`;

    // 1. Load deduplication state from AppSettings
    const existingSetting = await db.appSettings.findUnique({
        where: { key: settingsKey },
    });
    const prevState =
        existingSetting?.technical && typeof existingSetting.technical === 'object'
            ? existingSetting.technical
            : {};
    const prevNotifiedIds = Array.isArray(prevState.notifiedIds) ? prevState.notifiedIds : [];
    const notifiedSet = new Set(prevNotifiedIds);
    const lastCheckedAt = prevState.lastCheckedAt ? new Date(prevState.lastCheckedAt).getTime() : null;

    // 2. Find connected Gmail/Google credential for this workspace
    const credential = await db.credentials.findFirst({
        where: {
            workspaceId,
            platform: { in: ['GMAIL', 'gmail', 'Gmail', 'GOOGLE', 'google', 'Google'] },
            status: 'connected',
        },
        orderBy: { updatedAt: 'desc' },
    });

    if (!credential) {
        return {
            success: false,
            workspaceId,
            phone: cleanPhone,
            message: 'No connected Gmail/Google credential found for workspace',
        };
    }

    // 3. Fetch recent messages from Gmail
    const gmail = await getGmailClient(null, credential.id);
    const listRes = await gmail.users.messages.list({
        userId: 'me',
        ...(force ? {} : { q: 'is:unread newer_than:1d' }),
        maxResults: maxMessages,
    });

    const rawMessages = listRes.data.messages || [];
    if (rawMessages.length === 0) {
        await db.appSettings.upsert({
            where: { key: settingsKey },
            update: {
                technical: {
                    ...prevState,
                    lastCheckedAt: new Date().toISOString(),
                    notifiedIds: prevNotifiedIds.slice(-MAX_TRACKED_IDS),
                },
            },
            create: {
                key: settingsKey,
                technical: {
                    lastCheckedAt: new Date().toISOString(),
                    notifiedIds: [],
                },
            },
        });

        return {
            success: true,
            workspaceId,
            account: credential.profile,
            phone: cleanPhone,
            checked: 0,
            newEmails: 0,
            notifiedCount: 0,
        };
    }

    // 4. Fetch metadata & filter to unseen messages
    const detailedMessages = [];
    for (const m of rawMessages) {
        if (!force && notifiedSet.has(m.id)) continue;

        const msg = await gmail.users.messages.get({
            userId: 'me',
            id: m.id,
            format: 'metadata',
            metadataHeaders: ['Subject', 'From', 'Date'],
        });
        const formatted = formatMessage(msg);
        const msgTime = new Date(formatted.date).getTime();

        // If we have a previous check timestamp, skip messages significantly older than it
        if (!force && lastCheckedAt && msgTime < lastCheckedAt - 60_000) {
            notifiedSet.add(m.id);
            continue;
        }

        detailedMessages.push(formatted);
    }

    // Send oldest -> newest
    detailedMessages.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let notifiedCount = 0;
    const sentSubjects = [];
    const errors = [];

    for (const email of detailedMessages) {
        const preview = (email.snippet || '').replace(/\s+/g, ' ').trim().slice(0, 180);
        const text = [
            '📧 *New Email Received*',
            `*From:* ${email.from}`,
            `*Subject:* ${email.subject}`,
            `*Time:* ${formatISTTime(email.date)}`,
            preview ? `*Preview:* ${preview}` : null,
        ]
            .filter(Boolean)
            .join('\n');

        try {
            await konnectLegacyManager.sendMessage(workspaceId, jid, text);
            notifiedSet.add(email.id);
            notifiedCount += 1;
            sentSubjects.push(email.subject);
        } catch (err) {
            errors.push({ id: email.id, subject: email.subject, error: err.message });
        }
    }

    // 5. Persist updated state
    const updatedNotifiedIds = Array.from(notifiedSet).slice(-MAX_TRACKED_IDS);
    await db.appSettings.upsert({
        where: { key: settingsKey },
        update: {
            technical: {
                lastCheckedAt: new Date().toISOString(),
                notifiedIds: updatedNotifiedIds,
            },
        },
        create: {
            key: settingsKey,
            technical: {
                lastCheckedAt: new Date().toISOString(),
                notifiedIds: updatedNotifiedIds,
            },
        },
    });

    return {
        success: errors.length === 0,
        workspaceId,
        account: credential.profile,
        phone: cleanPhone,
        checked: rawMessages.length,
        newEmails: detailedMessages.length,
        notifiedCount,
        sentSubjects,
        ...(errors.length > 0 ? { errors } : {}),
    };
}
