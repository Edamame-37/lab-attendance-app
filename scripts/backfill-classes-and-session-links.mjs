import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

export const normalizeClassCode = (value) => String(value ?? '').trim().toUpperCase();
export const buildClassId = (code) => normalizeClassCode(code)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

export const buildClassMigrationPlan = ({ users = [], sessions = [], existingClasses = [] }) => {
  const classCodes = new Set();
  users.forEach((item) => {
    const code = normalizeClassCode(item.kelas);
    if (code) classCodes.add(code);
  });
  sessions.forEach((item) => {
    const code = normalizeClassCode(item.kelas);
    if (code) classCodes.add(code);
  });

  const existingIds = new Set(existingClasses.map((item) => item.id));
  const classesToCreate = [...classCodes]
    .map((code) => ({ id: buildClassId(code), code, name: `Kelas ${code}` }))
    .filter((item) => item.id && !existingIds.has(item.id));
  const sessionsToUpdate = sessions
    .map((session) => ({ ...session, expectedClassId: buildClassId(session.kelas) }))
    .filter((session) => session.expectedClassId && session.classId !== session.expectedClassId);

  return { classesToCreate, sessionsToUpdate };
};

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

export async function runClassMigration({ apply = false } = {}) {
  const projectId = readProjectId();
  if (!projectId) throw new Error('Set FIREBASE_PROJECT_ID atau EXPO_PUBLIC_FIREBASE_PROJECT_ID terlebih dahulu.');
  const useEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const app = getApps()[0] || initializeApp({
    projectId,
    ...(useEmulator ? {} : { credential: applicationDefault() }),
  });
  const firestore = getFirestore(app);
  const [usersSnapshot, sessionsSnapshot, classesSnapshot] = await Promise.all([
    firestore.collection('users').get(),
    firestore.collection('sessions').get(),
    firestore.collection('classes').get(),
  ]);
  const plan = buildClassMigrationPlan({
    users: usersSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
    sessions: sessionsSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
    existingClasses: classesSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
  });

  console.log(`${plan.classesToCreate.length} kelas perlu dibuat.`);
  console.log(`${plan.sessionsToUpdate.length} sesi perlu dihubungkan ke kelas.`);
  plan.classesToCreate.forEach((item) => console.log(`[${apply ? 'APPLY' : 'DRY-RUN'}] class ${item.id} (${item.code})`));
  plan.sessionsToUpdate.forEach((item) => console.log(`[${apply ? 'APPLY' : 'DRY-RUN'}] session ${item.id} -> ${item.expectedClassId}`));

  if (!apply) {
    console.log('Dry run selesai. Jalankan kembali dengan --apply untuk menyimpan perubahan.');
    return plan;
  }

  const operations = [
    ...plan.classesToCreate.map((item) => ({ type: 'class', item })),
    ...plan.sessionsToUpdate.map((item) => ({ type: 'session', item })),
  ];
  for (let offset = 0; offset < operations.length; offset += 400) {
    const batch = firestore.batch();
    operations.slice(offset, offset + 400).forEach(({ type, item }) => {
      if (type === 'class') {
        batch.create(firestore.collection('classes').doc(item.id), {
          code: item.code,
          name: item.name,
          isActive: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: 'migration',
        });
      } else {
        batch.update(firestore.collection('sessions').doc(item.id), {
          classId: item.expectedClassId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });
    await batch.commit();
  }
  console.log('Migrasi kelas selesai diterapkan.');
  return plan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runClassMigration({ apply: process.argv.includes('--apply') });
}
