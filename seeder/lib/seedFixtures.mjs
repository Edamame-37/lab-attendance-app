/**
 * @file seeder/lib/seedFixtures.mjs
 * @description Sumber kebenaran tunggal (single source of truth) data seed terelasi untuk seluruh
 * koleksi Cloud Firestore pada proyek Presensi Praktikum Mobile.
 *
 * Diperbarui untuk mendukung skema penjadwalan praktikum baru:
 * 1. Setiap praktikum/lab memiliki `pertemuanPerMinggu` (>= 2), `totalPertemuan`, dan `jadwalMingguan`.
 * 2. Setiap praktikum memiliki beberapa dokumen `sessions` per minggu lengkap dengan `pertemuanKe`,
 *    `mingguKe`, `tanggalPraktikum`, `jadwalMulaiAt`, `jadwalSelesaiAt`, dan `autoClosedAt`.
 * 3. Kategori `LATE` dihitung > 15 menit setelah `jadwalMulaiAt`; setelah `jadwalSelesaiAt` sesi
 *    berstatus `SELESAI` (auto-close) dan peserta tanpa presensi/izin disetujui dicatat sebagai
 *    jenis data baru `TIDAK_HADIR` (`attendancePunctuality: 'ABSENT'`).
 *
 * Seluruh field, tipe data (GeoPoint/Timestamp), dan ID deterministik (`${sessionId}_${uid}`)
 * disusun 100% selaras dengan kontrak `firestore.rules` dan `src/types/index.ts`.
 */

import 'dotenv/config';
import { geoPoint, timestamp } from './firestoreClient.mjs';

/**
 * Konstanta identitas deterministik agar seluruh skrip seeder saling terhubung
 * dan aman dibersihkan tanpa menyentuh data produksi.
 */
export const SEED_IDS = {
  users: {
    aslab: 'seed-aslab-1',
    asprak: 'seed-asprak-1',
    praktikanA1: 'seed-praktikan-a1',
    praktikanA2: 'seed-praktikan-a2',
    praktikanA3: 'seed-praktikan-a3',
    praktikanB1: 'seed-praktikan-b1',
    praktikanB2: 'seed-praktikan-b2',
  },
  labs: {
    rpl: 'seed-lab-rpl-01',
    jarkom: 'seed-lab-jarkom-01',
  },
  sessions: {
    // Praktikum RPL (2 pertemuan/minggu): Minggu 1 P1 (SELESAI), Minggu 1 P2 (DIBUKA), Minggu 2 P3 (DITUTUP)
    rplW1P1: 'seed-sesi-rpl-w1-p1',
    rplW1P2: 'seed-sesi-rpl-w1-p2',
    rplW2P3: 'seed-sesi-rpl-w2-p3',
    // Praktikum Jarkom (2 pertemuan/minggu): Minggu 1 P1 (SELESAI), Minggu 1 P2 (DITUTUP)
    jarkomW1P1: 'seed-sesi-jarkom-w1-p1',
    jarkomW1P2: 'seed-sesi-jarkom-w1-p2',
  },
  transactions: {
    paid: 'SEED-FINE-PAID-001',
    pending: 'SEED-FINE-PENDING-001',
    failed: 'SEED-FINE-FAILED-001',
  },
};

/**
 * Helper pembuat Firestore Timestamp dari string waktu WIB (+07:00).
 * @param {string} isoWib - Contoh: '2026-12-01T08:00:00+07:00'
 */
const tsWib = (isoWib) => timestamp(new Date(isoWib));

const getSeedDefaultPassword = () => {
  const password = process.env.SEED_DEFAULT_PASSWORD;

  if (!password?.trim()) {
    throw new Error(
      'SEED_DEFAULT_PASSWORD belum dikonfigurasi. Tambahkan variabel tersebut ke .env.'
    );
  }

  return password;
};

/**
 * 1. Fixture koleksi `users` (Aslab, Asprak, 3 Praktikan kelas A & 2 Praktikan kelas B).
 * Menambahkan Praktikan A3 & B2 agar setiap sesi selesai memuat variasi lengkap:
 * ON_TIME, LATE (>15 menit setelah jadwal mulai), dan TIDAK_HADIR (ABSENT).
 */
export const buildUserRecords = () => {
  const createdAt = tsWib('2026-11-30T08:00:00+07:00');
  const seedDefaultPassword = getSeedDefaultPassword();
  const users = [
    {
      id: SEED_IDS.users.aslab,
      password: seedDefaultPassword,
      data: {
        uid: SEED_IDS.users.aslab,
        email: 'seed.aslab@praktikum.test',
        nama: 'Seed Aslab Utama',
        nomorInduk: '19900101001',
        kelas: '',
        role: 'aslab',
        roles: ['aslab', 'asisten'],
        accountStatus: 'active',
        assignedLabIds: [SEED_IDS.labs.rpl, SEED_IDS.labs.jarkom],
        createdAt,
        updatedAt: createdAt,
      },
    },
    {
      id: SEED_IDS.users.asprak,
      password: seedDefaultPassword,
      data: {
        uid: SEED_IDS.users.asprak,
        email: 'seed.asprak@praktikum.test',
        nama: 'Seed Asprak RPL',
        nomorInduk: '240601230001',
        kelas: '',
        role: 'asisten',
        roles: ['asisten'],
        accountStatus: 'active',
        assignedLabIds: [SEED_IDS.labs.rpl, SEED_IDS.labs.jarkom],
        createdAt,
        updatedAt: createdAt,
      },
    },
    {
      id: SEED_IDS.users.praktikanA1,
      password: seedDefaultPassword,
      data: {
        uid: SEED_IDS.users.praktikanA1,
        email: 'seed.praktikan.a1@praktikum.test',
        nama: 'Seed Praktikan A1',
        nomorInduk: '24060124120101',
        kelas: 'A',
        role: 'praktikan',
        roles: ['praktikan'],
        accountStatus: 'active',
        assignedLabIds: [SEED_IDS.labs.rpl],
        createdAt,
        updatedAt: createdAt,
      },
    },
    {
      id: SEED_IDS.users.praktikanA2,
      password: seedDefaultPassword,
      data: {
        uid: SEED_IDS.users.praktikanA2,
        email: 'seed.praktikan.a2@praktikum.test',
        nama: 'Seed Praktikan A2',
        nomorInduk: '24060124120102',
        kelas: 'A',
        role: 'praktikan',
        roles: ['praktikan'],
        accountStatus: 'active',
        assignedLabIds: [SEED_IDS.labs.rpl],
        createdAt,
        updatedAt: createdAt,
      },
    },
    {
      id: SEED_IDS.users.praktikanA3,
      password: seedDefaultPassword,
      data: {
        uid: SEED_IDS.users.praktikanA3,
        email: 'seed.praktikan.a3@praktikum.test',
        nama: 'Seed Praktikan A3',
        nomorInduk: '24060124120103',
        kelas: 'A',
        role: 'praktikan',
        roles: ['praktikan'],
        accountStatus: 'active',
        assignedLabIds: [SEED_IDS.labs.rpl],
        createdAt,
        updatedAt: createdAt,
      },
    },
    {
      id: SEED_IDS.users.praktikanB1,
      password: seedDefaultPassword,
      data: {
        uid: SEED_IDS.users.praktikanB1,
        email: 'seed.praktikan.b1@praktikum.test',
        nama: 'Seed Praktikan B1',
        nomorInduk: '24060124120201',
        kelas: 'B',
        role: 'praktikan',
        roles: ['praktikan'],
        accountStatus: 'active',
        assignedLabIds: [SEED_IDS.labs.jarkom],
        createdAt,
        updatedAt: createdAt,
      },
    },
    {
      id: SEED_IDS.users.praktikanB2,
      password: seedDefaultPassword,
      data: {
        uid: SEED_IDS.users.praktikanB2,
        email: 'seed.praktikan.b2@praktikum.test',
        nama: 'Seed Praktikan B2',
        nomorInduk: '24060124120202',
        kelas: 'B',
        role: 'praktikan',
        roles: ['praktikan'],
        accountStatus: 'active',
        assignedLabIds: [SEED_IDS.labs.jarkom],
        createdAt,
        updatedAt: createdAt,
      },
    },
  ];

  return users.map((u) => ({
    id: u.id,
    path: `users/${u.id}`,
    password: u.password,
    data: u.data,
  }));
};

/**
 * 2. Fixture koleksi `labs` dengan konfigurasi eksplisit `pertemuanPerMinggu`, `totalPertemuan`,
 *    dan `jadwalMingguan` (masing-masing 2 pertemuan per minggu).
 */
export const buildLabRecords = () => {
  const createdAt = tsWib('2026-11-30T08:05:00+07:00');
  const asprakMember = {
    uid: SEED_IDS.users.asprak,
    nama: 'Seed Asprak RPL',
    nomorInduk: '240601230001',
    email: 'seed.asprak@praktikum.test',
  };

  const labs = [
    {
      id: SEED_IDS.labs.rpl,
      data: {
        name: 'Seed Lab RPL 1',
        code: 'SEED-RPL-01',
        courseCode: 'PPK-2026',
        courseName: 'Praktikum Pengembangan Perangkat Mobile',
        location: geoPoint(-7.0519, 110.4408),
        radiusMeters: 50,
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        // Definisi eksplisit jadwal mingguan: 2 pertemuan per minggu (total 12 pertemuan)
        pertemuanPerMinggu: 2,
        totalPertemuan: 12,
        jadwalMingguan: [
          { pertemuanSlot: 1, hari: 'Selasa', jamMulai: '08:00', jamSelesai: '10:00' },
          { pertemuanSlot: 2, hari: 'Kamis', jamMulai: '13:00', jamSelesai: '15:00' },
        ],
        address: 'Gedung E Lantai 2, FSM UNDIP Semarang',
        aslabId: SEED_IDS.users.aslab,
        asprakIds: [SEED_IDS.users.asprak],
        asprakMembers: [asprakMember],
        studentIds: [
          SEED_IDS.users.praktikanA1,
          SEED_IDS.users.praktikanA2,
          SEED_IDS.users.praktikanA3,
        ],
        studentMembers: [
          {
            uid: SEED_IDS.users.praktikanA1,
            nama: 'Seed Praktikan A1',
            nomorInduk: '24060124120101',
            kelas: 'A',
            email: 'seed.praktikan.a1@praktikum.test',
          },
          {
            uid: SEED_IDS.users.praktikanA2,
            nama: 'Seed Praktikan A2',
            nomorInduk: '24060124120102',
            kelas: 'A',
            email: 'seed.praktikan.a2@praktikum.test',
          },
          {
            uid: SEED_IDS.users.praktikanA3,
            nama: 'Seed Praktikan A3',
            nomorInduk: '24060124120103',
            kelas: 'A',
            email: 'seed.praktikan.a3@praktikum.test',
          },
        ],
        isActive: true,
        createdAt,
        updatedAt: createdAt,
        updatedBy: SEED_IDS.users.aslab,
      },
    },
    {
      id: SEED_IDS.labs.jarkom,
      data: {
        name: 'Seed Lab Jarkom 1',
        code: 'SEED-JK-01',
        courseCode: 'JARKOM-2026',
        courseName: 'Praktikum Jaringan Komputer',
        location: geoPoint(-7.056021, 110.43928),
        radiusMeters: 50,
        gracePeriodMinutes: 15,
        lateFineAmount: 15000,
        // Definisi eksplisit jadwal mingguan: 2 pertemuan per minggu (total 12 pertemuan)
        pertemuanPerMinggu: 2,
        totalPertemuan: 12,
        jadwalMingguan: [
          { pertemuanSlot: 1, hari: 'Rabu', jamMulai: '09:00', jamSelesai: '11:00' },
          { pertemuanSlot: 2, hari: 'Jumat', jamMulai: '13:30', jamSelesai: '15:30' },
        ],
        address: 'Bundaran UNDIP, Tembalang, Semarang',
        aslabId: SEED_IDS.users.aslab,
        asprakIds: [SEED_IDS.users.asprak],
        asprakMembers: [asprakMember],
        studentIds: [SEED_IDS.users.praktikanB1, SEED_IDS.users.praktikanB2],
        studentMembers: [
          {
            uid: SEED_IDS.users.praktikanB1,
            nama: 'Seed Praktikan B1',
            nomorInduk: '24060124120201',
            kelas: 'B',
            email: 'seed.praktikan.b1@praktikum.test',
          },
          {
            uid: SEED_IDS.users.praktikanB2,
            nama: 'Seed Praktikan B2',
            nomorInduk: '24060124120202',
            kelas: 'B',
            email: 'seed.praktikan.b2@praktikum.test',
          },
        ],
        isActive: true,
        createdAt,
        updatedAt: createdAt,
        updatedBy: SEED_IDS.users.aslab,
      },
    },
  ];

  return labs.map((lab) => ({
    id: lab.id,
    path: `labs/${lab.id}`,
    data: lab.data,
  }));
};

/**
 * 3. Fixture koleksi `sessions` — setiap praktikum memiliki beberapa pertemuan sesuai
 *    `pertemuanPerMinggu` (RPL: 3 pertemuan lintas 2 minggu; Jarkom: 2 pertemuan dalam 1 minggu),
 *    lengkap dengan `jadwalMulaiAt`, `jadwalSelesaiAt`, dan `autoClosedAt`.
 */
export const buildSessionRecords = () => {
  const createdAt = tsWib('2026-11-30T08:10:00+07:00');
  const pesertaRpl = [
    { uid: SEED_IDS.users.praktikanA1, nama: 'Seed Praktikan A1', nomorInduk: '24060124120101', kelas: 'A' },
    { uid: SEED_IDS.users.praktikanA2, nama: 'Seed Praktikan A2', nomorInduk: '24060124120102', kelas: 'A' },
    { uid: SEED_IDS.users.praktikanA3, nama: 'Seed Praktikan A3', nomorInduk: '24060124120103', kelas: 'A' },
  ];
  const pesertaJarkom = [
    { uid: SEED_IDS.users.praktikanB1, nama: 'Seed Praktikan B1', nomorInduk: '24060124120201', kelas: 'B' },
    { uid: SEED_IDS.users.praktikanB2, nama: 'Seed Praktikan B2', nomorInduk: '24060124120202', kelas: 'B' },
  ];

  const sessions = [
    // RPL - Minggu 1 Pertemuan 1/12: SELESAI (otomatis tertutup saat jadwalSelesaiAt lewat)
    {
      id: SEED_IDS.sessions.rplW1P1,
      data: {
        kodeMataKuliah: 'PPK-2026',
        namaPraktikum: 'Seed Praktikum Mobile — Pertemuan 1',
        topikMateri: 'Modul 1: Arsitektur Expo Router & Firestore',
        kelas: 'A',
        labId: SEED_IDS.labs.rpl,
        ruangLab: 'Seed Lab RPL 1',
        hari: 'Selasa',
        jamMulai: '08:00',
        jamSelesai: '10:00',
        pertemuanKe: 1,
        mingguKe: 1,
        pertemuanPerMinggu: 2,
        totalPertemuan: 12,
        tanggalPraktikum: '2026-12-01',
        jadwalMulaiAt: tsWib('2026-12-01T08:00:00+07:00'),
        jadwalSelesaiAt: tsWib('2026-12-01T10:00:00+07:00'),
        autoClosedAt: tsWib('2026-12-01T10:00:05+07:00'),
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'closed',
        statusSesi: 'SELESAI',
        catatanPembuka: 'Sesi pertemuan 1 telah selesai otomatis pada pukul 10:00 WIB.',
        waktuBuka: tsWib('2026-12-01T07:55:00+07:00'),
        waktuTutup: tsWib('2026-12-01T10:00:05+07:00'),
        daftarPeserta: pesertaRpl,
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        createdAt,
        updatedAt: tsWib('2026-12-01T10:00:05+07:00'),
      },
    },
    // RPL - Minggu 1 Pertemuan 2/12: DIBUKA (pertemuan kedua di minggu yang sama, jadwal aktif)
    {
      id: SEED_IDS.sessions.rplW1P2,
      data: {
        kodeMataKuliah: 'PPK-2026',
        namaPraktikum: 'Seed Praktikum Mobile — Pertemuan 2',
        topikMateri: 'Modul 2: Integrasi Lokasi GPS & Notifikasi',
        kelas: 'A',
        labId: SEED_IDS.labs.rpl,
        ruangLab: 'Seed Lab RPL 1',
        hari: 'Kamis',
        jamMulai: '13:00',
        jamSelesai: '15:00',
        pertemuanKe: 2,
        mingguKe: 1,
        pertemuanPerMinggu: 2,
        totalPertemuan: 12,
        tanggalPraktikum: '2026-12-03',
        jadwalMulaiAt: tsWib('2026-12-03T13:00:00+07:00'),
        jadwalSelesaiAt: tsWib('2026-12-03T15:00:00+07:00'),
        autoClosedAt: null,
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'open',
        statusSesi: 'DIBUKA',
        catatanPembuka: 'Toleransi keterlambatan 15 menit sejak jadwal mulai (13:15 WIB).',
        waktuBuka: tsWib('2026-12-03T12:55:00+07:00'),
        waktuTutup: null,
        daftarPeserta: pesertaRpl,
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        createdAt,
        updatedAt: tsWib('2026-12-03T12:55:00+07:00'),
      },
    },
    // RPL - Minggu 2 Pertemuan 3/12: DITUTUP (terjadwal minggu berikutnya)
    {
      id: SEED_IDS.sessions.rplW2P3,
      data: {
        kodeMataKuliah: 'PPK-2026',
        namaPraktikum: 'Seed Praktikum Mobile — Pertemuan 3',
        topikMateri: 'Modul 3: Pembayaran Denda Xendit Test Mode',
        kelas: 'A',
        labId: SEED_IDS.labs.rpl,
        ruangLab: 'Seed Lab RPL 1',
        hari: 'Selasa',
        jamMulai: '08:00',
        jamSelesai: '10:00',
        pertemuanKe: 3,
        mingguKe: 2,
        pertemuanPerMinggu: 2,
        totalPertemuan: 12,
        tanggalPraktikum: '2026-12-08',
        jadwalMulaiAt: tsWib('2026-12-08T08:00:00+07:00'),
        jadwalSelesaiAt: tsWib('2026-12-08T10:00:00+07:00'),
        autoClosedAt: null,
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'closed',
        statusSesi: 'DITUTUP',
        catatanPembuka: '',
        waktuBuka: null,
        waktuTutup: null,
        daftarPeserta: pesertaRpl,
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        createdAt,
        updatedAt: createdAt,
      },
    },
    // Jarkom - Minggu 1 Pertemuan 1/12: SELESAI (otomatis tertutup pasca jadwalSelesaiAt)
    {
      id: SEED_IDS.sessions.jarkomW1P1,
      data: {
        kodeMataKuliah: 'JARKOM-2026',
        namaPraktikum: 'Seed Praktikum Jarkom — Pertemuan 1',
        topikMateri: 'Modul 1: Routing Dinamis & Analisis Paket',
        kelas: 'B',
        labId: SEED_IDS.labs.jarkom,
        ruangLab: 'Seed Lab Jarkom 1',
        hari: 'Rabu',
        jamMulai: '09:00',
        jamSelesai: '11:00',
        pertemuanKe: 1,
        mingguKe: 1,
        pertemuanPerMinggu: 2,
        totalPertemuan: 12,
        tanggalPraktikum: '2026-12-01',
        jadwalMulaiAt: tsWib('2026-12-01T09:00:00+07:00'),
        jadwalSelesaiAt: tsWib('2026-12-01T11:00:00+07:00'),
        autoClosedAt: tsWib('2026-12-01T11:00:05+07:00'),
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'closed',
        statusSesi: 'SELESAI',
        catatanPembuka: 'Sesi pertemuan 1 telah ditutup otomatis pada pukul 11:00 WIB.',
        waktuBuka: tsWib('2026-12-01T08:55:00+07:00'),
        waktuTutup: tsWib('2026-12-01T11:00:05+07:00'),
        daftarPeserta: pesertaJarkom,
        gracePeriodMinutes: 15,
        lateFineAmount: 15000,
        createdAt,
        updatedAt: tsWib('2026-12-01T11:00:05+07:00'),
      },
    },
    // Jarkom - Minggu 1 Pertemuan 2/12: DITUTUP (pertemuan kedua di minggu yang sama)
    {
      id: SEED_IDS.sessions.jarkomW1P2,
      data: {
        kodeMataKuliah: 'JARKOM-2026',
        namaPraktikum: 'Seed Praktikum Jarkom — Pertemuan 2',
        topikMateri: 'Modul 2: VLAN & Keamanan Switch',
        kelas: 'B',
        labId: SEED_IDS.labs.jarkom,
        ruangLab: 'Seed Lab Jarkom 1',
        hari: 'Jumat',
        jamMulai: '13:30',
        jamSelesai: '15:30',
        pertemuanKe: 2,
        mingguKe: 1,
        pertemuanPerMinggu: 2,
        totalPertemuan: 12,
        tanggalPraktikum: '2026-12-04',
        jadwalMulaiAt: tsWib('2026-12-04T13:30:00+07:00'),
        jadwalSelesaiAt: tsWib('2026-12-04T15:30:00+07:00'),
        autoClosedAt: null,
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'closed',
        statusSesi: 'DITUTUP',
        catatanPembuka: '',
        waktuBuka: null,
        waktuTutup: null,
        daftarPeserta: pesertaJarkom,
        gracePeriodMinutes: 15,
        lateFineAmount: 15000,
        createdAt,
        updatedAt: createdAt,
      },
    },
  ];

  return sessions.map((session) => ({
    id: session.id,
    path: `sessions/${session.id}`,
    data: session.data,
  }));
};

/**
 * 4. Fixture koleksi `attendances` (ID deterministik `${sessionId}_${uid}`).
 *    Mencakup ketiga jenis data presensi sesuai skema baru:
 *    - HADIR + ON_TIME (presensi <= 15 menit setelah jadwalMulaiAt)
 *    - HADIR + LATE (presensi > 15 menit setelah jadwalMulaiAt, sebelum jadwalSelesaiAt)
 *    - TIDAK_HADIR + ABSENT (dicatat otomatis setelah jadwalSelesaiAt tanpa presensi/izin approved)
 */
export const buildAttendanceRecords = () => {
  const rplOnTimeId = `${SEED_IDS.sessions.rplW1P1}_${SEED_IDS.users.praktikanA1}`;
  const rplLateId = `${SEED_IDS.sessions.rplW1P1}_${SEED_IDS.users.praktikanA2}`;
  const rplAbsentId = `${SEED_IDS.sessions.rplW1P1}_${SEED_IDS.users.praktikanA3}`;
  const jarkomLateId = `${SEED_IDS.sessions.jarkomW1P1}_${SEED_IDS.users.praktikanB1}`;
  const jarkomAbsentId = `${SEED_IDS.sessions.jarkomW1P1}_${SEED_IDS.users.praktikanB2}`;

  const attendances = [
    // HADIR ON_TIME: jadwal mulai 08:00, presensi 08:08 (<= 15 menit -> tepat waktu)
    {
      id: rplOnTimeId,
      data: {
        id: rplOnTimeId,
        sessionId: SEED_IDS.sessions.rplW1P1,
        namaPraktikum: 'Seed Praktikum Mobile — Pertemuan 1',
        topikMateri: 'Modul 1: Arsitektur Expo Router & Firestore',
        studentId: SEED_IDS.users.praktikanA1,
        studentName: 'Seed Praktikan A1',
        studentNim: '24060124120101',
        studentClass: 'A',
        statusKehadiran: 'HADIR',
        catatan: '',
        timestamp: tsWib('2026-12-01T08:08:00+07:00'),
        waktuPresensi: '08:08:00 WIB',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.rpl,
        location: geoPoint(-7.05192, 110.44081),
        locationAccuracyMeters: 12,
        distanceMeters: 2.5,
        locationCapturedAt: tsWib('2026-12-01T08:08:00+07:00'),
        isLate: false,
        lateMinutes: 0,
        attendancePunctuality: 'ON_TIME',
        recordedBy: 'student',
      },
    },
    // HADIR LATE: jadwal mulai 08:00, batas toleransi 08:15, presensi 08:27 -> terlambat 12 menit
    {
      id: rplLateId,
      data: {
        id: rplLateId,
        sessionId: SEED_IDS.sessions.rplW1P1,
        namaPraktikum: 'Seed Praktikum Mobile — Pertemuan 1',
        topikMateri: 'Modul 1: Arsitektur Expo Router & Firestore',
        studentId: SEED_IDS.users.praktikanA2,
        studentName: 'Seed Praktikan A2',
        studentNim: '24060124120102',
        studentClass: 'A',
        statusKehadiran: 'HADIR',
        catatan: 'Terlambat lebih dari 15 menit setelah jadwal mulai.',
        timestamp: tsWib('2026-12-01T08:27:00+07:00'),
        waktuPresensi: '08:27:00 WIB',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.rpl,
        location: geoPoint(-7.05195, 110.44085),
        locationAccuracyMeters: 18,
        distanceMeters: 7.8,
        locationCapturedAt: tsWib('2026-12-01T08:27:00+07:00'),
        isLate: true,
        lateMinutes: 12,
        attendancePunctuality: 'LATE',
        recordedBy: 'student',
      },
    },
    // TIDAK_HADIR (ABSENT): tidak absen sampai jadwal selesai 10:00 WIB dan tanpa izin disetujui
    {
      id: rplAbsentId,
      data: {
        id: rplAbsentId,
        sessionId: SEED_IDS.sessions.rplW1P1,
        namaPraktikum: 'Seed Praktikum Mobile — Pertemuan 1',
        topikMateri: 'Modul 1: Arsitektur Expo Router & Firestore',
        studentId: SEED_IDS.users.praktikanA3,
        studentName: 'Seed Praktikan A3',
        studentNim: '24060124120103',
        studentClass: 'A',
        statusKehadiran: 'TIDAK_HADIR',
        catatan: 'Dicatat otomatis tidak hadir setelah jadwal sesi berakhir.',
        timestamp: tsWib('2026-12-01T10:00:05+07:00'),
        waktuPresensi: 'Tidak Hadir',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.rpl,
        location: null,
        locationAccuracyMeters: null,
        distanceMeters: null,
        locationCapturedAt: null,
        isLate: false,
        lateMinutes: 0,
        attendancePunctuality: 'ABSENT',
        recordedBy: 'system_auto_close',
      },
    },
    // HADIR LATE Jarkom: jadwal mulai 09:00, batas toleransi 09:15, presensi 09:25 -> terlambat 10 menit
    {
      id: jarkomLateId,
      data: {
        id: jarkomLateId,
        sessionId: SEED_IDS.sessions.jarkomW1P1,
        namaPraktikum: 'Seed Praktikum Jarkom — Pertemuan 1',
        topikMateri: 'Modul 1: Routing Dinamis & Analisis Paket',
        studentId: SEED_IDS.users.praktikanB1,
        studentName: 'Seed Praktikan B1',
        studentNim: '24060124120201',
        studentClass: 'B',
        statusKehadiran: 'HADIR',
        catatan: '',
        timestamp: tsWib('2026-12-01T09:25:00+07:00'),
        waktuPresensi: '09:25:00 WIB',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.jarkom,
        location: geoPoint(-7.05604, 110.4393),
        locationAccuracyMeters: 15,
        distanceMeters: 3.1,
        locationCapturedAt: tsWib('2026-12-01T09:25:00+07:00'),
        isLate: true,
        lateMinutes: 10,
        attendancePunctuality: 'LATE',
        recordedBy: 'student',
      },
    },
    // TIDAK_HADIR (ABSENT) Jarkom: tidak absen sampai jadwal selesai 11:00 WIB
    {
      id: jarkomAbsentId,
      data: {
        id: jarkomAbsentId,
        sessionId: SEED_IDS.sessions.jarkomW1P1,
        namaPraktikum: 'Seed Praktikum Jarkom — Pertemuan 1',
        topikMateri: 'Modul 1: Routing Dinamis & Analisis Paket',
        studentId: SEED_IDS.users.praktikanB2,
        studentName: 'Seed Praktikan B2',
        studentNim: '24060124120202',
        studentClass: 'B',
        statusKehadiran: 'TIDAK_HADIR',
        catatan: 'Dicatat otomatis tidak hadir setelah jadwal sesi berakhir.',
        timestamp: tsWib('2026-12-01T11:00:05+07:00'),
        waktuPresensi: 'Tidak Hadir',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.jarkom,
        location: null,
        locationAccuracyMeters: null,
        distanceMeters: null,
        locationCapturedAt: null,
        isLate: false,
        lateMinutes: 0,
        attendancePunctuality: 'ABSENT',
        recordedBy: 'system_auto_close',
      },
    },
  ];

  return attendances.map((item) => ({
    id: item.id,
    path: `attendances/${item.id}`,
    data: item.data,
  }));
};

/**
 * 5. Fixture koleksi `leave_requests` (ID deterministik `${sessionId}_${uid}`, status pending/approved/rejected).
 */
export const buildLeaveRequestRecords = () => {
  const pendingId = `${SEED_IDS.sessions.rplW1P2}_${SEED_IDS.users.praktikanA1}`;
  const approvedId = `${SEED_IDS.sessions.rplW2P3}_${SEED_IDS.users.praktikanA2}`;
  const rejectedId = `${SEED_IDS.sessions.jarkomW1P1}_${SEED_IDS.users.praktikanB2}`;

  const leaves = [
    {
      id: pendingId,
      data: {
        studentId: SEED_IDS.users.praktikanA1,
        studentName: 'Seed Praktikan A1',
        studentNim: '24060124120101',
        sessionId: SEED_IDS.sessions.rplW1P2,
        sessionName: 'Seed Praktikum Mobile — Pertemuan 2',
        reason: 'Izin tidak hadir karena harus mengikuti pemeriksaan kesehatan di klinik kampus.',
        aiCategory: 'netral',
        aiStatus: 'predicted',
        aiExperimental: true,
        aiScoreType: 'decision_margin',
        status: 'pending',
        reviewedBy: null,
        reviewedByUid: null,
        reviewedAt: null,
        createdAt: tsWib('2026-12-03T12:40:00+07:00'),
      },
    },
    {
      id: approvedId,
      data: {
        studentId: SEED_IDS.users.praktikanA2,
        studentName: 'Seed Praktikan A2',
        studentNim: '24060124120102',
        sessionId: SEED_IDS.sessions.rplW2P3,
        sessionName: 'Seed Praktikum Mobile — Pertemuan 3',
        reason: 'Izin mewakili fakultas pada lomba pemrograman tingkat nasional.',
        aiCategory: 'positif',
        aiStatus: 'predicted',
        aiExperimental: true,
        aiScoreType: 'decision_margin',
        status: 'approved',
        reviewedBy: 'Seed Asprak RPL',
        reviewedByUid: SEED_IDS.users.asprak,
        reviewedAt: tsWib('2026-12-03T13:10:00+07:00'),
        createdAt: tsWib('2026-12-03T12:50:00+07:00'),
      },
    },
    {
      id: rejectedId,
      data: {
        studentId: SEED_IDS.users.praktikanB2,
        studentName: 'Seed Praktikan B2',
        studentNim: '24060124120202',
        sessionId: SEED_IDS.sessions.jarkomW1P1,
        sessionName: 'Seed Praktikum Jarkom — Pertemuan 1',
        reason: 'Bangun kesiangan dan lupa membawa perlengkapan praktikum.',
        aiCategory: 'negatif',
        aiStatus: 'predicted',
        aiExperimental: true,
        aiScoreType: 'decision_margin',
        status: 'rejected',
        reviewedBy: 'Seed Asprak RPL',
        reviewedByUid: SEED_IDS.users.asprak,
        reviewedAt: tsWib('2026-12-01T09:30:00+07:00'),
        createdAt: tsWib('2026-12-01T09:10:00+07:00'),
      },
    },
  ];

  return leaves.map((item) => ({
    id: item.id,
    path: `leave_requests/${item.id}`,
    data: item.data,
  }));
};

/**
 * 6. Fixture koleksi `fines` (ID deterministik `${sessionId}_${uid}`, status pending/success/failed).
 */
export const buildFineRecords = () => {
  const pendingFineId = `${SEED_IDS.sessions.rplW1P1}_${SEED_IDS.users.praktikanA2}`;
  const paidFineId = `${SEED_IDS.sessions.jarkomW1P1}_${SEED_IDS.users.praktikanB1}`;
  const failedFineId = `${SEED_IDS.sessions.rplW1P2}_${SEED_IDS.users.praktikanA1}`;

  const fines = [
    {
      id: pendingFineId,
      data: {
        id: pendingFineId,
        attendanceId: pendingFineId,
        sessionId: SEED_IDS.sessions.rplW1P1,
        sessionName: 'Seed Praktikum Mobile — Pertemuan 1',
        labId: SEED_IDS.labs.rpl,
        labName: 'Seed Lab RPL 1',
        studentId: SEED_IDS.users.praktikanA2,
        studentName: 'Seed Praktikan A2',
        studentNim: '24060124120102',
        studentClass: 'A',
        lateMinutes: 12,
        gracePeriodMinutes: 15,
        amount: 10000,
        paymentStatus: 'pending',
        latestOrderId: SEED_IDS.transactions.pending,
        latestInvoiceId: 'seed_inv_pending_001',
        latestInvoiceUrl: 'https://checkout-staging.xendit.co/web/seed-pending-001',
        paidAt: null,
        createdAt: tsWib('2026-12-01T08:28:00+07:00'),
        updatedAt: tsWib('2026-12-01T08:30:00+07:00'),
      },
    },
    {
      id: paidFineId,
      data: {
        id: paidFineId,
        attendanceId: paidFineId,
        sessionId: SEED_IDS.sessions.jarkomW1P1,
        sessionName: 'Seed Praktikum Jarkom — Pertemuan 1',
        labId: SEED_IDS.labs.jarkom,
        labName: 'Seed Lab Jarkom 1',
        studentId: SEED_IDS.users.praktikanB1,
        studentName: 'Seed Praktikan B1',
        studentNim: '24060124120201',
        studentClass: 'B',
        lateMinutes: 10,
        gracePeriodMinutes: 15,
        amount: 15000,
        paymentStatus: 'success',
        latestOrderId: SEED_IDS.transactions.paid,
        latestInvoiceId: 'seed_inv_paid_001',
        latestInvoiceUrl: 'https://checkout-staging.xendit.co/web/seed-paid-001',
        paidAt: tsWib('2026-12-01T10:15:00+07:00'),
        createdAt: tsWib('2026-12-01T09:26:00+07:00'),
        updatedAt: tsWib('2026-12-01T10:15:00+07:00'),
      },
    },
    {
      id: failedFineId,
      data: {
        id: failedFineId,
        attendanceId: failedFineId,
        sessionId: SEED_IDS.sessions.rplW1P2,
        sessionName: 'Seed Praktikum Mobile — Pertemuan 2',
        labId: SEED_IDS.labs.rpl,
        labName: 'Seed Lab RPL 1',
        studentId: SEED_IDS.users.praktikanA1,
        studentName: 'Seed Praktikan A1',
        studentNim: '24060124120101',
        studentClass: 'A',
        lateMinutes: 8,
        gracePeriodMinutes: 15,
        amount: 10000,
        paymentStatus: 'failed',
        latestOrderId: SEED_IDS.transactions.failed,
        latestInvoiceId: 'seed_inv_failed_001',
        latestInvoiceUrl: 'https://checkout-staging.xendit.co/web/seed-failed-001',
        paidAt: null,
        createdAt: tsWib('2026-11-30T14:00:00+07:00'),
        updatedAt: tsWib('2026-11-30T15:00:00+07:00'),
      },
    },
  ];

  return fines.map((fine) => ({
    id: fine.id,
    path: `fines/${fine.id}`,
    data: fine.data,
  }));
};

/**
 * 7. Fixture koleksi `payment_transactions` (riwayat invoice Xendit Test Mode yang merujuk pada `fines`).
 */
export const buildPaymentTransactionRecords = () => {
  const pendingFineId = `${SEED_IDS.sessions.rplW1P1}_${SEED_IDS.users.praktikanA2}`;
  const paidFineId = `${SEED_IDS.sessions.jarkomW1P1}_${SEED_IDS.users.praktikanB1}`;
  const failedFineId = `${SEED_IDS.sessions.rplW1P2}_${SEED_IDS.users.praktikanA1}`;

  const transactions = [
    {
      id: SEED_IDS.transactions.pending,
      data: {
        externalId: SEED_IDS.transactions.pending,
        xenditInvoiceId: 'seed_inv_pending_001',
        fineId: pendingFineId,
        sessionId: SEED_IDS.sessions.rplW1P1,
        sessionName: 'Seed Praktikum Mobile — Pertemuan 1',
        labName: 'Seed Lab RPL 1',
        studentId: SEED_IDS.users.praktikanA2,
        studentName: 'Seed Praktikan A2',
        amount: 10000,
        status: 'pending',
        xenditStatus: 'PENDING',
        paymentMethod: null,
        paymentChannel: null,
        invoiceUrl: 'https://checkout-staging.xendit.co/web/seed-pending-001',
        billedAt: tsWib('2026-12-01T08:30:00+07:00'),
        paidAt: null,
        expiresAt: tsWib('2026-12-02T08:30:00+07:00'),
        createdAt: tsWib('2026-12-01T08:30:00+07:00'),
        updatedAt: tsWib('2026-12-01T08:30:00+07:00'),
      },
    },
    {
      id: SEED_IDS.transactions.paid,
      data: {
        externalId: SEED_IDS.transactions.paid,
        xenditInvoiceId: 'seed_inv_paid_001',
        fineId: paidFineId,
        sessionId: SEED_IDS.sessions.jarkomW1P1,
        sessionName: 'Seed Praktikum Jarkom — Pertemuan 1',
        labName: 'Seed Lab Jarkom 1',
        studentId: SEED_IDS.users.praktikanB1,
        studentName: 'Seed Praktikan B1',
        amount: 15000,
        status: 'success',
        xenditStatus: 'PAID',
        paymentMethod: 'EWALLET',
        paymentChannel: 'QRIS',
        invoiceUrl: 'https://checkout-staging.xendit.co/web/seed-paid-001',
        billedAt: tsWib('2026-12-01T09:30:00+07:00'),
        paidAt: tsWib('2026-12-01T10:15:00+07:00'),
        expiresAt: tsWib('2026-12-02T09:30:00+07:00'),
        createdAt: tsWib('2026-12-01T09:30:00+07:00'),
        updatedAt: tsWib('2026-12-01T10:15:00+07:00'),
      },
    },
    {
      id: SEED_IDS.transactions.failed,
      data: {
        externalId: SEED_IDS.transactions.failed,
        xenditInvoiceId: 'seed_inv_failed_001',
        fineId: failedFineId,
        sessionId: SEED_IDS.sessions.rplW1P2,
        sessionName: 'Seed Praktikum Mobile — Pertemuan 2',
        labName: 'Seed Lab RPL 1',
        studentId: SEED_IDS.users.praktikanA1,
        studentName: 'Seed Praktikan A1',
        amount: 10000,
        status: 'failed',
        xenditStatus: 'EXPIRED',
        paymentMethod: null,
        paymentChannel: null,
        invoiceUrl: 'https://checkout-staging.xendit.co/web/seed-failed-001',
        billedAt: tsWib('2026-11-30T14:00:00+07:00'),
        paidAt: null,
        expiresAt: tsWib('2026-11-30T15:00:00+07:00'),
        createdAt: tsWib('2026-11-30T14:00:00+07:00'),
        updatedAt: tsWib('2026-11-30T15:00:00+07:00'),
      },
    },
  ];

  return transactions.map((tx) => ({
    id: tx.id,
    path: `payment_transactions/${tx.id}`,
    data: tx.data,
  }));
};

/**
 * 8. Fixture koleksi `users/{uid}/push_tokens` dan `device_push_tokens`.
 */
export const buildPushTokenRecords = () => {
  const updatedAt = tsWib('2026-12-01T08:50:00+07:00');
  const seedDevices = [
    {
      uid: SEED_IDS.users.praktikanA1,
      docId: 'ExponentPushToken_seed-praktikan-a1_',
      token: 'ExponentPushToken[seed-praktikan-a1]',
      platform: 'android',
      kelas: 'A',
      roles: ['praktikan'],
      deviceName: 'Seed Android Praktikan A1',
    },
    {
      uid: SEED_IDS.users.asprak,
      docId: 'ExponentPushToken_seed-asprak-1_',
      token: 'ExponentPushToken[seed-asprak-1]',
      platform: 'android',
      kelas: '',
      roles: ['asisten'],
      deviceName: 'Seed Android Asprak RPL',
    },
  ];

  const records = [];
  for (const device of seedDevices) {
    records.push({
      id: device.docId,
      path: `users/${device.uid}/push_tokens/${device.docId}`,
      data: {
        uid: device.uid,
        token: device.token,
        platform: device.platform,
        deviceName: device.deviceName,
        updatedAt,
      },
    });
    records.push({
      id: device.docId,
      path: `device_push_tokens/${device.docId}`,
      data: {
        uid: device.uid,
        token: device.token,
        platform: device.platform,
        kelas: device.kelas,
        roles: device.roles,
        deviceName: device.deviceName,
        updatedAt,
      },
    });
  }

  return records;
};
