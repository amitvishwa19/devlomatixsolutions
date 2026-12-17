import { NextResponse } from 'next/server';
import { logCronRequest } from '@/lib/cron-logger';
import { checkGmailAndNotifyKonnect } from '@/lib/gmail-cron-notifier';
import { processPendingChatbotReplies } from '@/lib/konnect-chatbot-cron';

const DEFAULT_WORKSPACE_ID = 'cmsbcq4mq0002z0ik2kxdh31f';
const DEFAULT_PHONE = '9712340450';

async function handleGmailNotifyCron(req) {
    const startTime = Date.now();
    const url = new URL(req.url);
    const searchParams = url.searchParams;

    const jobName = searchParams.get('job') || 'Gmail to Konnect Notifier';
    const source = searchParams.get('source') || null;
    const workspaceId = searchParams.get('workspaceId') || DEFAULT_WORKSPACE_ID;
    const phone = searchParams.get('phone') || DEFAULT_PHONE;
    const cronId = searchParams.get('cronId') || null;
    const force = searchParams.get('force') === 'true';
    const limitParam = parseInt(searchParams.get('limit') || '', 10);
    const maxMessages = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 10;

    let payload = null;
    if (req.method === 'POST') {
        try {
            payload = await req.json();
        } catch {
            payload = null;
        }
    }

    try {
        const secret = process.env.CRON_SECRET;
        if (secret) {
            const authHeader = req.headers.get('authorization')?.replace('Bearer ', '');
            const urlSecret = searchParams.get('secret') || searchParams.get('token');
            if (authHeader !== secret && urlSecret !== secret) {
                const errorResponse = {
                    success: false,
                    message: 'Unauthorized cron access: Secret key mismatch',
                    timestamp: new Date().toISOString(),
                };
                const log = await logCronRequest(req, {
                    jobName,
                    source: source || 'UNAUTHORIZED',
                    workspaceId,
                    cronId,
                    status: 'UNAUTHORIZED',
                    statusCode: 401,
                    response: errorResponse,
                    payload,
                    durationMs: Date.now() - startTime,
                });
                return NextResponse.json({ ...errorResponse, logId: log?.id || null }, { status: 401 });
            }
        }

        const targetWorkspaceId = payload?.workspaceId || workspaceId;
        const result = await checkGmailAndNotifyKonnect({
            workspaceId: targetWorkspaceId,
            phone: payload?.phone || phone,
            maxMessages: payload?.limit || maxMessages,
            force: payload?.force ?? force,
        });

        const chatbotResult = await processPendingChatbotReplies({
            workspaceId: targetWorkspaceId,
        });

        const durationMs = Date.now() - startTime;
        const responseData = {
            ...result,
            chatbot: chatbotResult,
            jobName,
            status: result.success ? 'SUCCESS' : 'FAILED',
            timestamp: new Date().toISOString(),
        };

        const log = await logCronRequest(req, {
            jobName,
            source,
            workspaceId: payload?.workspaceId || workspaceId,
            cronId,
            status: result.success ? 'SUCCESS' : 'FAILED',
            statusCode: result.success ? 200 : 500,
            response: responseData,
            errorMessage: result.success ? null : (result.message || result.errors?.[0]?.error || 'Gmail notify failed'),
            payload,
            durationMs,
        });

        return NextResponse.json({
            ...responseData,
            logId: log?.id || null,
            durationMs,
        });
    } catch (error) {
        const durationMs = Date.now() - startTime;
        const errorData = {
            success: false,
            jobName,
            status: 'FAILED',
            error: error.message,
            timestamp: new Date().toISOString(),
        };

        const log = await logCronRequest(req, {
            jobName,
            source,
            workspaceId,
            cronId,
            status: 'FAILED',
            statusCode: 500,
            errorMessage: error.message,
            response: errorData,
            payload,
            durationMs,
        });

        return NextResponse.json({ ...errorData, logId: log?.id || null, durationMs }, { status: 500 });
    }
}

export async function GET(req) {
    return handleGmailNotifyCron(req);
}

export async function POST(req) {
    return handleGmailNotifyCron(req);
}
