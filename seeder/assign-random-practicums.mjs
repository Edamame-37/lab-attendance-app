#!/usr/bin/env node
/**
 * @file seeder/assign-random-practicums.mjs
 * @description Membagikan jadwal praktikum kelas tunggal (`A`, `B`, `C`, `D` — masing-masing 7 matkul)
 * kepada seluruh akun Praktikan dan Asprak di Firestore:
 *
 * 1. Setiap akun Praktikan (termasuk akun dual-role yang memiliki role `praktikan`) otomatis
 *    didaftarkan pada seluruh 7 sesi praktikum sesuai field `kelas` yang terdaftar pada profilnya
 *    (`user.kelas === session.kelas`).
 * 2. Setiap akun Asprak mengampu tepat 1 kelas penuh (7 mata praktikum):
 *    - Kelas `A`: `asisten@praktikum.com` (`Asprak Demo`)
 *    - Kelas `B`: `asisprak@gmail.com` (`Andy`)
 *    - Kelas `C`: `asisten@gmail.com` (`Ana`)
 *    - Kelas `D`: `testasprak@gmail.com` (`Test Asprak`)
 * 3. Dengan flag `--prune-unassigned`, sesi kelas yang tidak terbagi (mis. `E`/`F`) dihapus dari
 *    Firestore agar koleksi `sessions` hanya memuat 28 sesi yang terbagi dan `labs.jadwalMingguan`
 *    ikut tersinkronisasi.
 *
 * Command:
 * - Preview aman: `npm run seed:assign-practicums:dry-run`
 * - Terapkan pembagian: `npm run seed:assign-practicums`
 * - Preview + hapus sesi tak terbagi: `npm run seed:assign-practicums:dry-run:prune`
 * - Terapkan + hapus sesi tak terbagi: `npm run seed:assign-practicums:prune`
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getFirebaseAccessToken,
  getFirestoreBaseUrl,
  loadProjectId,
  parseCliFlags,
  timestamp,
  toFirestoreFields,
} from './lib/firestoreClient.mjs';

// PEMBAGIAN LAB: Hanya kelas A-D yang diproses oleh pembagian otomatis ini.
const ASSIGNABLE_CLASSES = ['A', 'B', 'C', 'D'];

// Pemetaan default Asprak pengampu per kelas agar akun uji utama langsung berpasangan:
// Test Asprak <-> Test Praktikan (Kelas D), Asprak Demo <-> Praktikan Demo & Kelas A, Andy <-> Kelas B, Ana <-> Kelas C
const PREFERRED_ASPRAK_BY_CLASS = {
  A: 'asisten@praktikum.com',
  B: 'asisprak@gmail.com',
  C: 'asisten@gmail.com',
  D: 'testasprak@gmail.com',
};

const fromFirestoreValue = (val) => {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('geoPointValue' in val) return val.geoPointValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const obj = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      obj[k] = fromFirestoreValue(v);
    }
    return obj;
  }
  return null;
};

const fromFirestoreDocument = (doc) => {
  const obj = { id: doc.name.split('/').pop() };
  for (const [key, val] of Object.entries(doc.fields || {})) {
    obj[key] = fromFirestoreValue(val);
  }
  return obj;
};

const listCollectionDocs = async (collectionName, { baseUrl, headers }) => {
  const docs = [];
  let pageToken = '';
  do {
    const url = new URL(`${baseUrl}/${collectionName}`);
    url.searchParams.set('pageSize', '200');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetch(url.toString(), { headers });
    if (!res.ok) {
      throw new Error(`Gagal membaca koleksi ${collectionName} (HTTP ${res.status})`);
    }
    const json = await res.json();
    for (const doc of json.documents || []) {
      docs.push(fromFirestoreDocument(doc));
    }
    pageToken = json.nextPageToken || '';
  } while (pageToken);
  return docs;
};

const patchDocumentFields = async (docPath, fieldsObj, { baseUrl, headers }) => {
  const url = new URL(`${baseUrl}/${docPath}`);
  for (const fieldKey of Object.keys(fieldsObj)) {
    url.searchParams.append('updateMask.fieldPaths', fieldKey);
  }
  const res = await fetch(url.toString(), {
    method: 'PATCH',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(fieldsObj) }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gagal PATCH ${docPath} (HTTP ${res.status}): ${body}`);
  }
};

const deleteDocumentPath = async (docPath, { baseUrl, headers }) => {
  const res = await fetch(`${baseUrl}/${docPath}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok && res.status !== 404) {
    const body = await res.text();
    throw new Error(`Gagal DELETE ${docPath} (HTTP ${res.status}): ${body}`);
  }
};

/**
 * Mengelompokkan akun dari koleksi `users` menjadi aslab, asprak, dan praktikan,
 * lalu memasangkan setiap kelas (`A`, `B`, `C`, `D`) dengan 1 Asprak pengampu
 * serta seluruh Praktikan yang memiliki `user.kelas` cocok dengan kelas tersebut.
 */
export const buildClassBasedAssignments = (users) => {
  // Pisahkan akun berdasarkan role; akun dual-role tetap dapat masuk kelompok praktikan.
  const isAslab = (u) => u.role === 'aslab' || (Array.isArray(u.roles) && u.roles.includes('aslab'));
  const isAsprak = (u) =>
    !isAslab(u) && (u.role === 'asisten' || (Array.isArray(u.roles) && u.roles.includes('asisten')));
  const hasPraktikanRole = (u) =>
    u.role === 'praktikan' || (Array.isArray(u.roles) && u.roles.includes('praktikan'));

  const aslabs = users.filter(isAslab);
  const aspraks = users.filter(isAsprak);
  const praktikans = users.filter(hasPraktikanRole);

  // PEMBAGIAN ASPRAK: Pasangkan tiap kelas A-D ke satu akun Asprak secara eksklusif.
  const usedAsprakIds = new Set();
  const asprakByClass = new Map();

  for (const classCode of ASSIGNABLE_CLASSES) {
    const preferredEmail = PREFERRED_ASPRAK_BY_CLASS[classCode];
    const preferred = aspraks.find(
      (a) => a.email === preferredEmail && !usedAsprakIds.has(a.id)
    );
    if (preferred) {
      asprakByClass.set(classCode, preferred);
      usedAsprakIds.add(preferred.id);
    }
  }

  for (const classCode of ASSIGNABLE_CLASSES) {
    if (asprakByClass.has(classCode)) continue;
    const nextFree = aspraks.find((a) => !usedAsprakIds.has(a.id)) || aspraks[0];
    if (nextFree) {
      asprakByClass.set(classCode, nextFree);
      usedAsprakIds.add(nextFree.id);
    }
  }

  // PEMBAGIAN PRAKTIKAN: Kelompokkan akun berdasarkan `users.kelas` yang dinormalisasi.
  const praktikansByClass = new Map(ASSIGNABLE_CLASSES.map((c) => [c, []]));
  for (const praktikan of praktikans) {
    const cleanClass = String(praktikan.kelas || '')
      .trim()
      .toUpperCase();
    if (!cleanClass) continue;
    if (!praktikansByClass.has(cleanClass)) {
      praktikansByClass.set(cleanClass, []);
    }
    praktikansByClass.get(cleanClass).push(praktikan);
  }

  return { aslabs, aspraks, praktikans, asprakByClass, praktikansByClass };
};

export const runAssignPracticumsByClass = async (argv = process.argv) => {
  // `--dry-run` mencegah write; `--prune-unassigned` menghapus sesi kelas di luar pembagian.
  const flags = parseCliFlags(argv);
  const pruneUnassigned = argv.includes('--prune-unassigned');
  const projectId = loadProjectId();
  const baseUrl = getFirestoreBaseUrl(projectId);
  const token = getFirebaseAccessToken();
  const headers = { Authorization: `Bearer ${token}` };

  console.log(
    `=== Assign Praktikum Sesuai Kelas Profil (${flags.dryRun ? 'DRY-RUN' : 'LIVE'}${pruneUnassigned ? ' + PRUNE' : ''}) · Project: ${projectId} ===`
  );

  const [users, labs, sessions] = await Promise.all([
    listCollectionDocs('users', { baseUrl, headers }),
    listCollectionDocs('labs', { baseUrl, headers }),
    listCollectionDocs('sessions', { baseUrl, headers }),
  ]);

  const { aslabs, asprakByClass, praktikansByClass } = buildClassBasedAssignments(users);
  const nowTs = timestamp(new Date());
  const defaultAslabId =
    aslabs.find((a) => a.email === 'testaslab@gmail.com')?.id || aslabs[0]?.id || '';

  const sessionAssignmentById = new Map();
  const labAspraksMap = new Map(labs.map((l) => [l.id, new Map()]));
  const labStudentsMap = new Map(labs.map((l) => [l.id, new Map()]));
  const labAssignedScheduleMap = new Map(labs.map((l) => [l.id, []]));
  const userAssignedLabsMap = new Map();

  const registerUserLab = (uid, labId) => {
    if (!uid || !labId) return;
    if (!userAssignedLabsMap.has(uid)) userAssignedLabsMap.set(uid, new Set());
    userAssignedLabsMap.get(uid).add(labId);
  };

  // PEMBAGIAN INTI: Setiap kelas memperoleh Asprak dan seluruh praktikan dengan kelas yang sama.
  for (const classCode of ASSIGNABLE_CLASSES) {
    const asprak = asprakByClass.get(classCode);
    const classPraktikans = praktikansByClass.get(classCode) || [];
    const classSessions = sessions.filter(
      (s) => String(s.kelas || '').trim().toUpperCase() === classCode
    );

    if (!asprak || classSessions.length === 0) continue;

    const pesertaList = classPraktikans.map((p) => ({
      uid: p.id,
      nama: p.nama || 'Praktikan',
      nomorInduk: p.nomorInduk || '-',
      kelas: String(p.kelas || classCode).trim().toUpperCase(),
      email: p.email || '',
    }));
    const pesertaIds = pesertaList.map((p) => p.uid);

    console.log(
      `\n[Kelas ${classCode}] Asprak: ${asprak.nama} <${asprak.email}> (${classSessions.length} sesi)`
    );
    console.log(
      `  Praktikan terdaftar kelas ${classCode}: ${
        classPraktikans.map((p) => `${p.nama} <${p.email}>`).join(', ') || '(belum ada)'
      }`
    );

    for (const sesi of classSessions) {
      sessionAssignmentById.set(sesi.id, {
        asistenId: asprak.id,
        namaAsisten: asprak.nama || 'Asisten Praktikum',
        daftarPeserta: pesertaList,
        daftarPesertaIds: pesertaIds,
      });

      console.log(
        `    - ${String(sesi.kodeMataKuliah || '').padEnd(8)} | ${sesi.namaPraktikum} ${sesi.kelas} | ${sesi.hari} ${sesi.jamMulai}-${sesi.jamSelesai} | ${sesi.ruangLab} (${sesi.id})`
      );

      if (sesi.labId && labAspraksMap.has(sesi.labId)) {
        labAssignedScheduleMap.get(sesi.labId).push({
          pertemuanSlot: labAssignedScheduleMap.get(sesi.labId).length + 1,
          hari: sesi.hari || '-',
          jamMulai: sesi.jamMulai || '08:00',
          jamSelesai: sesi.jamSelesai || '10:00',
          mataKuliah: sesi.namaPraktikum || '',
          kelas: sesi.kelas || classCode,
        });
        labAspraksMap.get(sesi.labId).set(asprak.id, {
          uid: asprak.id,
          nama: asprak.nama || 'Asisten Praktikum',
          nomorInduk: asprak.nomorInduk || '-',
          email: asprak.email || '',
        });
        registerUserLab(asprak.id, sesi.labId);
        for (const p of pesertaList) {
          labStudentsMap.get(sesi.labId).set(p.uid, p);
          registerUserLab(p.uid, sesi.labId);
        }
      }
    }
  }

  const allLabIds = labs.map((l) => l.id).sort();
  for (const aslab of aslabs) {
    userAssignedLabsMap.set(aslab.id, new Set(allLabIds));
  }

  if (flags.dryRun) {
    console.log(
      `\n[DRY-RUN] Akan memperbarui ${sessionAssignmentById.size} sesi terbagi, ${
        pruneUnassigned ? 'menghapus' : 'mengosongkan'
      } ${sessions.length - sessionAssignmentById.size} sesi lainnya, dan memperbarui ${labs.length} lab.`
    );
    return;
  }

  // OUTPUT 1 — sessions: simpan Asprak pemilik serta daftar peserta eksplisit per kelas.
  let assignedCount = 0;
  let prunedCount = 0;
  let clearedCount = 0;
  for (const sesi of sessions) {
    const assignment = sessionAssignmentById.get(sesi.id);
    if (assignment) {
      await patchDocumentFields(
        `sessions/${sesi.id}`,
        {
          asistenId: assignment.asistenId,
          namaAsisten: assignment.namaAsisten,
          daftarPeserta: assignment.daftarPeserta,
          daftarPesertaIds: assignment.daftarPesertaIds,
          updatedAt: nowTs,
        },
        { baseUrl, headers }
      );
      assignedCount += 1;
    } else if (pruneUnassigned) {
      await deleteDocumentPath(`sessions/${sesi.id}`, { baseUrl, headers });
      prunedCount += 1;
    } else {
      await patchDocumentFields(
        `sessions/${sesi.id}`,
        {
          asistenId: '',
          namaAsisten: 'Belum Ditugaskan',
          daftarPeserta: [],
          daftarPesertaIds: [],
          updatedAt: nowTs,
        },
        { baseUrl, headers }
      );
      clearedCount += 1;
    }
  }
  console.log(
    `\n[SESSIONS] Diperbarui: ${assignedCount} ter-assign, ${prunedCount} dihapus (unassigned), ${clearedCount} tetap kosong`
  );

  // OUTPUT 2 — labs: sinkronkan asprakMembers/asprakIds dan studentMembers/studentIds.
  for (const lab of labs) {
    const asprakMembers = Array.from(labAspraksMap.get(lab.id)?.values() || []);
    const studentMembers = Array.from(labStudentsMap.get(lab.id)?.values() || []);
    const assignedSchedule = labAssignedScheduleMap.get(lab.id) || [];
    await patchDocumentFields(
      `labs/${lab.id}`,
      {
        aslabId: defaultAslabId,
        asprakIds: asprakMembers.map((m) => m.uid),
        asprakMembers,
        studentIds: studentMembers.map((m) => m.uid),
        studentMembers,
        ...(pruneUnassigned
          ? {
              pertemuanPerMinggu: Math.max(1, assignedSchedule.length),
              jadwalMingguan: assignedSchedule,
            }
          : {}),
        updatedAt: nowTs,
        updatedBy: defaultAslabId || 'system-seeder',
      },
      { baseUrl, headers }
    );
  }
  console.log(`[LABS] Diperbarui: ${labs.length} laboratorium`);

  // OUTPUT 3 — users: sinkronkan assignedLabIds agar profil mengetahui seluruh lab terkait.
  for (const userDoc of users) {
    const labSet = userAssignedLabsMap.get(userDoc.id) || new Set();
    await patchDocumentFields(
      `users/${userDoc.id}`,
      {
        assignedLabIds: Array.from(labSet).sort(),
        updatedAt: nowTs,
      },
      { baseUrl, headers }
    );
  }
  console.log(`[USERS] Diperbarui assignedLabIds pada ${users.length} akun`);
  console.log('=== Selesai ===');
};

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runAssignPracticumsByClass().catch((error) => {
    console.error('[assign-random-practicums] Gagal:', error.message || error);
    process.exit(1);
  });
}
