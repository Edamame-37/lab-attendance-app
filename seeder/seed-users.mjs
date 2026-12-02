/**
 * @file seeder/seed-users.mjs
 * @description Seeder khusus koleksi Cloud Firestore `users` (Aslab, Asprak, & Praktikan).
 * Mendukung flag `--dry-run`, `--overwrite`, `--cleanup`, dan `--with-auth` (membuat akun
 * Firebase Authentication sekaligus menyelaraskan UID profil).
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  applySeedRecords,
  ensureAuthAccount,
  getFirebaseAccessToken,
  parseCliFlags,
} from './lib/firestoreClient.mjs';
import { buildUserRecords } from './lib/seedFixtures.mjs';

export const seedUsers = async (flags = parseCliFlags()) => {
  const records = buildUserRecords();

  // Jika --with-auth diaktifkan (dan bukan dry-run/cleanup), buat akun Firebase Auth terlebih dahulu
  if (flags.withAuth && !flags.dryRun && !flags.cleanup) {
    const token = getFirebaseAccessToken();
    for (const record of records) {
      const authResult = await ensureAuthAccount(token, {
        uid: record.id,
        email: record.data.email,
        password: record.password,
        displayName: record.data.nama,
      });
      // Selaraskan UID dokumen Firestore dengan UID akun Firebase Auth yang sebenarnya
      record.id = authResult.uid;
      record.path = `users/${authResult.uid}`;
      record.data.uid = authResult.uid;
      console.log(
        `[AUTH] ${record.data.email} -> uid=${authResult.uid} (${authResult.created ? 'baru dibuat' : 'sudah ada'})`
      );
    }
  }

  return applySeedRecords({
    label: 'users',
    records,
    flags,
  });
};

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedUsers().catch((error) => {
    console.error('[seed-users] Gagal:', error.message || error);
    process.exit(1);
  });
}
