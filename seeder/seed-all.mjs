/**
 * @file seeder/seed-all.mjs
 * @description Orchestrator untuk menjalankan seluruh seeder koleksi Cloud Firestore secara berurutan
 * sesuai relasi dependensi (`users` -> `labs` -> `sessions` -> `attendances` -> `leave_requests`
 * -> `fines` -> `payment_transactions` -> `push_tokens`), atau menghapus seluruh data seed
 * dalam urutan terbalik saat flag `--cleanup` diberikan.
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadProjectId, parseCliFlags } from './lib/firestoreClient.mjs';
import { seedUsers } from './seed-users.mjs';
import { seedLabs } from './seed-labs.mjs';
import { seedSessions } from './seed-sessions.mjs';
import { seedAttendances } from './seed-attendances.mjs';
import { seedLeaveRequests } from './seed-leave-requests.mjs';
import { seedFines } from './seed-fines.mjs';
import { seedPaymentTransactions } from './seed-payment-transactions.mjs';
import { seedPushTokens } from './seed-push-tokens.mjs';

const SEED_PIPELINE = [
  { name: 'users', run: seedUsers },
  { name: 'labs', run: seedLabs },
  { name: 'sessions', run: seedSessions },
  { name: 'attendances', run: seedAttendances },
  { name: 'leave_requests', run: seedLeaveRequests },
  { name: 'fines', run: seedFines },
  { name: 'payment_transactions', run: seedPaymentTransactions },
  { name: 'push_tokens', run: seedPushTokens },
];

export const seedAll = async (flags = parseCliFlags()) => {
  const projectId = loadProjectId();
  const mode = flags.cleanup
    ? flags.dryRun ? 'CLEANUP DRY-RUN' : 'CLEANUP'
    : flags.dryRun
      ? 'DRY-RUN'
      : flags.overwrite
        ? 'OVERWRITE'
        : 'IDEMPOTENT SEED';

  console.log(`=== Firestore Seeder (${mode}) · Project: ${projectId} ===`);

  // Saat cleanup, jalankan urutan terbalik agar koleksi anak dibersihkan terlebih dahulu
  const orderedSteps = flags.cleanup ? [...SEED_PIPELINE].reverse() : SEED_PIPELINE;

  const summary = [];
  for (const step of orderedSteps) {
    const result = await step.run(flags);
    summary.push({ name: step.name, ...result });
  }

  console.log('=== Selesai ===');
  return summary;
};

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedAll().catch((error) => {
    console.error('[seed-all] Gagal:', error.message || error);
    process.exit(1);
  });
}
