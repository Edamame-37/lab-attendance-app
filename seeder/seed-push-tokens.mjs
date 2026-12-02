/**
 * @file seeder/seed-push-tokens.mjs
 * @description Seeder khusus koleksi token perangkat (`users/{uid}/push_tokens` dan `device_push_tokens`)
 * sesuai format valid `ExponentPushToken[...]` pada `firestore.rules`.
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applySeedRecords, parseCliFlags } from './lib/firestoreClient.mjs';
import { buildPushTokenRecords } from './lib/seedFixtures.mjs';

export const seedPushTokens = async (flags = parseCliFlags()) =>
  applySeedRecords({
    label: 'push_tokens & device_push_tokens',
    records: buildPushTokenRecords(),
    flags,
  });

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedPushTokens().catch((error) => {
    console.error('[seed-push-tokens] Gagal:', error.message || error);
    process.exit(1);
  });
}
