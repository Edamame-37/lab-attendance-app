#!/usr/bin/env node
/**
 * @file seeder/seed-fsm-schedule.mjs
 * @description Skrip seeder resmi jadwal praktikum Informatika FSM UNDIP sesuai 2 gambar jadwal.
 *
 * Fitur:
 * - Dengan flag `--reset-non-users`: menghapus seluruh dokumen pada koleksi non-akun
 *   (`labs`, `sessions`, `attendances`, `leave_requests`, `fines`, `payment_transactions`),
 *   sambil MEMPERTAHANKAN seluruh dokumen `users` (akun), `users/{uid}/push_tokens`,
 *   dan `device_push_tokens`.
 * - Memasukkan 4 dokumen `labs` (`lab-b`, `lab-c`, `lab-d`, `lab-ap`) dan 71 dokumen `sessions`
 *   dari 7 mata kuliah praktikum tanpa keterkaitan ke praktikan maupun asprak
 *   (`asprakIds: []`, `studentIds: []`, `asistenId: ''`, `daftarPeserta: []`).
 * - Mendukung `--dry-run` (pratinjau tanpa menulis/menghapus) dan `--overwrite`.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applySeedRecords,
  geoPoint,
  getFirebaseAccessToken,
  getFirestoreBaseUrl,
  loadProjectId,
  parseCliFlags,
  timestamp,
} from './lib/firestoreClient.mjs';

// Daftar koleksi operasional non-akun yang dibersihkan saat flag `--reset-non-users` dipakai
export const NON_ACCOUNT_COLLECTIONS = [
  'labs',
  'sessions',
  'attendances',
  'leave_requests',
  'fines',
  'payment_transactions',
];

// Koordinat default FSM UNDIP (dapat disesuaikan kembali oleh Aslab melalui menu Kelola Lab)
const DEFAULT_FSM_GEO = {
  latitude: -7.0571746,
  longitude: 110.443818,
};

/**
 * Definisi 4 laboratorium sesuai Gambar 2.
 */
export const FSM_LAB_DEFINITIONS = [
  {
    id: 'lab-b',
    name: 'Lab B',
    code: 'LAB-B',
    address: 'Gedung E Lantai 2 (sebelah kanan tangga, harus masuk lab C dulu baru bisa akses lab B)',
    location: DEFAULT_FSM_GEO,
  },
  {
    id: 'lab-c',
    name: 'Lab C',
    code: 'LAB-C',
    address: 'Gedung E Lantai 2 (sebelah kanan tangga, Luar)',
    location: DEFAULT_FSM_GEO,
  },
  {
    id: 'lab-d',
    name: 'Lab D',
    code: 'LAB-D',
    address: 'Gedung E Lantai 2 (sebelah kiri tangga/sebelah ruang KAVI)',
    location: DEFAULT_FSM_GEO,
  },
  {
    id: 'lab-ap',
    name: 'Lab AP',
    code: 'LAB-AP',
    address: 'Gedung AP Lantai 5 (Lab 502, depan studio FSM)',
    location: DEFAULT_FSM_GEO,
  },
];

/**
 * Metadata minggu mulai perkuliahan & kode mata kuliah sesuai Gambar 2.
 */
export const COURSE_METADATA = {
  'Dasar Pemrograman': {
    kode: 'DASPRO',
    mingguKe: 2,
    totalPertemuan: 12,
    keteranganMulai: 'Mulai Minggu ke-2 perkuliahan',
  },
  'Struktur Data': {
    kode: 'STRUKDAT',
    mingguKe: 2,
    totalPertemuan: 12,
    keteranganMulai: 'Mulai Minggu ke-2 perkuliahan',
  },
  'Sistem Operasi': {
    kode: 'SISOP',
    mingguKe: 3,
    totalPertemuan: 12,
    keteranganMulai: 'Mulai Minggu ke-3 perkuliahan',
  },
  'Pengembangan Platform Khusus': {
    kode: 'PPK',
    mingguKe: 3,
    totalPertemuan: 12,
    keteranganMulai: 'Mulai Minggu ke-3 perkuliahan',
  },
  'Basis Data': {
    kode: 'BASDAT',
    mingguKe: 4,
    totalPertemuan: 12,
    keteranganMulai: 'Mulai Minggu ke-4 perkuliahan',
  },
  'Dasar Sistem': {
    kode: 'DASSIS',
    mingguKe: 4,
    totalPertemuan: 12,
    keteranganMulai: 'Mulai Minggu ke-4 perkuliahan',
  },
  'Pembelajaran Mesin': {
    kode: 'ML',
    mingguKe: 9,
    totalPertemuan: 6,
    keteranganMulai: 'Mulai Minggu ke-1 setelah UTS',
  },
};

/**
 * Definisi slot jam reguler (Senin–Kamis) dan penyesuaian jam merah `*)` khusus Hari Jumat.
 */
const TIME_SLOTS = {
  1: { regular: ['08:00', '10:00'], friday: ['07:40', '09:40'] },
  2: { regular: ['10:10', '12:10'], friday: ['09:40', '11:40'] },
  3: { regular: ['13:00', '15:00'], friday: ['13:20', '15:20'] },
  4: { regular: ['15:40', '17:40'], friday: ['15:40', '17:40'] },
  5: { regular: ['18:15', '20:15'], friday: ['18:15', '20:15'] },
};

/**
 * Matriks 71 entri jadwal lengkap sesuai Gambar 1.
 * Format tuple: [slotNumber, labCodeShort, hari, namaPraktikum, kelas]
 */
const RAW_SCHEDULE_ENTRIES = [
  // Slot 1: 08:00-10:00 (Jumat: 07:40-09:40)
  [1, 'B', 'Senin', 'Dasar Pemrograman', 'A1'],
  [1, 'C', 'Senin', 'Dasar Pemrograman', 'A2'],
  [1, 'D', 'Senin', 'Dasar Sistem', 'F1'],
  [1, 'AP', 'Senin', 'Dasar Sistem', 'F2'],
  [1, 'B', 'Selasa', 'Dasar Sistem', 'E1'],
  [1, 'C', 'Selasa', 'Dasar Sistem', 'E2'],
  [1, 'D', 'Selasa', 'Dasar Pemrograman', 'C1'],
  [1, 'B', 'Rabu', 'Struktur Data', 'E1'],
  [1, 'C', 'Rabu', 'Struktur Data', 'E2'],
  [1, 'D', 'Rabu', 'Basis Data', 'C1'],
  [1, 'AP', 'Rabu', 'Basis Data', 'C2'],
  [1, 'B', 'Kamis', 'Struktur Data', 'A1'],
  [1, 'C', 'Kamis', 'Struktur Data', 'A2'],
  [1, 'D', 'Kamis', 'Struktur Data', 'B2'],
  [1, 'AP', 'Kamis', 'Basis Data', 'E1'],
  [1, 'B', 'Jumat', 'Pembelajaran Mesin', 'A1'],
  [1, 'C', 'Jumat', 'Sistem Operasi', 'D1'],
  [1, 'D', 'Jumat', 'Pengembangan Platform Khusus', 'C2'],
  [1, 'AP', 'Jumat', 'Pengembangan Platform Khusus', 'B1'],

  // Slot 2: 10:10-12:10 (Jumat: 09:40-11:40)
  [2, 'B', 'Senin', 'Dasar Sistem', 'A1'],
  [2, 'C', 'Senin', 'Dasar Sistem', 'A2'],
  [2, 'D', 'Senin', 'Pembelajaran Mesin', 'B1'],
  [2, 'AP', 'Senin', 'Pembelajaran Mesin', 'B2'],
  [2, 'B', 'Selasa', 'Struktur Data', 'D1'],
  [2, 'C', 'Selasa', 'Struktur Data', 'D2'],
  [2, 'D', 'Selasa', 'Dasar Pemrograman', 'C2'],
  [2, 'AP', 'Selasa', 'Pembelajaran Mesin', 'D1'],
  [2, 'B', 'Rabu', 'Pembelajaran Mesin', 'C2'],
  [2, 'C', 'Rabu', 'Pengembangan Platform Khusus', 'D1'],
  [2, 'D', 'Rabu', 'Pengembangan Platform Khusus', 'A1'],
  [2, 'B', 'Kamis', 'Pembelajaran Mesin', 'C1'],
  [2, 'C', 'Kamis', 'Sistem Operasi', 'B1'],
  [2, 'D', 'Kamis', 'Pengembangan Platform Khusus', 'A2'],
  [2, 'B', 'Jumat', 'Dasar Sistem', 'D1'],
  [2, 'C', 'Jumat', 'Sistem Operasi', 'C2'],
  [2, 'D', 'Jumat', 'Dasar Pemrograman', 'E1'],
  [2, 'AP', 'Jumat', 'Pembelajaran Mesin', 'D2'],

  // Slot 3: 13:00-15:00 (Jumat: 13:20-15:20)
  [3, 'B', 'Senin', 'Dasar Pemrograman', 'B1'],
  [3, 'C', 'Senin', 'Dasar Pemrograman', 'B2'],
  [3, 'D', 'Senin', 'Dasar Pemrograman', 'D1'],
  [3, 'B', 'Selasa', 'Basis Data', 'D1'],
  [3, 'C', 'Selasa', 'Basis Data', 'D2'],
  [3, 'D', 'Selasa', 'Struktur Data', 'C2'],
  [3, 'B', 'Rabu', 'Basis Data', 'A1'],
  [3, 'C', 'Rabu', 'Basis Data', 'A2'],
  [3, 'AP', 'Rabu', 'Basis Data', 'E2'],
  [3, 'B', 'Kamis', 'Dasar Pemrograman', 'F1'],
  [3, 'C', 'Kamis', 'Dasar Pemrograman', 'F2'],
  [3, 'D', 'Kamis', 'Struktur Data', 'B1'],
  [3, 'AP', 'Kamis', 'Dasar Sistem', 'B2'],
  [3, 'B', 'Jumat', 'Sistem Operasi', 'B2'],
  [3, 'C', 'Jumat', 'Dasar Pemrograman', 'E2'],
  [3, 'D', 'Jumat', 'Sistem Operasi', 'D2'],

  // Slot 4: 15:40-17:40 (Senin-Jumat sama)
  [4, 'B', 'Senin', 'Sistem Operasi', 'E1'],
  [4, 'C', 'Senin', 'Struktur Data', 'C1'],
  [4, 'D', 'Senin', 'Dasar Pemrograman', 'D2'],
  [4, 'AP', 'Senin', 'Sistem Operasi', 'E2'],
  [4, 'B', 'Selasa', 'Basis Data', 'B1'],
  [4, 'C', 'Selasa', 'Basis Data', 'B2'],
  [4, 'B', 'Rabu', 'Basis Data', 'F1'],
  [4, 'C', 'Rabu', 'Dasar Sistem', 'B1'],
  [4, 'D', 'Rabu', 'Pengembangan Platform Khusus', 'D2'],
  [4, 'B', 'Kamis', 'Dasar Sistem', 'C1'],
  [4, 'C', 'Kamis', 'Dasar Sistem', 'D2'],
  [4, 'D', 'Kamis', 'Dasar Sistem', 'C2'],
  [4, 'AP', 'Kamis', 'Sistem Operasi', 'C1'],
  [4, 'B', 'Jumat', 'Sistem Operasi', 'A1'],
  [4, 'C', 'Jumat', 'Sistem Operasi', 'A2'],
  [4, 'D', 'Jumat', 'Pembelajaran Mesin', 'A2'],

  // Slot 5: 18:15-20:15 (Lab AP tidak tersedia)
  [5, 'C', 'Rabu', 'Pengembangan Platform Khusus', 'C1'],
  [5, 'D', 'Rabu', 'Pengembangan Platform Khusus', 'B2'],
];

const LAB_ID_BY_SHORT = {
  B: 'lab-b',
  C: 'lab-c',
  D: 'lab-d',
  AP: 'lab-ap',
};

const LAB_NAME_BY_SHORT = {
  B: 'Lab B',
  C: 'Lab C',
  D: 'Lab D',
  AP: 'Lab AP',
};

/**
 * Menyusun 4 dokumen koleksi `labs` lengkap dengan daftar `jadwalMingguan` masing-masing lab
 * dan tanpa keterkaitan ke praktikan maupun asprak mana pun.
 *
 * @param {Date} [now=new Date()]
 */
export const buildFsmLabRecords = (now = new Date()) => {
  const createdAt = timestamp(now);

  return FSM_LAB_DEFINITIONS.map((labDef) => {
    const shortKey = Object.entries(LAB_ID_BY_SHORT).find(([, id]) => id === labDef.id)?.[0];
    const labEntries = RAW_SCHEDULE_ENTRIES.filter(([, labShort]) => labShort === shortKey);

    const jadwalMingguan = labEntries.map(([slotNum, , hari, namaPraktikum, kelas], idx) => {
      const [jamMulai, jamSelesai] =
        hari === 'Jumat' ? TIME_SLOTS[slotNum].friday : TIME_SLOTS[slotNum].regular;
      return {
        pertemuanSlot: idx + 1,
        hari,
        jamMulai,
        jamSelesai,
        mataKuliah: namaPraktikum,
        kelas,
      };
    });

    return {
      id: labDef.id,
      path: `labs/${labDef.id}`,
      data: {
        name: labDef.name,
        code: labDef.code,
        courseCode: 'LAB-MULTI',
        courseName: 'Laboratorium Praktikum Informatika FSM',
        location: geoPoint(labDef.location.latitude, labDef.location.longitude),
        radiusMeters: 50,
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        pertemuanPerMinggu: jadwalMingguan.length,
        totalPertemuan: 12,
        jadwalMingguan,
        address: labDef.address,
        // Tidak dihubungkan ke akun Aslab, Asprak, maupun Praktikan mana pun terlebih dahulu
        aslabId: '',
        asprakIds: [],
        asprakMembers: [],
        studentIds: [],
        studentMembers: [],
        isActive: true,
        createdAt,
        updatedAt: createdAt,
        updatedBy: 'system-seeder',
      },
    };
  });
};

/**
 * Menyusun 71 dokumen koleksi `sessions` sesuai Gambar 1 & Gambar 2,
 * tanpa keterkaitan ke akun praktikan maupun asprak mana pun.
 *
 * @param {Date} [now=new Date()]
 */
export const buildFsmSessionRecords = (now = new Date()) => {
  const createdAt = timestamp(now);

  return RAW_SCHEDULE_ENTRIES.map(([slotNum, labShort, hari, namaPraktikum, kelas]) => {
    const courseMeta = COURSE_METADATA[namaPraktikum];
    const [jamMulai, jamSelesai] =
      hari === 'Jumat' ? TIME_SLOTS[slotNum].friday : TIME_SLOTS[slotNum].regular;
    const labId = LAB_ID_BY_SHORT[labShort];
    const ruangLab = LAB_NAME_BY_SHORT[labShort];
    const docId = `jadwal-${courseMeta.kode.toLowerCase()}-${kelas.toLowerCase()}`;
    const catatanJumat = hari === 'Jumat' && slotNum <= 3 ? ' (Jadwal khusus Hari Jumat)' : '';

    return {
      id: docId,
      path: `sessions/${docId}`,
      data: {
        kodeMataKuliah: courseMeta.kode,
        namaPraktikum,
        topikMateri: `Pertemuan 1 — ${courseMeta.keteranganMulai}`,
        kelas,
        labId,
        ruangLab,
        hari,
        jamMulai,
        jamSelesai,
        pertemuanKe: 1,
        mingguKe: courseMeta.mingguKe,
        pertemuanPerMinggu: 1,
        totalPertemuan: courseMeta.totalPertemuan,
        // Tanggal & timestamp jadwal dikosongkan dulu sampai asisten menjadwalkan tanggal spesifik & membuka sesi
        tanggalPraktikum: '',
        jadwalMulaiAt: null,
        jadwalSelesaiAt: null,
        autoClosedAt: null,
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        // Tidak terhubung ke Asprak maupun Praktikan mana pun terlebih dahulu
        namaAsisten: 'Belum Ditugaskan',
        asistenId: '',
        status: 'closed',
        statusSesi: 'DITUTUP',
        catatanPembuka: `${courseMeta.keteranganMulai}${catatanJumat}`,
        waktuBuka: null,
        waktuTutup: null,
        daftarPeserta: [],
        createdAt,
        updatedAt: createdAt,
      },
    };
  });
};

/**
 * Mengambil seluruh daftar document path di sebuah koleksi (paginated) melalui Firestore REST API.
 */
const listAllDocumentPaths = async (collectionName, { baseUrl, headers }) => {
  const paths = [];
  let pageToken = '';

  do {
    const url = new URL(`${baseUrl}/${collectionName}`);
    url.searchParams.set('pageSize', '200');
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }

    const response = await fetch(url.toString(), { headers });
    if (!response.ok) {
      if (response.status === 404) return paths;
      throw new Error(`Gagal membaca koleksi ${collectionName} (HTTP ${response.status})`);
    }
    const json = await response.json();
    const docs = json.documents || [];
    for (const doc of docs) {
      const docId = doc.name.split('/').pop();
      paths.push(`${collectionName}/${docId}`);
    }
    pageToken = json.nextPageToken || '';
  } while (pageToken);

  return paths;
};

/**
 * Menghapus seluruh dokumen pada koleksi non-akun (tanpa menyentuh `users` maupun `device_push_tokens`).
 */
export const purgeNonAccountCollections = async ({ dryRun = false } = {}) => {
  const projectId = loadProjectId();
  const baseUrl = getFirestoreBaseUrl(projectId);
  const token = getFirebaseAccessToken();
  const headers = { Authorization: `Bearer ${token}` };

  const summary = {};
  for (const collectionName of NON_ACCOUNT_COLLECTIONS) {
    const docPaths = await listAllDocumentPaths(collectionName, { baseUrl, headers });
    summary[collectionName] = docPaths.length;

    if (dryRun) {
      console.log(`[PURGE (DRY-RUN)] ${collectionName}: ${docPaths.length} dokumen akan dihapus`);
      continue;
    }

    let deletedCount = 0;
    for (const docPath of docPaths) {
      const delRes = await fetch(`${baseUrl}/${docPath}`, {
        method: 'DELETE',
        headers,
      });
      if (delRes.ok || delRes.status === 404) {
        deletedCount += 1;
      } else {
        const errBody = await delRes.text();
        throw new Error(`Gagal menghapus ${docPath} (HTTP ${delRes.status}): ${errBody}`);
      }
    }
    console.log(`[PURGE] ${collectionName}: ${deletedCount} dokumen dihapus`);
  }

  return summary;
};

export const runSeedFsmSchedule = async (argv = process.argv) => {
  const flags = parseCliFlags(argv);
  const resetNonUsers = argv.includes('--reset-non-users');
  const projectId = loadProjectId();
  const modeLabel = flags.dryRun ? 'DRY-RUN' : 'LIVE';

  console.log(`=== FSM Schedule Seeder (${modeLabel}) · Project: ${projectId} ===`);

  if (resetNonUsers) {
    console.log('--- Langkah 1: Menghapus seluruh koleksi non-akun (users & push_tokens dipertahankan) ---');
    await purgeNonAccountCollections({ dryRun: flags.dryRun });
  }

  const now = new Date();
  const labRecords = buildFsmLabRecords(now);
  const sessionRecords = buildFsmSessionRecords(now);

  console.log('--- Langkah 2: Memasukkan 4 Laboratorium & 71 Jadwal Sesi Praktikum ---');
  await applySeedRecords({
    label: 'labs',
    records: labRecords,
    flags: {
      ...flags,
      overwrite: flags.overwrite || resetNonUsers,
    },
  });
  await applySeedRecords({
    label: 'sessions',
    records: sessionRecords,
    flags: {
      ...flags,
      overwrite: flags.overwrite || resetNonUsers,
    },
  });

  console.log('=== Selesai ===');
};

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runSeedFsmSchedule().catch((error) => {
    console.error('[seed-fsm-schedule] Gagal:', error.message || error);
    process.exit(1);
  });
}
