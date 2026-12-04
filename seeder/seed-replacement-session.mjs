#!/usr/bin/env node
/**
 * @file seeder/seed-replacement-session.mjs
 * @description Melakukan seeding sesi "Praktikum Pengganti" (1 s.d. 6) pada Lab D (FSM UNDIP)
 * dengan jadwal Jumat 17:00–20:00 WIB dan memberikan akses (grant) kepada seluruh
 * akun Asprak dan seluruh akun Praktikan aktif di Firestore.
 * Default selalu dry-run; gunakan `--apply` untuk menulis ke Firestore.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  geoPoint,
  getFirebaseAccessToken,
  getFirestoreBaseUrl,
  loadProjectId,
  timestamp,
  toFirestoreFields,
} from './lib/firestoreClient.mjs';
import { buildSessionScheduleForWeek, getWibWeekRange } from './lib/weeklyAttendanceGenerator.mjs';

const TARGET_LAB_ID = 'lab-d';
const FSM_UNDIP_COORDS = { latitude: -7.0571746, longitude: 110.443818 };

// Daftar sesi pengganti (1 sudah ada, 2..6 ditambahkan) dengan kodeMataKuliah unik
// agar tidak tergabung oleh deduplicateOneSessionPerPracticum pada tampilan UI.
export const REPLACEMENT_SESSION_SPECS = [
  {
    id: 'sesi-praktikum-pengganti-jumat',
    kodeMataKuliah: 'PENGGANTI',
    namaPraktikum: 'Praktikum Pengganti',
  },
  ...[2, 3, 4, 5, 6].map((number) => ({
    id: `sesi-praktikum-pengganti-${number}-jumat`,
    kodeMataKuliah: `PENGGANTI${number}`,
    namaPraktikum: `Praktikum Pengganti ${number}`,
  })),
];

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

const getDocumentOrNull = async (docPath, { baseUrl, headers }) => {
  const response = await fetch(`${baseUrl}/${docPath}`, { headers });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Gagal membaca ${docPath} (HTTP ${response.status}).`);
  }
  return fromFirestoreDocument(await response.json());
};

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

const patchDocumentFields = async (docPath, data, { baseUrl, headers }) => {
  const url = new URL(`${baseUrl}/${docPath}`);
  Object.keys(data).forEach((fieldName) => {
    url.searchParams.append('updateMask.fieldPaths', fieldName);
  });
  const response = await fetch(url, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gagal memperbarui ${docPath} (HTTP ${response.status}): ${body}`);
  }
};

const putDocument = async (docPath, data, { baseUrl, headers }) => {
  const response = await fetch(`${baseUrl}/${docPath}`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gagal menulis ${docPath} (HTTP ${response.status}): ${body}`);
  }
};

const getUserRoles = (user) => {
  const list = Array.isArray(user?.roles) ? user.roles : [];
  if (list.length > 0) return list;
  return user?.role ? [user.role] : [];
};

const isActiveUser = (user) => user?.accountStatus !== 'suspended';

const toMemberEntry = (user, includeClass = false) => ({
  uid: user.id,
  nama: user.nama || 'Pengguna',
  nomorInduk: user.nomorInduk || '-',
  ...(includeClass ? { kelas: user.kelas || '-' } : {}),
  email: user.email || '',
});

const mergeMembersByUid = (existing = [], additions = []) => {
  const merged = new Map();
  existing.forEach((item) => {
    const uid = String(item?.uid || '').trim();
    if (uid) merged.set(uid, item);
  });
  additions.forEach((item) => {
    const uid = String(item?.uid || '').trim();
    if (uid) merged.set(uid, item);
  });
  return [...merged.values()];
};

/**
 * Membangun payload satu dokumen sesi Praktikum Pengganti yang seragam dengan Lab D.
 *
 * @param {Object} params
 * @returns {Object}
 */
const buildReplacementSessionPayload = ({
  spec,
  labD,
  schedule,
  pesertaList,
  pesertaIds,
  existingSession,
  nowTs,
}) => ({
  kodeMataKuliah: spec.kodeMataKuliah,
  namaPraktikum: spec.namaPraktikum,
  topikMateri: `Sesi ${spec.namaPraktikum} — FSM UNDIP`,
  classId: '',
  kelas: 'Semua Kelas',
  labId: TARGET_LAB_ID,
  ruangLab: labD.name || 'Lab D',
  hari: 'Jumat',
  jamMulai: '17:00',
  jamSelesai: '20:00',
  namaAsisten: 'Seluruh Asprak',
  // Kosongkan asistenId agar diperlakukan sebagai sesi bersama yang dapat dikelola seluruh Asprak pada Lab D.
  asistenId: '',
  status: 'open',
  statusSesi: 'DIBUKA',
  catatanPembuka: `${spec.namaPraktikum} — Lokasi FSM UNDIP (Lab D)`,
  waktuBuka: timestamp(schedule.startMs),
  waktuTutup: null,
  daftarPeserta: pesertaList,
  daftarPesertaIds: pesertaIds,
  gracePeriodMinutes: Number(labD.gracePeriodMinutes ?? 15),
  lateFineAmount: Number(labD.lateFineAmount ?? 10_000),
  pertemuanKe: 1,
  mingguKe: 1,
  pertemuanPerMinggu: 1,
  totalPertemuan: 1,
  tanggalPraktikum: schedule.date,
  jadwalMulaiAt: timestamp(schedule.startMs),
  jadwalSelesaiAt: timestamp(schedule.endMs),
  autoClosedAt: null,
  createdAt: existingSession?.createdAt ? timestamp(existingSession.createdAt) : nowTs,
  updatedAt: nowTs,
});

/**
 * Menyusun rencana update Lab D, seluruh sesi Praktikum Pengganti, dan sinkronisasi `assignedLabIds`.
 *
 * @param {Object} params
 * @returns {Object}
 */
export const buildReplacementSeedPlan = ({
  users = [],
  labD,
  existingSessionsById = new Map(),
  sessionSpecs = REPLACEMENT_SESSION_SPECS,
  referenceDate = new Date(),
} = {}) => {
  if (!labD) {
    throw new Error(`Dokumen labs/${TARGET_LAB_ID} tidak ditemukan di Firestore.`);
  }

  const nowMs = new Date(referenceDate).getTime();
  const nowTs = timestamp(nowMs);
  const week = getWibWeekRange(referenceDate);
  const schedule = buildSessionScheduleForWeek(
    { hari: 'Jumat', jamMulai: '17:00', jamSelesai: '20:00' },
    week.startMs,
  );

  const activeUsers = users.filter(isActiveUser);
  const aspraks = activeUsers.filter((u) => getUserRoles(u).includes('asisten'));
  const praktikans = activeUsers.filter((u) => getUserRoles(u).includes('praktikan'));
  const aslabs = activeUsers.filter((u) => getUserRoles(u).includes('aslab'));

  const asprakMembers = mergeMembersByUid(
    Array.isArray(labD.asprakMembers) ? labD.asprakMembers : [],
    aspraks.map((u) => toMemberEntry(u, false)),
  );
  const asprakIds = asprakMembers.map((m) => m.uid);

  const studentMembers = mergeMembersByUid(
    Array.isArray(labD.studentMembers) ? labD.studentMembers : [],
    praktikans.map((u) => toMemberEntry(u, true)),
  );
  const studentIds = studentMembers.map((m) => m.uid);

  const jadwalMingguan = Array.isArray(labD.jadwalMingguan) ? [...labD.jadwalMingguan] : [];
  for (const spec of sessionSpecs) {
    const hasSlot = jadwalMingguan.some(
      (slot) =>
        slot?.hari === 'Jumat' &&
        slot?.jamMulai === '17:00' &&
        slot?.jamSelesai === '20:00' &&
        slot?.mataKuliah === spec.namaPraktikum,
    );
    if (!hasSlot) {
      jadwalMingguan.push({
        pertemuanSlot: jadwalMingguan.length + 1,
        hari: 'Jumat',
        jamMulai: '17:00',
        jamSelesai: '20:00',
        mataKuliah: spec.namaPraktikum,
        kelas: 'Semua Kelas',
      });
    }
  }

  const actorAslabId = labD.aslabId || aslabs[0]?.id || 'system-seeder';
  const labCoords =
    Number.isFinite(Number(labD?.location?.latitude)) &&
    Number.isFinite(Number(labD?.location?.longitude))
      ? labD.location
      : FSM_UNDIP_COORDS;

  const labUpdate = {
    location: geoPoint(labCoords.latitude, labCoords.longitude),
    isActive: true,
    asprakIds,
    asprakMembers,
    studentIds,
    studentMembers,
    pertemuanPerMinggu: Math.max(1, jadwalMingguan.length),
    jadwalMingguan,
    updatedAt: nowTs,
    updatedBy: actorAslabId,
  };

  const pesertaList = praktikans.map((u) => toMemberEntry(u, true));
  const pesertaIds = pesertaList.map((p) => p.uid);

  const sessions = sessionSpecs.map((spec) => ({
    id: spec.id,
    path: `sessions/${spec.id}`,
    isExisting: existingSessionsById.has(spec.id),
    data: buildReplacementSessionPayload({
      spec,
      labD,
      schedule,
      pesertaList,
      pesertaIds,
      existingSession: existingSessionsById.get(spec.id) || null,
      nowTs,
    }),
  }));

  const grantedUserIds = new Set([
    ...aspraks.map((u) => u.id),
    ...praktikans.map((u) => u.id),
    ...aslabs.map((u) => u.id),
  ]);

  const userUpdates = activeUsers
    .filter((u) => grantedUserIds.has(u.id))
    .map((u) => {
      const currentLabs = Array.isArray(u.assignedLabIds) ? u.assignedLabIds : [];
      if (currentLabs.includes(TARGET_LAB_ID)) return null;
      return {
        id: u.id,
        nama: u.nama || u.email || u.id,
        path: `users/${u.id}`,
        data: {
          assignedLabIds: [...new Set([...currentLabs, TARGET_LAB_ID])].sort(),
          updatedAt: nowTs,
        },
      };
    })
    .filter(Boolean);

  return {
    labId: TARGET_LAB_ID,
    schedule,
    aspraks,
    praktikans,
    labUpdate,
    sessions,
    userUpdates,
  };
};

/**
 * Menjalankan seeding sesi Praktikum Pengganti (default dry-run, `--apply` untuk menulis ke Firestore).
 *
 * @param {string[]} [argv=process.argv]
 */
export const runReplacementSessionSeeder = async (argv = process.argv) => {
  const shouldApply = argv.includes('--apply');
  const projectId = loadProjectId();
  const baseUrl = getFirestoreBaseUrl(projectId);
  const token = getFirebaseAccessToken();
  const headers = { Authorization: `Bearer ${token}` };

  const [users, labD, ...existingSessions] = await Promise.all([
    listCollection('users', { baseUrl, headers }),
    getDocumentOrNull(`labs/${TARGET_LAB_ID}`, { baseUrl, headers }),
    ...REPLACEMENT_SESSION_SPECS.map((spec) =>
      getDocumentOrNull(`sessions/${spec.id}`, { baseUrl, headers }),
    ),
  ]);

  const existingSessionsById = new Map();
  existingSessions.forEach((doc) => {
    if (doc?.id) existingSessionsById.set(doc.id, doc);
  });

  const plan = buildReplacementSeedPlan({
    users,
    labD,
    existingSessionsById,
    referenceDate: new Date(),
  });

  console.log(`\n=== Praktikum Pengganti ${shouldApply ? 'APPLY' : 'DRY-RUN'} ===`);
  console.log(`Project    : ${projectId}`);
  console.log(`Lab        : labs/${plan.labId} (${plan.sessions[0]?.data.ruangLab || 'Lab D'})`);
  console.log(
    `Jadwal     : Jumat ${plan.schedule.date}, 17:00-20:00 WIB (DIBUKA)`,
  );
  console.log(
    `Lokasi     : (${plan.labUpdate.location.__geoPoint.latitude}, ${plan.labUpdate.location.__geoPoint.longitude})`,
  );
  console.log(`Asprak     : ${plan.aspraks.map((u) => u.nama || u.email).join(', ')} (${plan.aspraks.length} akun)`);
  console.log(
    `Praktikan  : ${plan.praktikans.map((u) => `${u.nama} (${u.kelas || '-'})`).join(', ')} (${plan.praktikans.length} akun)`,
  );
  console.log(`User Labs  : ${plan.userUpdates.length} akun akan ditambah '${TARGET_LAB_ID}' pada assignedLabIds`);
  console.log(`Sesi (${plan.sessions.length}) :`);
  plan.sessions.forEach((session) => {
    console.log(
      `- ${session.path} | ${session.data.kodeMataKuliah} | ${session.data.namaPraktikum} (${session.isExisting ? 'update' : 'create'})`,
    );
  });

  if (!shouldApply) {
    console.log('\nTidak ada data yang ditulis. Jalankan dengan --apply setelah hasil ditinjau.');
    return { ...plan, applied: false };
  }

  await patchDocumentFields(`labs/${plan.labId}`, plan.labUpdate, { baseUrl, headers });
  for (const session of plan.sessions) {
    await putDocument(session.path, session.data, { baseUrl, headers });
  }
  for (const userUpdate of plan.userUpdates) {
    await patchDocumentFields(userUpdate.path, userUpdate.data, { baseUrl, headers });
  }

  console.log(
    `\n[APPLIED] labs/${plan.labId} diperbarui, ${plan.sessions.length} sesi pengganti ditulis, ${plan.userUpdates.length} akun disinkronkan.`,
  );
  return { ...plan, applied: true };
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runReplacementSessionSeeder().catch((error) => {
    console.error('[seed-replacement-session] Gagal:', error.message || error);
    process.exit(1);
  });
}
