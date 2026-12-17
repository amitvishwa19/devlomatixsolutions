import { db } from '@/lib/db';
import { getGmailClient, formatMessage } from '@/lib/gmail';
import { decryptCredentialPayload } from '@/lib/konnectx-active-credential';
import * as cloudApi from '@/lib/whatsapp-cloud-api';

const DEFAULT_PHONE = '9712340450';
const MAX_TRACKED_IDS = 200;
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

function normalizePhone(phone) {
    let cleanPhone = String(phone || DEFAULT_PHONE).replace(/[^\d]/g, '');
    if (cleanPhone.length === 10) {
        cleanPhone = `91${cleanPhone}`;
    }
    return cleanPhone;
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

async function getWorkspaceCloudCredentials(workspaceId) {
    let credential = await db.credentials.findFirst({
        where: { workspaceId, platform: 'WHATSAPP_CLOUD', isDefault: true },
        orderBy: { updatedAt: 'desc' },
    });
    if (!credential) {
        credential = await db.credentials.findFirst({
            where: { workspaceId, platform: 'WHATSAPP_CLOUD' },
            orderBy: { updatedAt: 'desc' },
        });
    }
    if (!credential) return null;
    return decryptCredentialPayload(credential.credentials);
}

/**
 * Checks whether the 24-hour free Customer Service Window is open for `cleanPhone`.
 */
async function isServiceWindowOpen(workspaceId, cleanPhone, prevState) {
    const now = Date.now();
    const stateTs = prevState?.inboundWindows?.[cleanPhone]
        ? new Date(prevState.inboundWindows[cleanPhone]).getTime()
        : 0;

    if (stateTs && now - stateTs < SERVICE_WINDOW_MS) {
        return { open: true, lastInboundAt: new Date(stateTs).toISOString() };
    }

    // Fallback: check latest inbound WhatsAppMessage from this phone
    const latestInbound = await db.whatsAppMessage.findFirst({
        where: {
            jid: `${cleanPhone}@s.whatsapp.net`,
            fromMe: false,
        },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
    });

    if (latestInbound?.createdAt && now - new Date(latestInbound.createdAt).getTime() < SERVICE_WINDOW_MS) {
        return { open: true, lastInboundAt: latestInbound.createdAt.toISOString() };
    }

    return { open: false, lastInboundAt: latestInbound?.createdAt?.toISOString() || null };
}

/**
 * Fetch latest emails formatted for WhatsApp (used by both cron and Jarvis MAIL command).
 */
export async function fetchLatestGmailSummaries({ workspaceId = null, maxMessages = 5, unreadOnly = false } = {}) {
    const credential = await db.credentials.findFirst({
        where: {
            ...(workspaceId ? { workspaceId } : {}),
            platform: { in: ['GMAIL', 'gmail', 'Gmail', 'GOOGLE', 'google', 'Google'] },
            status: 'connected',
        },
        orderBy: { updatedAt: 'desc' },
    });

    const resolvedWorkspaceId = workspaceId || credential?.workspaceId;
    if (!credential || !resolvedWorkspaceId) {
        return { success: false, message: 'No connected Gmail/Google credential found', emails: [] };
    }

    const gmail = await getGmailClient(null, credential.id);
    const listRes = await gmail.users.messages.list({
        userId: 'me',
        ...(unreadOnly ? { q: 'is:unread newer_than:1d' } : {}),
        maxResults: maxMessages,
    });

    const rawMessages = listRes.data.messages || [];
    const emails = [];
    for (const m of rawMessages) {
        const msg = await gmail.users.messages.get({
            userId: 'me',
            id: m.id,
            format: 'metadata',
            metadataHeaders: ['Subject', 'From', 'Date'],
        });
        emails.push(formatMessage(msg));
    }

    return {
        success: true,
        workspaceId: resolvedWorkspaceId,
        account: credential.profile,
        emails,
    };
}

/**
 * Checks connected Gmail account for a workspace and sends WhatsApp intimations
 * via KonnectX (WhatsApp Cloud API) inside the free 24-hour Service window.
 */
export async function checkGmailAndNotifyKonnect({
    workspaceId = null,
    phone = DEFAULT_PHONE,
    maxMessages = 10,
    force = false,
} = {}) {
    const cleanPhone = normalizePhone(phone);

    // 1. Fetch Gmail credential & recent messages
    const gmailResult = await fetchLatestGmailSummaries({
        workspaceId,
        maxMessages,
        unreadOnly: !force,
    });

    if (!gmailResult.success) {
        return {
            success: false,
            phone: cleanPhone,
            message: gmailResult.message,
        };
    }

    const resolvedWorkspaceId = gmailResult.workspaceId;
    const settingsKey = `gmail_cron_notify_${resolvedWorkspaceId}`;

    // 2. Load deduplication & 24h window state from AppSettings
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

    // 3. Verify 24h free Service window (skip if expired unless force=true)
    const windowStatus = await isServiceWindowOpen(resolvedWorkspaceId, cleanPhone, prevState);
    if (!force && !windowStatus.open) {
        return {
            success: true,
            workspaceId: resolvedWorkspaceId,
            account: gmailResult.account,
            phone: cleanPhone,
            channel: 'WHATSAPP_CLOUD',
            windowOpen: false,
            lastInboundAt: windowStatus.lastInboundAt,
            checked: gmailResult.emails.length,
            newEmails: 0,
            notifiedCount: 0,
            message: '24h Customer Service window expired. Send any message (e.g. Jarvis or START) to reopen free alerts.',
        };
    }

    // 4. Filter to unseen emails
    const newEmails = gmailResult.emails.filter((email) => {
        if (force) return true;
        if (notifiedSet.has(email.id)) return false;
        const msgTime = new Date(email.date).getTime();
        if (lastCheckedAt && msgTime < lastCheckedAt - 60_000) {
            notifiedSet.add(email.id);
            return false;
        }
        return true;
    });

    if (newEmails.length === 0) {
        await db.appSettings.upsert({
            where: { key: settingsKey },
            update: {
                technical: {
                    ...prevState,
                    lastCheckedAt: new Date().toISOString(),
                    notifiedIds: Array.from(notifiedSet).slice(-MAX_TRACKED_IDS),
                },
            },
            create: {
                key: settingsKey,
                technical: {
                    lastCheckedAt: new Date().toISOString(),
                    notifiedIds: Array.from(notifiedSet).slice(-MAX_TRACKED_IDS),
                },
            },
        });

        return {
            success: true,
            workspaceId: resolvedWorkspaceId,
            account: gmailResult.account,
            phone: cleanPhone,
            channel: 'WHATSAPP_CLOUD',
            windowOpen: windowStatus.open,
            checked: gmailResult.emails.length,
            newEmails: 0,
            notifiedCount: 0,
        };
    }

    // 5. Load WhatsApp Cloud API credentials
    const cloudCreds = await getWorkspaceCloudCredentials(resolvedWorkspaceId);
    if (!cloudCreds) {
        return {
            success: false,
            workspaceId: resolvedWorkspaceId,
            phone: cleanPhone,
            message: 'No WHATSAPP_CLOUD credential found for workspace',
        };
    }

    // Send oldest -> newest
    newEmails.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let notifiedCount = 0;
    const sentSubjects = [];
    const errors = [];

    for (const email of newEmails) {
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

        const res = await cloudApi.sendTextMessage(cloudCreds, cleanPhone, text);
        if (res.success) {
            notifiedSet.add(email.id);
            notifiedCount += 1;
            sentSubjects.push(email.subject);
        } else {
            errors.push({ id: email.id, subject: email.subject, error: res.error });
        }
    }

    // 6. Persist updated state
    const updatedNotifiedIds = Array.from(notifiedSet).slice(-MAX_TRACKED_IDS);
    await db.appSettings.upsert({
        where: { key: settingsKey },
        update: {
            technical: {
                ...prevState,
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
        workspaceId: resolvedWorkspaceId,
        account: gmailResult.account,
        phone: cleanPhone,
        channel: 'WHATSAPP_CLOUD',
        windowOpen: windowStatus.open,
        checked: gmailResult.emails.length,
        newEmails: newEmails.length,
        notifiedCount,
        sentSubjects,
        ...(errors.length > 0 ? { errors } : {}),
    };
}
