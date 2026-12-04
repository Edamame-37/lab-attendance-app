/**
 * @file tests/attendanceReconciliation.test.js
 * @description Unit test untuk rekonsiliasi ketidakhadiran otomatis di backend.
 */

const {
  reconcileExpiredSession,
  reconcileExpiredSessions,
} = require('../backend/src/attendanceReconciliation');

const NOW = new Date('2026-12-04T17:30:00+07:00').getTime();

function makeTimestamp(ms) {
  return {
    toMillis: () => ms,
  };
}

function createFakeAdminDb(initialCollections = {}) {
  const store = new Map();
  Object.entries(initialCollections).forEach(([collectionName, docs]) => {
    const colMap = new Map();
    Object.entries(docs || {}).forEach(([docId, data]) => {
      colMap.set(docId, { ...data });
    });
    store.set(collectionName, colMap);
  });

  const getColMap = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };

  const makeDocRef = (collectionName, docId) => ({
    id: docId,
    async get() {
      const data = getColMap(collectionName).get(docId);
      return {
        id: docId,
        exists: data !== undefined,
        data: () => (data ? { ...data } : undefined),
        ref: makeDocRef(collectionName, docId),
      };
    },
    async set(payload, options = {}) {
      const col = getColMap(collectionName);
      const prev = options.merge ? col.get(docId) || {} : {};
      col.set(docId, { ...prev, ...payload });
    },
  });

  const db = {
    collection(collectionName) {
      const filters = [];
      const queryObj = {
        doc: (docId) => makeDocRef(collectionName, docId),
        where(field, op, value) {
          filters.push({ field, op, value });
          return queryObj;
        },
        async get() {
          const col = getColMap(collectionName);
          const docs = [];
          for (const [docId, data] of col.entries()) {
            const matched = filters.every(({ field, op, value }) => {
              const raw = data[field];
              const lhs = raw && typeof raw.toMillis === 'function' ? raw.toMillis() : raw;
              const rhs = value && typeof value.toMillis === 'function' ? value.toMillis() : value;
              if (op === '>=') return lhs >= rhs;
              if (op === '<=') return lhs <= rhs;
              if (op === '==') return lhs === rhs;
              return false;
            });
            if (matched) {
              docs.push({
                id: docId,
                exists: true,
                data: () => ({ ...data }),
                ref: makeDocRef(collectionName, docId),
              });
            }
          }
          return { size: docs.length, docs };
        },
      };
      return queryObj;
    },
    async runTransaction(callback) {
      const pendingWrites = [];
      const tx = {
        get: (ref) => ref.get(),
        create(ref, data) {
          pendingWrites.push({ ref, data });
        },
      };
      const result = await callback(tx);
      for (const { ref, data } of pendingWrites) {
        const snap = await ref.get();
        if (snap.exists) {
          throw new Error(`Dokumen ${ref.id} sudah ada.`);
        }
        await ref.set(data);
      }
      return result;
    },
    _store: store,
  };

  return db;
}

const FieldValue = {
  serverTimestamp: () => ({ __serverTimestamp: true }),
};

const Timestamp = {
  fromMillis: (ms) => makeTimestamp(ms),
};

describe('backend attendance reconciliation', () => {
  test('sesi yang belum berakhir tidak diproses dan tidak mengubah data', async () => {
    const adminDb = createFakeAdminDb({
      users: {
        'stu-1': { nama: 'Budi', nomorInduk: '2401', kelas: 'A', roles: ['praktikan'], accountStatus: 'active' },
      },
      sessions: {
        'sesi-future': {
          namaPraktikum: 'Struktur Data',
          kelas: 'A',
          labId: 'lab-b',
          status: 'open',
          statusSesi: 'DIBUKA',
          daftarPesertaIds: ['stu-1'],
          jadwalMulaiAt: makeTimestamp(NOW + 60_000),
          jadwalSelesaiAt: makeTimestamp(NOW + 3_600_000),
        },
      },
    });

    const sessionSnap = await adminDb.collection('sessions').doc('sesi-future').get();
    const result = await reconcileExpiredSession({
      adminDb,
      FieldValue,
      sessionSnapshot: sessionSnap,
      nowMs: NOW,
    });

    expect(result).toEqual({
      sessionId: 'sesi-future',
      processed: false,
      recordedCount: 0,
      skippedCount: 0,
    });
    expect(adminDb._store.get('attendances')?.size || 0).toBe(0);
    expect(adminDb._store.get('sessions').get('sesi-future').statusSesi).toBe('DIBUKA');
  });

  test('mencatat ABSENT bagi peserta tanpa presensi, menjaga presensi/izin approved, dan menutup sesi sesuai Rules', async () => {
    const endedAt = NOW - 15 * 60_000;
    const adminDb = createFakeAdminDb({
      users: {
        'stu-absent': { nama: 'Siti', nomorInduk: '2401', kelas: 'A', roles: ['praktikan'], accountStatus: 'active' },
        'stu-present': { nama: 'Andi', nomorInduk: '2402', kelas: 'A', roles: ['praktikan'], accountStatus: 'active' },
        'stu-leave': { nama: 'Rina', nomorInduk: '2403', kelas: 'A', roles: ['praktikan'], accountStatus: 'active' },
        'stu-suspended': { nama: 'Nonaktif', nomorInduk: '2404', kelas: 'A', roles: ['praktikan'], accountStatus: 'suspended' },
      },
      sessions: {
        'sesi-1': {
          namaPraktikum: 'Basis Data',
          topikMateri: 'SQL Join',
          kelas: 'A',
          labId: 'lab-c',
          tanggalPraktikum: '2026-12-04',
          status: 'open',
          statusSesi: 'DIBUKA',
          daftarPesertaIds: ['stu-absent', 'stu-present', 'stu-leave', 'stu-suspended'],
          jadwalMulaiAt: makeTimestamp(endedAt - 7_200_000),
          jadwalSelesaiAt: makeTimestamp(endedAt),
        },
      },
      attendances: {
        'sesi-1_stu-present': {
          id: 'sesi-1_stu-present',
          statusKehadiran: 'HADIR',
          attendancePunctuality: 'ON_TIME',
        },
      },
      leave_requests: {
        'sesi-1_stu-leave': {
          status: 'approved',
        },
      },
    });

    const summary = await reconcileExpiredSessions({
      adminDb,
      FieldValue,
      Timestamp,
      nowMs: NOW,
    });

    expect(summary).toEqual({
      scannedCount: 1,
      processedCount: 1,
      recordedCount: 1,
      skippedCount: 3,
    });

    const absentDoc = adminDb._store.get('attendances').get('sesi-1_stu-absent');
    expect(absentDoc).toMatchObject({
      id: 'sesi-1_stu-absent',
      sessionId: 'sesi-1',
      studentId: 'stu-absent',
      statusKehadiran: 'TIDAK_HADIR',
      attendancePunctuality: 'ABSENT',
      isLate: false,
      lateMinutes: 0,
      recordedBy: 'system_auto_close',
      waktuPresensi: 'Tidak Hadir',
      tanggal: '2026-12-04',
      labId: 'lab-c',
      location: null,
      locationAccuracyMeters: null,
      distanceMeters: null,
      locationCapturedAt: null,
    });

    // Pastikan dokumen hadir dan izin approved tidak ditimpa
    expect(adminDb._store.get('attendances').get('sesi-1_stu-present').statusKehadiran).toBe('HADIR');
    expect(adminDb._store.get('attendances').has('sesi-1_stu-leave')).toBe(false);
    expect(adminDb._store.get('attendances').has('sesi-1_stu-suspended')).toBe(false);

    // Pastikan sesi ditutup dengan field yang diizinkan firestore.rules
    const closedSession = adminDb._store.get('sessions').get('sesi-1');
    expect(closedSession.status).toBe('closed');
    expect(closedSession.statusSesi).toBe('SELESAI');
    expect(closedSession.autoClosedAt).toBeDefined();
    expect(closedSession).not.toHaveProperty('absenceReconciledAt');

    // Eksekusi ulang tetap idempoten dan tidak menulis ulang sesi yang sudah SELESAI + autoClosedAt
    const originalUpdatedAt = closedSession.updatedAt;
    closedSession.updatedAt = 'keep-unchanged';
    adminDb._store.get('sessions').set('sesi-1', closedSession);

    const secondRun = await reconcileExpiredSessions({
      adminDb,
      FieldValue,
      Timestamp,
      nowMs: NOW + 60_000,
    });

    expect(secondRun).toEqual({
      scannedCount: 1,
      processedCount: 1,
      recordedCount: 0,
      skippedCount: 4,
    });
    expect(adminDb._store.get('sessions').get('sesi-1').updatedAt).toBe('keep-unchanged');
    expect(originalUpdatedAt).toBeDefined();
  });
});
