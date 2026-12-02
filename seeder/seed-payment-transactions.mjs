/**
 * @file seeder/seed-payment-transactions.mjs
 * @description Seeder khusus koleksi Cloud Firestore `payment_transactions`
 * yang menyimpan riwayat invoice Xendit Test Mode (`PENDING`, `PAID`, `EXPIRED`).
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applySeedRecords, parseCliFlags } from './lib/firestoreClient.mjs';
import { buildPaymentTransactionRecords } from './lib/seedFixtures.mjs';

export const seedPaymentTransactions = async (flags = parseCliFlags()) =>
  applySeedRecords({
    label: 'payment_transactions',
    records: buildPaymentTransactionRecords(),
    flags,
  });

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedPaymentTransactions().catch((error) => {
    console.error('[seed-payment-transactions] Gagal:', error.message || error);
    process.exit(1);
  });
}
