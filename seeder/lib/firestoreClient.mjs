/**
 * @file seeder/lib/firestoreClient.mjs
 * @description Klien REST Cloud Firestore & Identity Toolkit bersama untuk folder `seeder/`.
 * Mendukung autentikasi otomatis via Firebase CLI OAuth token maupun Firestore Emulator,
 * dengan mode idempoten default (skip jika dokumen sudah ada), --dry-run, --overwrite, dan --cleanup.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

/**
 * Helper pembungkus nilai Firestore GeoPoint untuk serialisasi REST API.
 *
 * @param {number} latitude
 * @param {number} longitude
 * @returns {{ __geoPoint: { latitude: number, longitude: number } }}
 */
export const geoPoint = (latitude, longitude) => ({
  __geoPoint: { latitude: Number(latitude), longitude: Number(longitude) },
});

/**
 * Helper pembungkus nilai Firestore Timestamp untuk serialisasi REST API.
 *
 * @param {Date|string} [value=new Date()]
 * @returns {{ __timestamp: string }}
 */
export const timestamp = (value = new Date()) => ({
  __timestamp: value instanceof Date ? value.toISOString() : new Date(value).toISOString(),
});

/**
 * Mem-parsing flag CLI standar yang didukung seluruh skrip seeder.
 *
 * @param {string[]} [argv=process.argv]
 * @returns {{ dryRun: boolean, overwrite: boolean, cleanup: boolean, withAuth: boolean }}
 */
export const parseCliFlags = (argv = process.argv) => ({
  dryRun: argv.includes('--dry-run'),
  overwrite: argv.includes('--overwrite'),
  cleanup: argv.includes('--cleanup'),
  withAuth: argv.includes('--with-auth'),
});

/**
 * Membaca Firebase Project ID dari environment variable atau berkas `.env` proyek.
 *
 * @returns {string}
 */
export const loadProjectId = () => {
  if (process.env.FIREBASE_PROJECT_ID || process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID || process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  }

  const envPath = path.resolve('.env');
  if (fs.existsSync(envPath)) {
    const projectLine = fs
      .readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .find((line) => line.startsWith('EXPO_PUBLIC_FIREBASE_PROJECT_ID='));
    const parsed = projectLine?.split('=').slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
    if (parsed) return parsed;
  }

  return 'ppk-mobile-praktikum';
};

/**
 * Mengembalikan base URL Firestore REST API (otomatis mendeteksi Firestore Emulator jika aktif).
 *
 * @param {string} [projectId=loadProjectId()]
 * @returns {string}
 */
export const getFirestoreBaseUrl = (projectId = loadProjectId()) => {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (emulatorHost) {
    return `http://${emulatorHost}/v1/projects/${projectId}/databases/(default)/documents`;
  }
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
};

/**
 * Mengambil OAuth access token dari Firebase CLI (refresh otomatis jika hampir kedaluwarsa).
 *
 * @returns {string}
 */
export const getFirebaseAccessToken = () => {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return 'owner';
  }

  const configPath = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Konfigurasi Firebase CLI tidak ditemukan. Jalankan `npx firebase-tools login` terlebih dahulu.');
  }

  const readConfig = () => JSON.parse(fs.readFileSync(configPath, 'utf8'));
  let config = readConfig();
  const expiresAt = Number(config?.tokens?.expires_at || 0);

  if (!config?.tokens?.access_token || Date.now() >= expiresAt - 60_000) {
    execSync('npx firebase-tools projects:list --json', { stdio: 'ignore' });
    const debugLog = path.resolve('firebase-debug.log');
    if (fs.existsSync(debugLog)) {
      fs.unlinkSync(debugLog);
    }
    config = readConfig();
  }

  const token = config?.tokens?.access_token;
  if (!token) {
    throw new Error('Firebase CLI access token tidak tersedia. Jalankan `npx firebase-tools login`.');
  }
  return token;
};

/**
 * Mengonversi nilai JavaScript (termasuk geoPoint & timestamp) ke format Firestore REST Value.
 *
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
export const toFirestoreValue = (value) => {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === 'object') {
    if (value.__timestamp) return { timestampValue: value.__timestamp };
    if (value.__geoPoint) {
      return {
        geoPointValue: {
          latitude: value.__geoPoint.latitude,
          longitude: value.__geoPoint.longitude,
        },
      };
    }
    const fields = {};
    for (const [key, val] of Object.entries(value)) {
      fields[key] = toFirestoreValue(val);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
};

export const toFirestoreFields = (obj) => {
  const fields = {};
  for (const [key, val] of Object.entries(obj)) {
    fields[key] = toFirestoreValue(val);
  }
  return fields;
};

const firestoreRequest = async ({ token, baseUrl, docPath, method = 'GET', body = null, ignoreNotFound = false }) => {
  const response = await fetch(`${baseUrl}/${docPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (response.status === 404 && ignoreNotFound) {
    return null;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Firestore ${method} ${docPath} gagal (${response.status}): ${JSON.stringify(data)}`);
  }
  return data;
};

/**
 * Memastikan akun email/password ada di Firebase Authentication (Identity Toolkit API)
 * dan mengembalikan UID-nya. Hanya dipanggil saat flag `--with-auth` aktif.
 *
 * @param {string} token - OAuth access token Firebase CLI
 * @param {{ email: string, password: string, displayName: string, uid?: string }} account
 * @param {string} [projectId=loadProjectId()]
 * @returns {Promise<{ uid: string, created: boolean }>}
 */
export const ensureAuthAccount = async (token, account, projectId = loadProjectId()) => {
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: [account.email] }),
    }
  );
  const lookupData = await lookupRes.json().catch(() => ({}));
  const existing = Array.isArray(lookupData?.users) ? lookupData.users[0] : null;
  if (existing?.localId) {
    return { uid: existing.localId, created: false };
  }

  const createBody = {
    email: account.email,
    password: account.password,
    displayName: account.displayName,
    emailVerified: true,
    ...(account.uid ? { localId: account.uid } : {}),
  };

  const createRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(createBody),
    }
  );
  const createData = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !createData.localId) {
    throw new Error(`Gagal membuat akun Auth ${account.email}: ${JSON.stringify(createData)}`);
  }

  return { uid: createData.localId, created: true };
};

/**
 * Menjalankan operasi seeding atau cleanup untuk sekumpulan dokumen Firestore.
 * Mendukung `--dry-run`, idempotensi default (skip dokumen yang sudah ada), `--overwrite`, dan `--cleanup`.
 *
 * @param {Object} params
 * @param {string} params.label - Nama koleksi/tahap untuk log
 * @param {Array<{ path: string, data: Record<string, unknown> }>} params.records - Daftar path relatif dokumen dan data
 * @param {{ dryRun?: boolean, overwrite?: boolean, cleanup?: boolean }} [params.flags={}]
 * @returns {Promise<{ created: number, overwritten: number, skipped: number, deleted: number, dryRun: boolean }>}
 */
export const applySeedRecords = async ({ label, records = [], flags = {} }) => {
  const { dryRun = false, overwrite = false, cleanup = false } = flags;
  const stats = { created: 0, overwritten: 0, skipped: 0, deleted: 0, dryRun };

  if (dryRun) {
    const modeLabel = cleanup ? 'CLEANUP (DRY-RUN)' : overwrite ? 'OVERWRITE (DRY-RUN)' : 'SEED (DRY-RUN)';
    console.log(`[${modeLabel}] ${label}: ${records.length} dokumen`);
    records.forEach((record) => {
      console.log(`  - ${record.path}`);
    });
    return stats;
  }

  const projectId = loadProjectId();
  const baseUrl = getFirestoreBaseUrl(projectId);
  const token = getFirebaseAccessToken();

  if (cleanup) {
    for (const record of records) {
      const existing = await firestoreRequest({
        token,
        baseUrl,
        docPath: record.path,
        method: 'GET',
        ignoreNotFound: true,
      });
      if (existing) {
        await firestoreRequest({
          token,
          baseUrl,
          docPath: record.path,
          method: 'DELETE',
          ignoreNotFound: true,
        });
        stats.deleted += 1;
      } else {
        stats.skipped += 1;
      }
    }
    console.log(`[CLEANUP] ${label}: dihapus=${stats.deleted}, tidak ditemukan=${stats.skipped}`);
    return stats;
  }

  for (const record of records) {
    const existing = await firestoreRequest({
      token,
      baseUrl,
      docPath: record.path,
      method: 'GET',
      ignoreNotFound: true,
    });

    if (existing && !overwrite) {
      stats.skipped += 1;
      continue;
    }

    await firestoreRequest({
      token,
      baseUrl,
      docPath: record.path,
      method: 'PATCH',
      body: { fields: toFirestoreFields(record.data) },
    });

    if (existing) {
      stats.overwritten += 1;
    } else {
      stats.created += 1;
    }
  }

  console.log(
    `[SEED] ${label}: dibuat=${stats.created}, ditimpa=${stats.overwritten}, dilewati=${stats.skipped}`
  );
  return stats;
};
