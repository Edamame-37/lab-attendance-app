/**
 * @file seeder/seed-leave-requests.mjs
 * @description Seeder khusus koleksi Cloud Firestore `leave_requests` dengan ID deterministik
 * `${sessionId}_${uid}`, metadata klasifikasi AI EDOM, serta variasi status `pending`, `approved`, dan `rejected`.
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applySeedRecords, parseCliFlags } from './lib/firestoreClient.mjs';
import { buildLeaveRequestRecords } from './lib/seedFixtures.mjs';

export const seedLeaveRequests = async (flags = parseCliFlags()) =>
  applySeedRecords({
    label: 'leave_requests',
    records: buildLeaveRequestRecords(),
    flags,
  });

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedLeaveRequests().catch((error) => {
    console.error('[seed-leave-requests] Gagal:', error.message || error);
    process.exit(1);
  });
}
