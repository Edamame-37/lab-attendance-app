const admin = require('firebase-admin');

// Inisialisasi Firebase Admin SDK.
if (!admin.apps.length) {
  let credential;

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const serviceAccount = JSON.parse(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    );

    credential = admin.credential.cert(serviceAccount);
  } else {
    credential = admin.credential.applicationDefault();
  }

  admin.initializeApp({
    credential,
    projectId: process.env.FIREBASE_PROJECT_ID,
  });
}

// Akses Firebase Authentication dan Cloud Firestore.
const adminAuth = admin.auth();
const adminDb = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

module.exports = {
  adminAuth,
  adminDb,
  FieldValue,
};