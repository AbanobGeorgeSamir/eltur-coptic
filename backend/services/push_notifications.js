const { applicationDefault, cert, getApps, initializeApp } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const User = require('../models/User');

let messagingClient;
let missingConfigLatched = false;

function getMessagingClient() {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_FCM_IN_TEST !== 'true') return null;
    if (messagingClient) return messagingClient;
    if (missingConfigLatched) return null;

    const projectId = process.env.FIREBASE_PROJECT_ID;
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    let app;

    try {
        if (serviceAccountJson) {
            let serviceAccount;
            try {
                serviceAccount = JSON.parse(serviceAccountJson);
            } catch (parseError) {
                missingConfigLatched = true;
                throw parseError;
            }
            app = getApps()[0] || initializeApp({
                credential: cert(serviceAccount),
                projectId: projectId || serviceAccount.project_id,
            });
        } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
            app = getApps()[0] || initializeApp({
                credential: applicationDefault(),
                ...(projectId ? { projectId } : {}),
            });
        } else {
            missingConfigLatched = true;
            return null;
        }
    } catch (error) {
        console.error('Firebase messaging initialization failed:', error?.message || 'Unknown error');
        return null;
    }

    if (app) messagingClient = getMessaging(app);
    return messagingClient || null;
}

async function sendToTokens(messaging, tokens, message, invalidCodes) {
    const invalidTargets = [];
    let sent = 0;
    const batches = [];
    for (let index = 0; index < tokens.length; index += 500) {
        batches.push(tokens.slice(index, index + 500));
    }

    const concurrency = 4;
    for (let start = 0; start < batches.length; start += concurrency) {
        const wave = batches.slice(start, start + concurrency);
        await Promise.all(wave.map(async (batch) => {
            try {
                const response = await messaging.sendEachForMulticast({
                    ...message,
                    tokens: batch,
                });

                response.responses.forEach((result, responseIndex) => {
                    if (result.success) {
                        sent += 1;
                        return;
                    }
                    if (invalidCodes.includes(result.error?.code)) {
                        invalidTargets.push(batch[responseIndex]);
                    }
                });
            } catch (error) {
                console.error('Firebase multicast batch failed:', error?.message || 'Unknown error');
            }
        }));
    }

    return { sent, invalidTargets };
}

async function sendFeaturedVerseUpdate(verse) {
    const messaging = getMessagingClient();
    if (!messaging) return { sent: 0, configured: false };

    const userQuery = {
        isActive: { $ne: false },
        'notificationPreferences.verseUpdates': { $ne: false },
        'pushTokens.0': { $exists: true },
    };

    if (verse.grade) {
        userQuery.$or = [
            { role: 'admin' },
            { grade: verse.grade },
        ];
    }

    const tokenSet = new Set();
    const cursor = User.find(userQuery).select('+pushTokens').lean().cursor();

    for await (const user of cursor) {
        for (const token of user.pushTokens || []) {
            if (typeof token === 'string' && token.trim()) tokenSet.add(token);
        }
    }

    const tokens = [...tokenSet];
    if (tokens.length === 0) return { sent: 0, configured: true };

    const reference = String(verse.reference || '').trim();
    const text = String(verse.text || '').trim();
    const excerpt = text.length > 110 ? `${text.slice(0, 107)}…` : text;
    const body = [reference, excerpt].filter(Boolean).join(' · ').slice(0, 240);
    const message = {
        notification: {
            title: 'تم تحديث الآية المميزة',
            body: body || 'تم تغيير الآية المميزة.',
        },
        data: {
            type: 'featured_verse_updated',
            reference,
            ...(verse.grade ? { grade: String(verse.grade) } : {}),
            deepLink: 'eltorcoptic://featured-verse',
        },
        android: {
            priority: 'high',
            notification: {
                channelId: 'verse_updates',
                clickAction: 'FLUTTER_NOTIFICATION_CLICK',
            },
        },
        apns: {
            payload: { aps: { sound: 'default' } },
        },
    };

    const tokenResult = await sendToTokens(messaging, tokens, message, [
        'messaging/invalid-registration-token',
        'messaging/registration-token-not-registered',
    ]);

    if (tokenResult.invalidTargets.length > 0) {
        await User.updateMany(
            { pushTokens: { $in: tokenResult.invalidTargets } },
            { $pull: { pushTokens: { $in: tokenResult.invalidTargets } } },
        );
    }

    return { sent: tokenResult.sent, configured: true };
}

module.exports = { sendFeaturedVerseUpdate };
