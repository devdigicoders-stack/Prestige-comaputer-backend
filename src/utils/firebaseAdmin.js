const { initializeApp, getApps, getApp, cert } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const DeviceToken = require('../models/DeviceToken');

function getFirebaseMessaging() {
  try {
    let app;
    if (getApps().length === 0) {
      const projectId = process.env.FIREBASE_PROJECT_ID;
      const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
      const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

      if (!projectId || !clientEmail || !privateKey) {
        return null;
      }

      app = initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
    } else {
      app = getApp();
    }

    return getMessaging(app);
  } catch (err) {
    console.error('Firebase Admin init error:', err.message);
    return null;
  }
}

/**
 * Send FCM Web Push notification to an array of device tokens and prune invalid tokens.
 */
async function sendPushToTokens({ tokens = [], title, body, link = '/' }) {
  const uniqueTokens = [...new Set(tokens.filter((t) => typeof t === 'string' && t.trim().length > 10))];
  if (uniqueTokens.length === 0) {
    return { sentCount: 0, failureCount: 0 };
  }

  const messaging = getFirebaseMessaging();
  if (!messaging) {
    return { sentCount: 0, failureCount: 0 };
  }

  const clientBase = (process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '');
  const resolvedPath = link && link.startsWith('/') ? link : `/${link || ''}`;
  const fullUrl = link && /^https?:\/\//i.test(link) ? link : `${clientBase}${resolvedPath}`;

  let totalSent = 0;
  let totalFailed = 0;
  const invalidTokens = [];

  // FCM sendEachForMulticast accepts at most 500 tokens per batch
  for (let i = 0; i < uniqueTokens.length; i += 500) {
    const batch = uniqueTokens.slice(i, i + 500);
    try {
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: {
          title: String(title || 'Prestige Computers').slice(0, 160),
          body: String(body || '').slice(0, 500),
        },
        data: {
          link: resolvedPath || '/',
          url: fullUrl,
          title: String(title || 'Prestige Computers').slice(0, 160),
          body: String(body || '').slice(0, 500),
        },
        webpush: {
          fcmOptions: {
            link: fullUrl,
          },
          notification: {
            title: String(title || 'Prestige Computers').slice(0, 160),
            body: String(body || '').slice(0, 500),
            icon: `${clientBase}/logo.png`,
            badge: `${clientBase}/logo.png`,
          },
        },
      });

      totalSent += response.successCount || 0;
      totalFailed += response.failureCount || 0;

      if (Array.isArray(response.responses)) {
        response.responses.forEach((resp, idx) => {
          const code = resp.error?.code || '';
          if (
            !resp.success &&
            (code === 'messaging/registration-token-not-registered' ||
              code === 'messaging/invalid-registration-token')
          ) {
            invalidTokens.push(batch[idx]);
          }
        });
      }
    } catch (err) {
      console.error('FCM multicast batch error:', err.message);
      totalFailed += batch.length;
    }
  }

  if (invalidTokens.length > 0) {
    await DeviceToken.deleteMany({ token: { $in: invalidTokens } }).catch(() => {});
  }

  return { sentCount: totalSent, failureCount: totalFailed };
}

module.exports = {
  getFirebaseMessaging,
  sendPushToTokens,
};
