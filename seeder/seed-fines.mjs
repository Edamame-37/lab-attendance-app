/**
 * @file seeder/seed-fines.mjs
 * @description Seeder khusus koleksi Cloud Firestore `fines` dengan ID deterministik
 * `${sessionId}_${uid}`, mencakup status pembayaran `pending`, `success`, dan `failed`.
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applySeedRecords, parseCliFlags } from './lib/firestoreClient.mjs';
import { buildFineRecords } from './lib/seedFixtures.mjs';

export const seedFines = async (flags = parseCliFlags()) =>
  applySeedRecords({
    label: 'fines',
    records: buildFineRecords(),
    flags,
  });

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedFines().catch((error) => {
    console.error('[seed-fines] Gagal:', error.message || error);
    process.exit(1);
  });
}
