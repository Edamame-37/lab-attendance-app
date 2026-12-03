/**
 * @file src/config/firebase.js
 * @description Inisialisasi Firebase SDK (App, Authentication dengan AsyncStorage persistence, dan Cloud Firestore)
 * untuk aplikasi Presensi Praktikum Mobile.
 *
 * @author Azlan (feature/auth-user-management)
 * @srs SRS-FT-01, SRS-FT-08
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  initializeAuth,
  getAuth,
  getReactNativePersistence,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { Platform } from 'react-native';
import ReactNativeAsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Konfigurasi Firebase dari Environment Variables Expo.
 */
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const requiredFirebaseConfig = {
  apiKey: 'EXPO_PUBLIC_FIREBASE_API_KEY',
  authDomain: 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  projectId: 'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  storageBucket: 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'EXPO_PUBLIC_FIREBASE_APP_ID',
};

const missingFirebaseEnvironmentVariables = Object.entries(
  requiredFirebaseConfig
)
  .filter(([configKey]) => !firebaseConfig[configKey])
  .map(([, environmentVariable]) => environmentVariable);

if (missingFirebaseEnvironmentVariables.length > 0) {
  throw new Error(
    `Konfigurasi Firebase belum lengkap: ${missingFirebaseEnvironmentVariables.join(', ')}`
  );
}

/**
 * Singleton instance Firebase App untuk mencegah duplikasi instance saat Fast Refresh / HMR
 */
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

/**
 * Inisialisasi Firebase Auth dengan AsyncStorage persistence untuk React Native.
 * Pada lingkungan Web, digunakan persistensi standar browser.
 */
/** @type {import('firebase/auth').Auth} */
let auth;
try {
  if (Platform.OS === 'web') {
    auth = getAuth(app);
  } else {
    auth = initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage),
    });
  }
} catch (_error) {
  // Jika instance auth sudah terinisialisasi sebelumnya (misal saat Hot Reload), ambil instance yang ada
  auth = getAuth(app);
}

/**
 * Inisialisasi Cloud Firestore Database
 */
const db = getFirestore(app);

export { app, auth, db };
export default app;

