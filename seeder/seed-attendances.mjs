/**
 * @file seeder/seed-attendances.mjs
 * @description Seeder khusus koleksi Cloud Firestore `attendances` dengan ID deterministik
 * `${sessionId}_${uid}`, koordinat GeoPoint di dalam radius lab, serta contoh `ON_TIME` dan `LATE`.
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applySeedRecords, parseCliFlags } from './lib/firestoreClient.mjs';
import { buildAttendanceRecords } from './lib/seedFixtures.mjs';

export const seedAttendances = async (flags = parseCliFlags()) =>
  applySeedRecords({
    label: 'attendances',
    records: buildAttendanceRecords(),
    flags,
  });

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedAttendances().catch((error) => {
    console.error('[seed-attendances] Gagal:', error.message || error);
    process.exit(1);
  });
}
