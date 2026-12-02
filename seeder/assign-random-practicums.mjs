#!/usr/bin/env node
/**
 * @file seeder/assign-random-practicums.mjs
 * @description Membagikan 7 praktikum (1 kelas acak dari setiap 7 mata kuliah praktikum FSM,
 * bebas bentrok jadwal) secara berpasangan kepada seluruh akun Praktikan dan Asprak di Firestore.
 *
 * Jaminan aturan pembagian:
 * 1. Setiap akun Praktikan dan setiap akun Asprak mendapatkan tepat 7 sesi — 1 kelas untuk setiap
 *    mata kuliah praktikum (Dasar Pemrograman, Dasar Sistem, Struktur Data, Basis Data,
 *    Sistem Operasi, Pengembangan Platform Khusus, dan Pembelajaran Mesin).
 * 2. Tidak ada bentrok hari & jam di dalam 1 paket 7 praktikum.
 * 3. Setiap susunan 7 praktikan memiliki minimal 1 akun Asprak dengan susunan 7 kelas yang PERSIS SAMA.
 * 4. Memperbarui `sessions` (`asistenId`, `namaAsisten`, `daftarPeserta`, `daftarPesertaIds`),
 *    `labs` (`aslabId`, `asprakIds`, `asprakMembers`, `studentIds`, `studentMembers`),
 *    serta `users` (`assignedLabIds`) melalui Firestore REST PATCH dengan `updateMask`.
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

const REQUIRED_COURSE_CODES = [
  'DASPRO',
  'DASSIS',
  'STRUKDAT',
  'BASDAT',
  'SISOP',
  'PPK',
  'ML',
];

/**
 * PRNG deterministik (Mulberry32) agar proses pengacakan dapat diulang dengan `--seed <angka>`
 * sekaligus acak penuh bila tanpa flag `--seed`.
 */
const createPrng = (seedValue) => {
  let state = seedValue >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffleWith = (items, rng) => {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

/**
 * Mengonversi nilai REST Firestore sederhana (string, integer, array, map) menjadi nilai JS biasa.
 */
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

/**
 * Mencari `bundleCount` paket acak saling lepas (disjoint), di mana setiap paket memuat tepat
 * 1 sesi dari masing-masing 7 mata kuliah praktikum dan tidak memiliki bentrok `(hari, jamMulai)`.
 */
export const generateDisjointRandomBundles = (sessions, bundleCount, seedValue = Date.now()) => {
  const rng = createPrng(seedValue);
  const byCourse = new Map();
  for (const code of REQUIRED_COURSE_CODES) {
    const courseSessions = sessions.filter((s) => s.kodeMataKuliah === code);
    if (courseSessions.length < bundleCount) {
      throw new Error(
        `Mata kuliah ${code} hanya memiliki ${courseSessions.length} kelas, kurang dari ${bundleCount} paket.`
      );
    }
    byCourse.set(code, courseSessions);
  }

  // Coba beberapa kali pengacakan hingga menemukan solusi bersih tanpa bentrok
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const usedSessionIds = new Set();
    const bundles = [];
    let allSuccess = true;

    for (let b = 0; b < bundleCount; b += 1) {
      const picked = [];
      const usedTimeSlots = new Set();

      const backtrack = (courseIdx) => {
        if (courseIdx === REQUIRED_COURSE_CODES.length) return true;
        const code = REQUIRED_COURSE_CODES[courseIdx];
        const candidates = shuffleWith(
          byCourse.get(code).filter((s) => !usedSessionIds.has(s.id)),
          rng
        );

        for (const candidate of candidates) {
          const slotKey = `${candidate.hari}|${candidate.jamMulai}`;
          if (usedTimeSlots.has(slotKey)) continue;

          picked.push(candidate);
          usedTimeSlots.add(slotKey);
          if (backtrack(courseIdx + 1)) return true;
          picked.pop();
          usedTimeSlots.delete(slotKey);
        }
        return false;
      };

      if (!backtrack(0)) {
        allSuccess = false;
        break;
      }

      picked.forEach((s) => usedSessionIds.add(s.id));
      bundles.push(picked);
    }

    if (allSuccess) {
      return bundles;
    }
  }

  throw new Error('Tidak dapat menemukan kombinasi paket 7 praktikum bebas bentrok.');
};

/**
 * Mengelompokkan akun dari koleksi `users` menjadi aslab, asprak, dan praktikan,
 * lalu memasangkan setiap praktikan ke salah satu paket milik Asprak sehingga
 * setiap susunan praktikan dijamin memiliki minimal 1 asprak dengan susunan persis sama.
 */
export const classifyAndPairAccounts = (users) => {
  const isAslab = (u) => u.role === 'aslab' || (Array.isArray(u.roles) && u.roles.includes('aslab'));
  const isAsprak = (u) =>
    !isAslab(u) && (u.role === 'asisten' || (Array.isArray(u.roles) && u.roles.includes('asisten')));
  // Sertakan seluruh akun yang memiliki role `praktikan` (termasuk akun dual-role Aslab/Asprak+Praktikan)
  // agar saat berpindah ke peran `praktikan` mereka juga mendapat tepat 1 paket (7 kelas berbeda)
  const hasPraktikanRole = (u) =>
    u.role === 'praktikan' || (Array.isArray(u.roles) && u.roles.includes('praktikan'));

  const aslabs = users.filter(isAslab);
  const aspraks = users.filter(isAsprak);
  const praktikans = users.filter(hasPraktikanRole);

  // Prioritaskan urutan pasangan demo utama (testasprak↔testpraktikan, asisten@praktikum↔praktikan@praktikum)
  const asprakOrder = [
    'testasprak@gmail.com',
    'asisten@praktikum.com',
    'asisten@gmail.com',
    'asisprak@gmail.com',
  ];
  aspraks.sort((a, b) => {
    const idxA = asprakOrder.indexOf(a.email || '');
    const idxB = asprakOrder.indexOf(b.email || '');
    return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
  });

  const preferredPairByPraktikanEmail = {
    'testpraktikan@gmail.com': 'testasprak@gmail.com',
    'aslab@praktikum.com': 'testasprak@gmail.com',
    'praktikan@praktikum.com': 'asisten@praktikum.com',
    'asisten@praktikum.com': 'asisten@praktikum.com',
    'asisprak@gmail.com': 'asisprak@gmail.com',
  };

  const groups = aspraks.map((asprak, index) => ({
    bundleIndex: index + 1,
    asprak,
    praktikans: [],
  }));

  // 1. Pasangkan praktikan prioritas terlebih dahulu
  const assignedPraktikanUids = new Set();
  for (const praktikan of praktikans) {
    const preferredAsprakEmail = preferredPairByPraktikanEmail[praktikan.email || ''];
    if (!preferredAsprakEmail) continue;
    const targetGroup = groups.find((g) => g.asprak.email === preferredAsprakEmail);
    if (targetGroup) {
      targetGroup.praktikans.push(praktikan);
      assignedPraktikanUids.add(praktikan.id);
    }
  }

  // 2. Distribusikan sisa praktikan secara merata ke paket yang paling sedikit anggotanya
  for (const praktikan of praktikans) {
    if (assignedPraktikanUids.has(praktikan.id)) continue;
    const targetGroup = [...groups].sort((a, b) => a.praktikans.length - b.praktikans.length)[0];
    if (targetGroup) {
      targetGroup.praktikans.push(praktikan);
      assignedPraktikanUids.add(praktikan.id);
    }
  }

  return { aslabs, aspraks, praktikans, groups };
};

const parseSeedArg = (argv) => {
  const idx = argv.indexOf('--seed');
  if (idx !== -1 && argv[idx + 1]) {
    const parsed = Number(argv[idx + 1]);
    if (Number.isFinite(parsed)) return Math.floor(parsed);
  }
  return Date.now() & 0xffffffff;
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

export const runAssignRandomPracticums = async (argv = process.argv) => {
  const flags = parseCliFlags(argv);
  const pruneUnassigned = argv.includes('--prune-unassigned');
  const seedValue = parseSeedArg(argv);
  const projectId = loadProjectId();
  const baseUrl = getFirestoreBaseUrl(projectId);
  const token = getFirebaseAccessToken();
  const headers = { Authorization: `Bearer ${token}` };

  console.log(
    `=== Assign Random 7 Praktikum (${flags.dryRun ? 'DRY-RUN' : 'LIVE'}${pruneUnassigned ? ' + PRUNE' : ''}) · Project: ${projectId} · Seed: ${seedValue} ===`
  );

  const [users, labs, sessions] = await Promise.all([
    listCollectionDocs('users', { baseUrl, headers }),
    listCollectionDocs('labs', { baseUrl, headers }),
    listCollectionDocs('sessions', { baseUrl, headers }),
  ]);

  const { aslabs, groups } = classifyAndPairAccounts(users);
  if (groups.length === 0) {
    throw new Error('Tidak ditemukan akun Asprak pada koleksi users.');
  }

  const bundles = generateDisjointRandomBundles(sessions, groups.length, seedValue);
  const nowTs = timestamp(new Date());
  const defaultAslabId =
    aslabs.find((a) => a.email === 'testaslab@gmail.com')?.id || aslabs[0]?.id || '';

  // Map pembagian sesi & lab
  const sessionAssignmentById = new Map();
  const labAspraksMap = new Map(labs.map((l) => [l.id, new Map()]));
  const labStudentsMap = new Map(labs.map((l) => [l.id, new Map()]));
  const labAssignedScheduleMap = new Map(labs.map((l) => [l.id, []]));
  const userAssignedLabsMap = new Map();

  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i];
    const bundleSessions = bundles[i];
    group.sessions = bundleSessions;

    const pesertaList = group.praktikans.map((p) => ({
      uid: p.id,
      nama: p.nama || 'Praktikan',
      nomorInduk: p.nomorInduk || '-',
      kelas: p.kelas || '-',
      email: p.email || '',
    }));
    const pesertaIds = pesertaList.map((p) => p.uid);

    const asprakLabSet = new Set();
    for (const sesi of bundleSessions) {
      sessionAssignmentById.set(sesi.id, {
        asistenId: group.asprak.id,
        namaAsisten: group.asprak.nama || 'Asisten Praktikum',
        daftarPeserta: pesertaList,
        daftarPesertaIds: pesertaIds,
      });

      if (sesi.labId && labAspraksMap.has(sesi.labId)) {
        asprakLabSet.add(sesi.labId);
        labAssignedScheduleMap.get(sesi.labId).push({
          pertemuanSlot: labAssignedScheduleMap.get(sesi.labId).length + 1,
          hari: sesi.hari || '-',
          jamMulai: sesi.jamMulai || '08:00',
          jamSelesai: sesi.jamSelesai || '10:00',
          mataKuliah: sesi.namaPraktikum || '',
          kelas: sesi.kelas || '',
        });
        labAspraksMap.get(sesi.labId).set(group.asprak.id, {
          uid: group.asprak.id,
          nama: group.asprak.nama || 'Asisten Praktikum',
          nomorInduk: group.asprak.nomorInduk || '-',
          email: group.asprak.email || '',
        });
        for (const p of pesertaList) {
          labStudentsMap.get(sesi.labId).set(p.uid, p);
        }
      }
    }

    const labIdsList = Array.from(asprakLabSet).sort();
    userAssignedLabsMap.set(group.asprak.id, labIdsList);
    for (const p of group.praktikans) {
      userAssignedLabsMap.set(p.id, labIdsList);
    }
  }

  const allLabIds = labs.map((l) => l.id).sort();
  for (const aslab of aslabs) {
    userAssignedLabsMap.set(aslab.id, allLabIds);
  }

  // Cetak ringkasan pembagian lengkap untuk verifikasi visual
  for (const group of groups) {
    const praktikanNames = group.praktikans
      .map((p) => `${p.nama} <${p.email}>`)
      .join(', ');
    console.log(`\n[Paket ${group.bundleIndex}] Asprak: ${group.asprak.nama} <${group.asprak.email}>`);
    console.log(`  Praktikan (susunan sama): ${praktikanNames || '-'}`);
    group.sessions.forEach((s) => {
      console.log(
        `    - ${s.kodeMataKuliah.padEnd(8)} | ${s.namaPraktikum} ${s.kelas} | ${s.hari} ${s.jamMulai}-${s.jamSelesai} | ${s.ruangLab} (${s.id})`
      );
    });
  }

  if (flags.dryRun) {
    console.log(
      `\n[DRY-RUN] Akan memperbarui ${sessions.length} sesi (28 terhubung, ${sessions.length - sessionAssignmentById.size} tidak terhubung), ${labs.length} lab, dan ${userAssignedLabsMap.size} akun users.`
    );
    return;
  }

  // 1. Update seluruh dokumen sessions (atau hapus sesi tidak terbagi bila `--prune-unassigned`)
  let assignedCount = 0;
  let clearedCount = 0;
  let prunedCount = 0;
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

  // 2. Update seluruh dokumen labs (sinkronkan jadwalMingguan bila `--prune-unassigned`)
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

  // 3. Update `assignedLabIds` pada akun users
  for (const [uid, labIds] of userAssignedLabsMap.entries()) {
    await patchDocumentFields(
      `users/${uid}`,
      {
        assignedLabIds: labIds,
        updatedAt: nowTs,
      },
      { baseUrl, headers }
    );
  }
  console.log(`[USERS] Diperbarui assignedLabIds pada ${userAssignedLabsMap.size} akun`);
  console.log('=== Selesai ===');
};

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runAssignRandomPracticums().catch((error) => {
    console.error('[assign-random-practicums] Gagal:', error.message || error);
    process.exit(1);
  });
}
