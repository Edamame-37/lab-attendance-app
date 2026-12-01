/**
 * @file seeder/seed-labs.mjs
 * @description Seeder khusus koleksi Cloud Firestore `labs` (lokasi GeoPoint UNDIP,
 * radius presensi, grace period, nominal denda, serta anggota Aslab/Asprak/Praktikan).
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applySeedRecords, parseCliFlags } from './lib/firestoreClient.mjs';
import { buildLabRecords } from './lib/seedFixtures.mjs';

export const seedLabs = async (flags = parseCliFlags()) =>
  applySeedRecords({
    label: 'labs',
    records: buildLabRecords(),
    flags,
  });

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  seedLabs().catch((error) => {
    console.error('[seed-labs] Gagal:', error.message || error);
    process.exit(1);
  });
}
