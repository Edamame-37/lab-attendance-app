#!/usr/bin/env node
/**
 * @file seeder/seed-weekly-attendances.mjs
 * @description Menjadwalkan sesi pada minggu WIB berjalan dan membuat data simulasi presensi yang konsisten.
 * Default selalu dry-run. Gunakan `--apply` untuk menulis ke Firestore dan `--seed=<nilai>`
 * untuk mengatur hasil acak yang reproducible.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getFirebaseAccessToken,
  getFirestoreBaseUrl,
  loadProjectId,
  toFirestoreFields,
} from './lib/firestoreClient.mjs';
import { generateWeeklyAttendancePlan } from './lib/weeklyAttendanceGenerator.mjs';

const fromFirestoreValue = (value) => {
  if (!value || typeof value !== 'object') return null;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('geoPointValue' in value) return value.geoPointValue;
  if ('arrayValue' in value) return (value.arrayValue?.values || []).map(fromFirestoreValue);
  if ('mapValue' in value) {
    return Object.fromEntries(
      Object.entries(value.mapValue?.fields || {}).map(([key, item]) => [
        key,
        fromFirestoreValue(item),
      ]),
    );
  }
  return null;
};

const fromFirestoreDocument = (document) => ({
  id: document.name.split('/').pop(),
  ...Object.fromEntries(
    Object.entries(document.fields || {}).map(([key, value]) => [key, fromFirestoreValue(value)]),
  ),
});

const listCollection = async (collectionName, { baseUrl, headers }) => {
  const documents = [];
  let pageToken = '';
  do {
    const url = new URL(`${baseUrl}/${collectionName}`);
    url.searchParams.set('pageSize', '300');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new Error(`Gagal membaca ${collectionName} (HTTP ${response.status}).`);
    }
    const body = await response.json();
    documents.push(...(body.documents || []).map(fromFirestoreDocument));
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  return documents;
};

const patchDocumentFields = async (record, { baseUrl, headers }) => {
  const url = new URL(`${baseUrl}/${record.path}`);
  Object.keys(record.data).forEach((fieldName) => {
    url.searchParams.append('updateMask.fieldPaths', fieldName);
  });
  const response = await fetch(url, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestoreFields(record.data) }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gagal memperbarui ${record.path} (HTTP ${response.status}): ${body}`);
  }
};

// Gunakan precondition currentDocument.exists=false agar dokumen presensi/denda yang sudah ada tidak tertimpa.
const createDocument = async (record, { baseUrl, headers }) => {
  const url = new URL(`${baseUrl}/${record.path}`);
  url.searchParams.set('currentDocument.exists', 'false');
  const response = await fetch(url, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestoreFields(record.data) }),
  });
  if (response.status === 409 || response.status === 412) return false;
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gagal membuat ${record.path} (HTTP ${response.status}): ${body}`);
  }
  return true;
};

const parseSeed = (argv) =>
  argv.find((argument) => argument.startsWith('--seed='))?.slice('--seed='.length) ||
  'praktikum-minggu-berjalan';

const printPlanSummary = (plan, mode) => {
  console.log(`\n=== Presensi Mingguan ${mode} ===`);
  console.log(`Minggu WIB : ${plan.week.startDate} s.d. ${plan.week.endDate}`);
  console.log(`Seed       : ${plan.seed}`);
  console.log(`Sesi       : ${plan.sessionUpdates.length} pembaruan jadwal`);
  console.log(`Presensi   : ${plan.attendanceRecords.length} dokumen baru`);
  console.log(`Denda      : ${plan.fineRecords.length} dokumen keterlambatan`);
  console.log('\nRingkasan per praktikan:');
  plan.reports.forEach((report) => {
    const missed = report.missedPracticums.length > 0
      ? report.missedPracticums.join('; ')
      : '-';
    console.log(
      `- ${report.studentName} (${report.studentClass}): ` +
        `sesiSelesai=${report.assignedEndedCount}, tepat=${report.onTimeCount}, ` +
        `terlambat=${report.lateCount}, tidak hadir=${report.absentCount}, ` +
        `dilewati=[${missed}], existing=${report.skippedExistingCount}, ` +
        `izinApproved=${report.skippedApprovedLeaveCount}`,
    );
  });
};

/**
 * Menjalankan pipeline generator presensi mingguan dalam mode dry-run atau apply (`--apply`).
 *
 * @param {string[]} [argv=process.argv]
 * @returns {Promise<Object>}
 */
export const runWeeklyAttendanceSeeder = async (argv = process.argv) => {
  const shouldApply = argv.includes('--apply');
  const projectId = loadProjectId();
  const baseUrl = getFirestoreBaseUrl(projectId);
  const token = getFirebaseAccessToken();
  const headers = { Authorization: `Bearer ${token}` };

  const [sessions, users, labs, attendances, fines, leaveRequests] = await Promise.all([
    listCollection('sessions', { baseUrl, headers }),
    listCollection('users', { baseUrl, headers }),
    listCollection('labs', { baseUrl, headers }),
    listCollection('attendances', { baseUrl, headers }),
    listCollection('fines', { baseUrl, headers }),
    listCollection('leave_requests', { baseUrl, headers }),
  ]);

  const approvedLeaveIds = new Set(
    leaveRequests
      .filter((item) => item.status === 'approved')
      .map((item) => item.id || `${item.sessionId}_${item.studentId}`),
  );

  const plan = generateWeeklyAttendancePlan({
    sessions,
    users,
    labs,
    existingAttendanceIds: new Set(attendances.map((item) => item.id)),
    existingFineIds: new Set(fines.map((item) => item.id)),
    approvedLeaveIds,
    referenceDate: new Date(),
    seed: parseSeed(argv),
  });
  printPlanSummary(plan, shouldApply ? 'APPLY' : 'DRY-RUN');

  if (!shouldApply) {
    console.log('\nTidak ada data yang ditulis. Jalankan dengan --apply setelah hasil ditinjau.');
    return { ...plan, applied: false };
  }

  for (const record of plan.sessionUpdates) {
    await patchDocumentFields(record, { baseUrl, headers });
  }

  let createdAttendances = 0;
  for (const record of plan.attendanceRecords) {
    if (await createDocument(record, { baseUrl, headers })) createdAttendances += 1;
  }

  let createdFines = 0;
  for (const record of plan.fineRecords) {
    if (await createDocument(record, { baseUrl, headers })) createdFines += 1;
  }

  console.log(
    `\n[APPLIED] sesi=${plan.sessionUpdates.length}, presensi=${createdAttendances}, denda=${createdFines}`,
  );
  return { ...plan, applied: true, createdAttendances, createdFines };
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runWeeklyAttendanceSeeder().catch((error) => {
    console.error('[seed-weekly-attendances] Gagal:', error.message || error);
    process.exit(1);
  });
}
