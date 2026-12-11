const {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { FieldValue, GeoPoint, Timestamp, getFirestore } = require('firebase-admin/firestore');

// Inisialisasi Firebase Admin SDK.
if (getApps().length === 0) {
  let credential;

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const serviceAccount = JSON.parse(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    );

    credential = cert(serviceAccount);
  } else {
    credential = applicationDefault();
  }

  initializeApp({
    credential,
    projectId: process.env.FIREBASE_PROJECT_ID,
  });
}

// Akses Firebase Authentication dan Cloud Firestore.
const adminAuth = getAuth();
const adminDb = getFirestore();

module.exports = {
  adminAuth,
  adminDb,
  FieldValue,
  GeoPoint,
  Timestamp,
};
