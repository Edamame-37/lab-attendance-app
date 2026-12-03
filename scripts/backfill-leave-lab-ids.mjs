import fs from 'node:fs';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const readProjectId = () => {
  if (process.env.FIREBASE_PROJECT_ID || process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID || process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  }
  if (!fs.existsSync('.env')) return undefined;

  const line = fs.readFileSync('.env', 'utf8')
    .split(/\r?\n/)
    .find((entry) => entry.startsWith('EXPO_PUBLIC_FIREBASE_PROJECT_ID='));
  return line?.split('=').slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
};

const projectId = readProjectId();
const shouldApply = process.argv.includes('--apply');
if (!projectId) {
  throw new Error('Set FIREBASE_PROJECT_ID atau EXPO_PUBLIC_FIREBASE_PROJECT_ID terlebih dahulu.');
}

const useEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const app = getApps()[0] || initializeApp({
  projectId,
  ...(useEmulator ? {} : { credential: applicationDefault() }),
});
const firestore = getFirestore(app);
const leaveSnapshot = await firestore.collection('leave_requests').get();
const sessionIds = [...new Set(
  leaveSnapshot.docs
    .filter((document) => !document.data().labId && document.data().sessionId)
    .map((document) => document.data().sessionId)
)];
const sessionDocuments = await Promise.all(
  sessionIds.map((sessionId) => firestore.collection('sessions').doc(sessionId).get())
);
const labIdBySessionId = new Map(
  sessionDocuments
    .filter((document) => document.exists && document.data()?.labId)
    .map((document) => [document.id, document.data().labId])
);

const updates = leaveSnapshot.docs
  .filter((document) => !document.data().labId)
  .map((document) => ({
    reference: document.ref,
    sessionId: document.data().sessionId,
    labId: labIdBySessionId.get(document.data().sessionId),
  }));
const unresolved = updates.filter((item) => !item.labId);
const resolvable = updates.filter((item) => item.labId);

console.log(`Ditemukan ${updates.length} leave request tanpa labId.`);
console.log(`${resolvable.length} dapat diperbarui; ${unresolved.length} tidak memiliki relasi sesi-lab valid.`);
unresolved.forEach((item) => console.error(`[TIDAK TERSELESAIKAN] ${item.reference.id}: sessionId=${item.sessionId || '-'}`));

if (!shouldApply) {
  console.log('Dry run selesai. Jalankan dengan --apply untuk menyimpan perubahan.');
  process.exitCode = unresolved.length > 0 ? 1 : 0;
} else {
  for (let index = 0; index < resolvable.length; index += 500) {
    const batch = firestore.batch();
    resolvable.slice(index, index + 500).forEach((item) => {
      batch.update(item.reference, { labId: item.labId });
    });
    await batch.commit();
  }
  console.log(`${resolvable.length} leave request berhasil diperbarui.`);
  process.exitCode = unresolved.length > 0 ? 1 : 0;
}
