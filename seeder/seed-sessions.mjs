/**
 * @file seeder/seed-sessions.mjs
 * @description Seeder khusus koleksi Cloud Firestore `sessions`
 * (mencakup variasi status resmi `DIBUKA`/`open`, `DITUTUP`/`closed`, dan `SELESAI`/`closed`).
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applySeedRecords, parseCliFlags } from './lib/firestoreClient.mjs';
import { buildSessionRecords } from './lib/seedFixtures.mjs';

export const seedSessions = async (flags = parseCliFlags()) =>
  applySeedRecords({
    label: 'sessions',
    records: buildSessionRecords(),
    flags,
  });

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedSessions().catch((error) => {
    console.error('[seed-sessions] Gagal:', error.message || error);
    process.exit(1);
  });
}
