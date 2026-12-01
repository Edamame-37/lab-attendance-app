/**
 * @file seeder/lib/seedFixtures.mjs
 * @description Sumber kebenaran tunggal (single source of truth) data seed terelasi untuk seluruh
 * koleksi Cloud Firestore pada proyek Presensi Praktikum Mobile.
 *
 * Seluruh field, tipe data (GeoPoint/Timestamp), dan ID deterministik (`${sessionId}_${uid}`)
 * disusun 100% selaras dengan kontrak `firestore.rules` dan `src/types/index.ts`.
 */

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
    praktikanB1: 'seed-praktikan-b1',
  },
  labs: {
    rpl: 'seed-lab-rpl-01',
    jarkom: 'seed-lab-jarkom-01',
  },
  sessions: {
    rplOpen: 'seed-sesi-rpl-open',
    rplClosed: 'seed-sesi-rpl-closed',
    jarkomDone: 'seed-sesi-jarkom-done',
  },
  transactions: {
    paid: 'SEED-FINE-PAID-001',
    pending: 'SEED-FINE-PENDING-001',
    failed: 'SEED-FINE-FAILED-001',
  },
};

const BASE_TIME_MS = Date.UTC(2026, 11, 1, 8, 0, 0);
const tsOffset = (minutesOffset) => timestamp(new Date(BASE_TIME_MS + minutesOffset * 60_000));

/**
 * 1. Fixture koleksi `users` (Aslab, Asprak, dan 3 Praktikan pada kelas A & B).
 */
export const buildUserRecords = () => {
  const createdAt = tsOffset(0);
  const users = [
    {
      id: SEED_IDS.users.aslab,
      password: 'seedpassword123',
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
      password: 'seedpassword123',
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
      password: 'seedpassword123',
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
      password: 'seedpassword123',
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
      id: SEED_IDS.users.praktikanB1,
      password: 'seedpassword123',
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
  ];

  return users.map((u) => ({
    id: u.id,
    path: `users/${u.id}`,
    password: u.password,
    data: u.data,
  }));
};

/**
 * 2. Fixture koleksi `labs` (koordinat kampus UNDIP, radius 50m, grace period 15m, denda Rp10.000).
 */
export const buildLabRecords = () => {
  const createdAt = tsOffset(5);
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
        address: 'Gedung E Lantai 2, FSM UNDIP Semarang',
        aslabId: SEED_IDS.users.aslab,
        asprakIds: [SEED_IDS.users.asprak],
        asprakMembers: [asprakMember],
        studentIds: [SEED_IDS.users.praktikanA1, SEED_IDS.users.praktikanA2],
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
        address: 'Bundaran UNDIP, Tembalang, Semarang',
        aslabId: SEED_IDS.users.aslab,
        asprakIds: [SEED_IDS.users.asprak],
        asprakMembers: [asprakMember],
        studentIds: [SEED_IDS.users.praktikanB1],
        studentMembers: [
          {
            uid: SEED_IDS.users.praktikanB1,
            nama: 'Seed Praktikan B1',
            nomorInduk: '24060124120201',
            kelas: 'B',
            email: 'seed.praktikan.b1@praktikum.test',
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
 * 3. Fixture koleksi `sessions` (mencakup 3 status resmi: DIBUKA/open, DITUTUP/closed, SELESAI/closed).
 */
export const buildSessionRecords = () => {
  const createdAt = tsOffset(10);
  const sessions = [
    {
      id: SEED_IDS.sessions.rplOpen,
      data: {
        kodeMataKuliah: 'PPK-2026',
        namaPraktikum: 'Seed Praktikum Mobile Modul 4',
        topikMateri: 'Integrasi Lokasi GPS & Notifikasi',
        kelas: 'A',
        labId: SEED_IDS.labs.rpl,
        ruangLab: 'Seed Lab RPL 1',
        hari: 'Selasa',
        jamMulai: '08:00',
        jamSelesai: '10:30',
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'open',
        statusSesi: 'DIBUKA',
        catatanPembuka: 'Harap presensi maksimal 15 menit setelah sesi dibuka.',
        waktuBuka: tsOffset(15),
        waktuTutup: null,
        daftarPeserta: [SEED_IDS.users.praktikanA1, SEED_IDS.users.praktikanA2],
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        createdAt,
        updatedAt: tsOffset(15),
      },
    },
    {
      id: SEED_IDS.sessions.rplClosed,
      data: {
        kodeMataKuliah: 'PPK-2026',
        namaPraktikum: 'Seed Praktikum Mobile Modul 5',
        topikMateri: 'Pembayaran Denda Xendit Test Mode',
        kelas: 'A',
        labId: SEED_IDS.labs.rpl,
        ruangLab: 'Seed Lab RPL 1',
        hari: 'Kamis',
        jamMulai: '13:00',
        jamSelesai: '15:30',
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'closed',
        statusSesi: 'DITUTUP',
        catatanPembuka: '',
        waktuBuka: null,
        waktuTutup: null,
        daftarPeserta: [SEED_IDS.users.praktikanA1, SEED_IDS.users.praktikanA2],
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
        createdAt,
        updatedAt: createdAt,
      },
    },
    {
      id: SEED_IDS.sessions.jarkomDone,
      data: {
        kodeMataKuliah: 'JARKOM-2026',
        namaPraktikum: 'Seed Praktikum Jarkom Modul 3',
        topikMateri: 'Routing Dinamis & Analisis Paket',
        kelas: 'B',
        labId: SEED_IDS.labs.jarkom,
        ruangLab: 'Seed Lab Jarkom 1',
        hari: 'Senin',
        jamMulai: '10:00',
        jamSelesai: '12:00',
        namaAsisten: 'Seed Asprak RPL',
        asistenId: SEED_IDS.users.asprak,
        status: 'closed',
        statusSesi: 'SELESAI',
        catatanPembuka: 'Sesi praktikum telah berakhir.',
        waktuBuka: tsOffset(-120),
        waktuTutup: tsOffset(-10),
        daftarPeserta: [SEED_IDS.users.praktikanB1],
        gracePeriodMinutes: 15,
        lateFineAmount: 15000,
        createdAt: tsOffset(-130),
        updatedAt: tsOffset(-10),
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
 * 4. Fixture koleksi `attendances` (ID deterministik `${sessionId}_${uid}`, contoh ON_TIME & LATE).
 */
export const buildAttendanceRecords = () => {
  const onTimeId = `${SEED_IDS.sessions.rplOpen}_${SEED_IDS.users.praktikanA1}`;
  const lateId = `${SEED_IDS.sessions.rplOpen}_${SEED_IDS.users.praktikanA2}`;
  const lateJarkomId = `${SEED_IDS.sessions.jarkomDone}_${SEED_IDS.users.praktikanB1}`;

  const attendances = [
    {
      id: onTimeId,
      data: {
        id: onTimeId,
        sessionId: SEED_IDS.sessions.rplOpen,
        namaPraktikum: 'Seed Praktikum Mobile Modul 4',
        topikMateri: 'Integrasi Lokasi GPS & Notifikasi',
        studentId: SEED_IDS.users.praktikanA1,
        studentName: 'Seed Praktikan A1',
        studentNim: '24060124120101',
        studentClass: 'A',
        statusKehadiran: 'HADIR',
        catatan: '',
        timestamp: tsOffset(20),
        waktuPresensi: '08:20:00 WIB',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.rpl,
        location: geoPoint(-7.05192, 110.44081),
        locationAccuracyMeters: 12,
        distanceMeters: 2.5,
        locationCapturedAt: tsOffset(20),
        isLate: false,
        lateMinutes: 0,
        attendancePunctuality: 'ON_TIME',
      },
    },
    {
      id: lateId,
      data: {
        id: lateId,
        sessionId: SEED_IDS.sessions.rplOpen,
        namaPraktikum: 'Seed Praktikum Mobile Modul 4',
        topikMateri: 'Integrasi Lokasi GPS & Notifikasi',
        studentId: SEED_IDS.users.praktikanA2,
        studentName: 'Seed Praktikan A2',
        studentNim: '24060124120102',
        studentClass: 'A',
        statusKehadiran: 'HADIR',
        catatan: 'Terlambat karena hujan deras.',
        timestamp: tsOffset(42),
        waktuPresensi: '08:42:00 WIB',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.rpl,
        location: geoPoint(-7.05195, 110.44085),
        locationAccuracyMeters: 18,
        distanceMeters: 7.8,
        locationCapturedAt: tsOffset(42),
        isLate: true,
        lateMinutes: 12,
        attendancePunctuality: 'LATE',
      },
    },
    {
      id: lateJarkomId,
      data: {
        id: lateJarkomId,
        sessionId: SEED_IDS.sessions.jarkomDone,
        namaPraktikum: 'Seed Praktikum Jarkom Modul 3',
        topikMateri: 'Routing Dinamis & Analisis Paket',
        studentId: SEED_IDS.users.praktikanB1,
        studentName: 'Seed Praktikan B1',
        studentNim: '24060124120201',
        studentClass: 'B',
        statusKehadiran: 'HADIR',
        catatan: '',
        timestamp: tsOffset(-95),
        waktuPresensi: '10:25:00 WIB',
        tanggal: '2026-12-01',
        labId: SEED_IDS.labs.jarkom,
        location: geoPoint(-7.05604, 110.4393),
        locationAccuracyMeters: 15,
        distanceMeters: 3.1,
        locationCapturedAt: tsOffset(-95),
        isLate: true,
        lateMinutes: 10,
        attendancePunctuality: 'LATE',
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
  const pendingId = `${SEED_IDS.sessions.rplOpen}_${SEED_IDS.users.praktikanA1}`;
  const approvedId = `${SEED_IDS.sessions.rplClosed}_${SEED_IDS.users.praktikanA2}`;
  const rejectedId = `${SEED_IDS.sessions.jarkomDone}_${SEED_IDS.users.praktikanB1}`;

  const leaves = [
    {
      id: pendingId,
      data: {
        studentId: SEED_IDS.users.praktikanA1,
        studentName: 'Seed Praktikan A1',
        studentNim: '24060124120101',
        sessionId: SEED_IDS.sessions.rplOpen,
        sessionName: 'Seed Praktikum Mobile Modul 4',
        reason: 'Izin tidak hadir karena harus mengikuti pemeriksaan kesehatan di klinik kampus.',
        aiCategory: 'netral',
        aiStatus: 'predicted',
        aiExperimental: true,
        aiScoreType: 'decision_margin',
        status: 'pending',
        reviewedBy: null,
        reviewedByUid: null,
        reviewedAt: null,
        createdAt: tsOffset(22),
      },
    },
    {
      id: approvedId,
      data: {
        studentId: SEED_IDS.users.praktikanA2,
        studentName: 'Seed Praktikan A2',
        studentNim: '24060124120102',
        sessionId: SEED_IDS.sessions.rplClosed,
        sessionName: 'Seed Praktikum Mobile Modul 5',
        reason: 'Izin mewakili fakultas pada lomba pemrograman tingkat nasional.',
        aiCategory: 'positif',
        aiStatus: 'predicted',
        aiExperimental: true,
        aiScoreType: 'decision_margin',
        status: 'approved',
        reviewedBy: 'Seed Asprak RPL',
        reviewedByUid: SEED_IDS.users.asprak,
        reviewedAt: tsOffset(30),
        createdAt: tsOffset(18),
      },
    },
    {
      id: rejectedId,
      data: {
        studentId: SEED_IDS.users.praktikanB1,
        studentName: 'Seed Praktikan B1',
        studentNim: '24060124120201',
        sessionId: SEED_IDS.sessions.jarkomDone,
        sessionName: 'Seed Praktikum Jarkom Modul 3',
        reason: 'Bangun kesiangan dan lupa membawa perlengkapan praktikum.',
        aiCategory: 'negatif',
        aiStatus: 'predicted',
        aiExperimental: true,
        aiScoreType: 'decision_margin',
        status: 'rejected',
        reviewedBy: 'Seed Asprak RPL',
        reviewedByUid: SEED_IDS.users.asprak,
        reviewedAt: tsOffset(-80),
        createdAt: tsOffset(-90),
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
  const pendingFineId = `${SEED_IDS.sessions.rplOpen}_${SEED_IDS.users.praktikanA2}`;
  const paidFineId = `${SEED_IDS.sessions.jarkomDone}_${SEED_IDS.users.praktikanB1}`;
  const failedFineId = `${SEED_IDS.sessions.rplClosed}_${SEED_IDS.users.praktikanA1}`;

  const fines = [
    {
      id: pendingFineId,
      data: {
        id: pendingFineId,
        attendanceId: pendingFineId,
        sessionId: SEED_IDS.sessions.rplOpen,
        sessionName: 'Seed Praktikum Mobile Modul 4',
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
        createdAt: tsOffset(43),
        updatedAt: tsOffset(45),
      },
    },
    {
      id: paidFineId,
      data: {
        id: paidFineId,
        attendanceId: paidFineId,
        sessionId: SEED_IDS.sessions.jarkomDone,
        sessionName: 'Seed Praktikum Jarkom Modul 3',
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
        paidAt: tsOffset(-60),
        createdAt: tsOffset(-94),
        updatedAt: tsOffset(-60),
      },
    },
    {
      id: failedFineId,
      data: {
        id: failedFineId,
        attendanceId: failedFineId,
        sessionId: SEED_IDS.sessions.rplClosed,
        sessionName: 'Seed Praktikum Mobile Modul 5',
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
        createdAt: tsOffset(-200),
        updatedAt: tsOffset(-140),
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
  const pendingFineId = `${SEED_IDS.sessions.rplOpen}_${SEED_IDS.users.praktikanA2}`;
  const paidFineId = `${SEED_IDS.sessions.jarkomDone}_${SEED_IDS.users.praktikanB1}`;
  const failedFineId = `${SEED_IDS.sessions.rplClosed}_${SEED_IDS.users.praktikanA1}`;

  const transactions = [
    {
      id: SEED_IDS.transactions.pending,
      data: {
        externalId: SEED_IDS.transactions.pending,
        xenditInvoiceId: 'seed_inv_pending_001',
        fineId: pendingFineId,
        sessionId: SEED_IDS.sessions.rplOpen,
        sessionName: 'Seed Praktikum Mobile Modul 4',
        labName: 'Seed Lab RPL 1',
        studentId: SEED_IDS.users.praktikanA2,
        studentName: 'Seed Praktikan A2',
        amount: 10000,
        status: 'pending',
        xenditStatus: 'PENDING',
        paymentMethod: null,
        paymentChannel: null,
        invoiceUrl: 'https://checkout-staging.xendit.co/web/seed-pending-001',
        billedAt: tsOffset(45),
        paidAt: null,
        expiresAt: tsOffset(45 + 1440),
        createdAt: tsOffset(45),
        updatedAt: tsOffset(45),
      },
    },
    {
      id: SEED_IDS.transactions.paid,
      data: {
        externalId: SEED_IDS.transactions.paid,
        xenditInvoiceId: 'seed_inv_paid_001',
        fineId: paidFineId,
        sessionId: SEED_IDS.sessions.jarkomDone,
        sessionName: 'Seed Praktikum Jarkom Modul 3',
        labName: 'Seed Lab Jarkom 1',
        studentId: SEED_IDS.users.praktikanB1,
        studentName: 'Seed Praktikan B1',
        amount: 15000,
        status: 'success',
        xenditStatus: 'PAID',
        paymentMethod: 'EWALLET',
        paymentChannel: 'QRIS',
        invoiceUrl: 'https://checkout-staging.xendit.co/web/seed-paid-001',
        billedAt: tsOffset(-90),
        paidAt: tsOffset(-60),
        expiresAt: tsOffset(-90 + 1440),
        createdAt: tsOffset(-90),
        updatedAt: tsOffset(-60),
      },
    },
    {
      id: SEED_IDS.transactions.failed,
      data: {
        externalId: SEED_IDS.transactions.failed,
        xenditInvoiceId: 'seed_inv_failed_001',
        fineId: failedFineId,
        sessionId: SEED_IDS.sessions.rplClosed,
        sessionName: 'Seed Praktikum Mobile Modul 5',
        labName: 'Seed Lab RPL 1',
        studentId: SEED_IDS.users.praktikanA1,
        studentName: 'Seed Praktikan A1',
        amount: 10000,
        status: 'failed',
        xenditStatus: 'EXPIRED',
        paymentMethod: null,
        paymentChannel: null,
        invoiceUrl: 'https://checkout-staging.xendit.co/web/seed-failed-001',
        billedAt: tsOffset(-200),
        paidAt: null,
        expiresAt: tsOffset(-140),
        createdAt: tsOffset(-200),
        updatedAt: tsOffset(-140),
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
  const updatedAt = tsOffset(50);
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
