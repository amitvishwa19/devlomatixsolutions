import { NextResponse } from 'next/server';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/options";

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');
    const service = (searchParams.get('service') || 'google').toLowerCase();
    const returnTo = searchParams.get('returnTo') || `/workspace/${workspaceId}/system/setting`;

    if (!workspaceId) {
        return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
    }

    const session = await getServerSession(authOptions);
    if (!session) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const clientId = process.env.GOOGLE_ID;
    const redirectUri = `${process.env.NEXTAUTH_URL}/api/connect/google/callback`;

    const baseScopes = [
        'https://www.googleapis.com/auth/userinfo.email',
        'https://www.googleapis.com/auth/userinfo.profile',
        'openid',
    ];

    const serviceScopes = {
        gmail: [
            'https://www.googleapis.com/auth/gmail.readonly',
            'https://www.googleapis.com/auth/gmail.send',
            'https://www.googleapis.com/auth/gmail.modify',
        ],
        google_calendar: [
            'https://www.googleapis.com/auth/calendar',
            'https://www.googleapis.com/auth/calendar.events',
        ],
        google: [
            'https://www.googleapis.com/auth/gmail.readonly',
            'https://www.googleapis.com/auth/gmail.send',
            'https://www.googleapis.com/auth/gmail.modify',
        ],
    };

    const scopes = [...baseScopes, ...(serviceScopes[service] || serviceScopes.google)].join(' ');

    const state = JSON.stringify({
        workspaceId,
        userId: session.user.userId || session.user.id,
        returnTo,
        service,
    });

    const googleAuthUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    googleAuthUrl.searchParams.append('client_id', clientId);
    googleAuthUrl.searchParams.append('redirect_uri', redirectUri);
    googleAuthUrl.searchParams.append('response_type', 'code');
    googleAuthUrl.searchParams.append('scope', scopes);
    googleAuthUrl.searchParams.append('access_type', 'offline');
    googleAuthUrl.searchParams.append('prompt', 'consent select_account'); // Shows account chooser + requests refresh token
    googleAuthUrl.searchParams.append('state', Buffer.from(state).toString('base64'));

    return NextResponse.redirect(googleAuthUrl.toString());
}
