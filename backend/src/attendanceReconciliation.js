/**
 * @file backend/src/attendanceReconciliation.js
 * @description Rekonsiliasi periodik di backend untuk menutup sesi praktikum yang telah melewati
 * `jadwalSelesaiAt` menjadi `SELESAI` dan mencatat presensi `TIDAK_HADIR` (`ABSENT`) secara
 * transaksional dan idempoten bagi peserta tanpa presensi maupun izin disetujui.
 */

const { getScheduleBounds } = require('./attendanceValidation');

const DEFAULT_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Memformat epoch milidetik ke tanggal kalender WIB (YYYY-MM-DD).
 *
 * @param {number} valueMs
 * @returns {string}
 */
function formatWibDate(valueMs) {
  const shifted = new Date(valueMs + WIB_OFFSET_MS);
  return [
    shifted.getUTCFullYear(),
    String(shifted.getUTCMonth() + 1).padStart(2, '0'),
    String(shifted.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

/**
 * Mengumpulkan seluruh UID peserta unik dari `daftarPesertaIds` dan `daftarPeserta`.
 *
 * @param {Object} [session={}]
 * @returns {string[]}
 */
function getParticipantIds(session = {}) {
  const ids = new Set();

  if (Array.isArray(session.daftarPesertaIds)) {
    session.daftarPesertaIds.forEach((studentId) => {
      const normalizedId = String(studentId || '').trim();
      if (normalizedId) ids.add(normalizedId);
    });
  }

  if (Array.isArray(session.daftarPeserta)) {
    session.daftarPeserta.forEach((participant) => {
      const normalizedId = String(
        typeof participant === 'string' ? participant : participant?.uid || participant?.studentId || '',
      ).trim();
      if (normalizedId) ids.add(normalizedId);
    });
  }

  return [...ids];
}

/**
 * Memastikan akun berstatus aktif dan memiliki role `praktikan`.
 *
 * @param {Object} [profile={}]
 * @returns {boolean}
 */
function hasPraktikanRole(profile = {}) {
  const roles = Array.isArray(profile.roles) ? profile.roles : [profile.role].filter(Boolean);
  return profile.accountStatus !== 'suspended' && roles.includes('praktikan');
}

/**
 * Menentukan apakah batas waktu `jadwalSelesaiAt` sesi sudah terlewati terhadap waktu server.
 *
 * @param {Object} session
 * @param {number} [nowMs=Date.now()]
 * @returns {boolean}
 */
function isSessionExpired(session, nowMs = Date.now()) {
  const { endMs } = getScheduleBounds(session || {});
  return Number.isFinite(endMs) && endMs <= nowMs;
}

/**
 * Menyaring ID praktikan yang berhak dicatat `TIDAK_HADIR` (tidak punya presensi dan izin disetujui).
 *
 * @param {Object} [options={}]
 * @returns {string[]}
 */
function selectAbsentParticipantIds({
  session,
  profilesById = new Map(),
  existingAttendanceIds = new Set(),
  approvedLeaveIds = new Set(),
} = {}) {
  return getParticipantIds(session).filter((studentId) => {
    const profile = profilesById.get(studentId);
    return (
      profile &&
      hasPraktikanRole(profile) &&
      !existingAttendanceIds.has(studentId) &&
      !approvedLeaveIds.has(studentId)
    );
  });
}

/**
 * Membangun payload dokumen `attendances/{sessionId}_{studentId}` untuk status `TIDAK_HADIR`.
 * Seluruh field diselaraskan dengan kontrak `validAbsentAttendanceCreate` pada `firestore.rules`.
 *
 * @param {Object} params
 * @returns {Object}
 */
function buildAbsentAttendance({ sessionId, session, studentId, profile, timestampValue, nowMs = Date.now() }) {
  const attendanceId = `${sessionId}_${studentId}`;
  const { endMs } = getScheduleBounds(session || {});
  const fallbackDate = formatWibDate(Number.isFinite(endMs) ? endMs : nowMs);

  return {
    id: attendanceId,
    sessionId,
    namaPraktikum: session.namaPraktikum || 'Praktikum',
    topikMateri: session.topikMateri || '',
    studentId,
    studentName: profile.nama || 'Praktikan',
    studentNim: profile.nomorInduk || '-',
    studentClass: profile.kelas || session.kelas || '-',
    statusKehadiran: 'TIDAK_HADIR',
    isLate: false,
    lateMinutes: 0,
    attendancePunctuality: 'ABSENT',
    recordedBy: 'system_auto_close',
    catatan: 'Dicatat otomatis karena tidak melakukan presensi hingga jadwal sesi berakhir.',
    timestamp: timestampValue,
    waktuPresensi: 'Tidak Hadir',
    tanggal: session.tanggalPraktikum || fallbackDate,
    labId: session.labId || '',
    location: null,
    locationAccuracyMeters: null,
    distanceMeters: null,
    locationCapturedAt: null,
  };
}

/**
 * Mengambil dokumen profil dari koleksi `users` untuk seluruh peserta sesi.
 *
 * @param {FirebaseFirestore.Firestore} adminDb
 * @param {Object} session
 * @returns {Promise<Map<string, Object>>}
 */
async function resolveParticipantProfiles(adminDb, session) {
  const participantIds = getParticipantIds(session);
  const snapshots = await Promise.all(
    participantIds.map((studentId) => adminDb.collection('users').doc(studentId).get()),
  );
  const profilesById = new Map();

  snapshots.forEach((snapshot, index) => {
    if (snapshot.exists) profilesById.set(participantIds[index], snapshot.data());
  });
  return profilesById;
}

/**
 * Merekonsiliasi satu dokumen sesi yang sudah melewati `jadwalSelesaiAt`:
 * mencatat `TIDAK_HADIR` secara transaksional per peserta lalu memastikan status sesi `closed / SELESAI`.
 *
 * @param {Object} params
 * @returns {Promise<{ sessionId: string, processed: boolean, recordedCount: number, skippedCount: number }>}
 */
async function reconcileExpiredSession({ adminDb, FieldValue, sessionSnapshot, nowMs = Date.now() }) {
  const session = sessionSnapshot.data();
  const sessionId = sessionSnapshot.id;
  if (!isSessionExpired(session, nowMs)) {
    return { sessionId, processed: false, recordedCount: 0, skippedCount: 0 };
  }

  const profilesById = await resolveParticipantProfiles(adminDb, session);
  let recordedCount = 0;
  let skippedCount = 0;

  for (const [studentId, profile] of profilesById.entries()) {
    if (!hasPraktikanRole(profile)) {
      skippedCount += 1;
      continue;
    }

    const attendanceId = `${sessionId}_${studentId}`;
    const attendanceRef = adminDb.collection('attendances').doc(attendanceId);
    const leaveRef = adminDb.collection('leave_requests').doc(attendanceId);

    // Transaksi per pasangan sesi-praktikan mencegah race condition dengan POST /api/attendance.
    const created = await adminDb.runTransaction(async (transaction) => {
      const [attendanceSnapshot, leaveSnapshot] = await Promise.all([
        transaction.get(attendanceRef),
        transaction.get(leaveRef),
      ]);

      if (attendanceSnapshot.exists || (leaveSnapshot.exists && leaveSnapshot.data()?.status === 'approved')) {
        return false;
      }

      transaction.create(
        attendanceRef,
        buildAbsentAttendance({
          sessionId,
          session,
          studentId,
          profile,
          timestampValue: FieldValue.serverTimestamp(),
          nowMs,
        }),
      );
      return true;
    });

    if (created) recordedCount += 1;
    else skippedCount += 1;
  }

  // Hindari write berulang bila sesi sudah berstatus SELESAI dan memiliki timestamp autoClosedAt,
  // serta jaga agar field sesi tetap sesuai allowlist validSessionData di firestore.rules.
  const needsSessionCloseUpdate =
    session.status !== 'closed' ||
    session.statusSesi !== 'SELESAI' ||
    !session.autoClosedAt;

  if (needsSessionCloseUpdate) {
    await sessionSnapshot.ref.set(
      {
        status: 'closed',
        statusSesi: 'SELESAI',
        waktuTutup: session.waktuTutup || FieldValue.serverTimestamp(),
        autoClosedAt: session.autoClosedAt || FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  return { sessionId, processed: true, recordedCount, skippedCount };
}

/**
 * Memindai sesi pada rentang lookback 7 hari terakhir yang telah melewati `jadwalSelesaiAt`
 * dan menjalankan rekonsiliasi untuk masing-masing sesi.
 *
 * @param {Object} [options={}]
 * @returns {Promise<{ scannedCount: number, processedCount: number, recordedCount: number, skippedCount: number }>}
 */
async function reconcileExpiredSessions({
  adminDb,
  FieldValue,
  Timestamp,
  nowMs = Date.now(),
  lookbackMs = DEFAULT_LOOKBACK_MS,
} = {}) {
  const lowerBound = Timestamp.fromMillis(nowMs - lookbackMs);
  const upperBound = Timestamp.fromMillis(nowMs);
  const snapshots = await adminDb
    .collection('sessions')
    .where('jadwalSelesaiAt', '>=', lowerBound)
    .where('jadwalSelesaiAt', '<=', upperBound)
    .get();

  const summary = { scannedCount: snapshots.size, processedCount: 0, recordedCount: 0, skippedCount: 0 };
  for (const sessionSnapshot of snapshots.docs) {
    const result = await reconcileExpiredSession({
      adminDb,
      FieldValue,
      sessionSnapshot,
      nowMs,
    });
    if (result.processed) summary.processedCount += 1;
    summary.recordedCount += result.recordedCount;
    summary.skippedCount += result.skippedCount;
  }
  return summary;
}

/**
 * Menjalankan rekonsiliasi otomatis saat startup backend dan mengulanginya secara periodik.
 *
 * @param {Object} [options={}]
 * @returns {() => void} Fungsi untuk menghentikan timer periodik.
 */
function startAttendanceReconciliation({
  adminDb,
  FieldValue,
  Timestamp,
  intervalMs = 60_000,
  logger = console,
} = {}) {
  let running = false;

  const run = async () => {
    if (running) return;
    running = true;
    try {
      const summary = await reconcileExpiredSessions({ adminDb, FieldValue, Timestamp });
      if (summary.processedCount > 0 || summary.recordedCount > 0) {
        logger.info('[attendance-reconciliation]', summary);
      }
    } catch (error) {
      logger.error('[attendance-reconciliation] gagal:', error?.message || error);
    } finally {
      running = false;
    }
  };

  void run();
  const timer = setInterval(run, Math.max(10_000, Number(intervalMs) || 60_000));
  timer.unref?.();
  return () => clearInterval(timer);
}

module.exports = {
  DEFAULT_LOOKBACK_MS,
  buildAbsentAttendance,
  getParticipantIds,
  hasPraktikanRole,
  isSessionExpired,
  reconcileExpiredSession,
  reconcileExpiredSessions,
  selectAbsentParticipantIds,
  startAttendanceReconciliation,
};
