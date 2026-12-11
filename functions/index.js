const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const crypto = require('crypto');

admin.initializeApp();

const SUPER_ADMIN_EMAIL = 'shikhagain1992@gmail.com';

async function verifyAuthorized(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  if (!request.auth.token.email_verified) {
    throw new HttpsError('permission-denied', 'Verified email required.');
  }
  if (request.auth.token.email === SUPER_ADMIN_EMAIL) {
    return { role: 'super_admin', uid: request.auth.uid };
  }
  const snap = await admin.firestore().doc(`userAuthorizations/${request.auth.uid}`).get();
  if (!snap.exists || snap.data().status !== 'authorized') {
    throw new HttpsError('permission-denied', 'Account is not authorized for SAYAN NEXUS.');
  }
  return { role: snap.data().role, uid: request.auth.uid };
}

exports.signCloudinaryUpload = onCall(async (request) => {
  await verifyAuthorized(request);
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new HttpsError('failed-precondition', 'Cloudinary credentials are not configured in Cloud Functions.');
  }
  const folder = String(request.data?.folder || 'sayan-nexus/vault').replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 120);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto
    .createHash('sha1')
    .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest('hex');

  return { cloudName, apiKey, timestamp, folder, signature };
});
