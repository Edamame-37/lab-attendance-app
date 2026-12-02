process.env.EXPO_PUBLIC_FIREBASE_API_KEY ??= 'test-firebase-api-key';
process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ??= 'test.firebaseapp.com';
process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ??= 'test-project';
process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ??= 'test-project.appspot.com';
process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ??= '1234567890';
process.env.EXPO_PUBLIC_FIREBASE_APP_ID ??= '1:1234567890:web:test';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
