/**
 * @file src/services/fineService.js
 * @description Engine evaluasi batas toleransi keterlambatan (grace period),
 * pembuatan tagihan denda idempoten deterministik (SRS-FT-21),
 * listener real-time koleksi fines, dan agregasi keuangan denda.
 *
 * @author Aufaarel Nabiil Aryadh Mecca (feature/aslab-dashboard-fines)
 * @srs SRS-FT-19, SRS-FT-21
 */

import {
  collection,
  doc,
  getDoc,
  setDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../config/firebase.js';
import { dispatchRemotePushNotification } from './remotePushDispatch.js';

export const FINES_COLLECTION = 'fines';
export const LEAVE_REQUESTS_COLLECTION = 'leave_requests';
export const DEFAULT_GRACE_PERIOD_MINUTES = 15;

/**
 * Mengonversi Date/timestamp ke format tanggal kalender YYYY-MM-DD (zona WIB +07:00).
 *
 * @param {Date|number} [referenceDate=new Date()]
 * @returns {string} Tanggal format YYYY-MM-DD
 */
export const formatDateToWibIso = (referenceDate = new Date()) => {
  const baseMs = referenceDate instanceof Date ? referenceDate.getTime() : Number(referenceDate) || Date.now();
  const wibDate = new Date(baseMs + 7 * 60 * 60 * 1000);
  const year = wibDate.getUTCFullYear();
  const month = String(wibDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wibDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Membentuk objek Date WIB (+07:00) dari kombinasi tanggal (YYYY-MM-DD) dan jam (HH:mm).
 * Digunakan agar batas jadwal mulai dan selesai konsisten lintas perangkat/timezone.
 *
 * @param {string|null|undefined} tanggalPraktikum - Format YYYY-MM-DD (opsional; fallback tanggal WIB saat ini)
 * @param {string|null|undefined} jamStr - Format HH:mm atau HH:mm:ss
 * @param {Date|number} [referenceDate=new Date()]
 * @returns {Date|null}
 */
export const buildScheduleTimestampFromDateAndTime = (
  tanggalPraktikum,
  jamStr,
  referenceDate = new Date()
) => {
  if (!jamStr || typeof jamStr !== 'string') return null;
  const match = jamStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] || 0);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  const cleanDate =
    typeof tanggalPraktikum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(tanggalPraktikum.trim())
      ? tanggalPraktikum.trim()
      : formatDateToWibIso(referenceDate);

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const parsed = new Date(`${cleanDate}T${hh}:${mm}:${ss}+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Mengekstrak batas waktu jadwal sesi (mulai, batas toleransi 15 menit, dan selesai).
 * Prioritas acuan mulai: jadwalMulaiAt -> (tanggalPraktikum + jamMulai) -> waktuBuka.
 * Prioritas acuan selesai: jadwalSelesaiAt -> (tanggalPraktikum + jamSelesai).
 *
 * @param {Object|null|undefined} sessionData
 * @param {Date|number} [referenceDate=new Date()]
 * @returns {{
 *   startMs: number|null,
 *   endMs: number|null,
 *   graceDeadlineMs: number|null,
 *   gracePeriodMinutes: number
 * }}
 */
export const parseSessionScheduleBounds = (sessionData, referenceDate = new Date()) => {
  const gracePeriodMinutes = Math.max(
    0,
    Number(sessionData?.gracePeriodMinutes ?? DEFAULT_GRACE_PERIOD_MINUTES) || 0
  );

  if (!sessionData) {
    return { startMs: null, endMs: null, graceDeadlineMs: null, gracePeriodMinutes };
  }

  let startMs = null;
  if (sessionData.jadwalMulaiAt != null) {
    startMs = toTimestampMillis(sessionData.jadwalMulaiAt);
  } else if (sessionData.jamMulai) {
    const startDate = buildScheduleTimestampFromDateAndTime(
      sessionData.tanggalPraktikum,
      sessionData.jamMulai,
      referenceDate
    );
    if (startDate) {
      startMs = startDate.getTime();
    }
  } else if (sessionData.waktuBuka != null) {
    startMs = toTimestampMillis(sessionData.waktuBuka);
  }

  let endMs = null;
  if (sessionData.jadwalSelesaiAt != null) {
    endMs = toTimestampMillis(sessionData.jadwalSelesaiAt);
  } else if (sessionData.jamSelesai) {
    const endDate = buildScheduleTimestampFromDateAndTime(
      sessionData.tanggalPraktikum,
      sessionData.jamSelesai,
      referenceDate
    );
    if (endDate) {
      endMs = endDate.getTime();
    }
  }

  // Jika jadwal lintas tengah malam (misal 23:00 - 01:00) dan tanpa jadwalSelesaiAt eksplisit
  if (startMs != null && endMs != null && endMs < startMs && sessionData.jadwalSelesaiAt == null) {
    endMs += 24 * 60 * 60 * 1000;
  }

  const graceDeadlineMs = startMs != null ? startMs + gracePeriodMinutes * 60_000 : null;

  return {
    startMs,
    endMs,
    graceDeadlineMs,
    gracePeriodMinutes,
  };
};

/**
 * Memeriksa apakah jadwal sesi telah berakhir berdasarkan jadwalSelesaiAt / (tanggalPraktikum + jamSelesai).
 * Jika true, sesi wajib dianggap tertutup otomatis dan tidak dapat menerima presensi lagi.
 *
 * @param {Object|null|undefined} sessionData
 * @param {Date|number} [nowVal=Date.now()]
 * @returns {boolean}
 */
export const isSessionScheduleExpired = (sessionData, nowVal = Date.now()) => {
  if (!sessionData) return false;
  // Hanya berlakukan auto-close jika sesi memang memiliki jadwal selesai eksplisit (jadwalSelesaiAt atau tanggalPraktikum + jamSelesai)
  const hasExplicitScheduleEnd =
    sessionData.jadwalSelesaiAt != null ||
    Boolean(sessionData.tanggalPraktikum && sessionData.jamSelesai);
  if (!hasExplicitScheduleEnd) {
    return false;
  }

  const nowMs = toTimestampMillis(nowVal);
  const { endMs } = parseSessionScheduleBounds(sessionData, nowMs);
  return endMs != null && nowMs > endMs;
};

/**
 * Menentukan status efektif sesi praktikum dengan mempertimbangkan penutupan otomatis
 * setelah melewati jadwal selesai.
 *
 * @param {Object|null|undefined} sessionData
 * @param {Date|number} [nowVal=Date.now()]
 * @returns {'DITUTUP'|'DIBUKA'|'SELESAI'}
 */
export const resolveEffectiveSessionStatus = (sessionData, nowVal = Date.now()) => {
  if (!sessionData) return 'DITUTUP';
  if (sessionData.statusSesi === 'SELESAI') return 'SELESAI';
  if (isSessionScheduleExpired(sessionData, nowVal)) return 'SELESAI';
  if (sessionData.status === 'open' && sessionData.statusSesi === 'DIBUKA') return 'DIBUKA';
  if (!sessionData.statusSesi && sessionData.status === 'open') return 'DIBUKA';
  return 'DITUTUP';
};

/**
 * Konversi berbagai tipe tanggal/waktu (Date, number, Firestore Timestamp, string)
 * menjadi timestamp milidetik (number).
 *
 * @param {Date|number|import('firebase/firestore').Timestamp|string|null|undefined} timeVal
 * @returns {number} Timestamp dalam milidetik
 */
export const toTimestampMillis = (timeVal) => {
  if (timeVal == null) return Date.now();
  if (typeof timeVal === 'number') return timeVal;
  if (typeof timeVal.toMillis === 'function') return timeVal.toMillis();
  if (timeVal instanceof Date) return timeVal.getTime();
  if (typeof timeVal === 'string') {
    const parsed = new Date(timeVal).getTime();
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  return Date.now();
};

/**
 * 1. PURE CALCULATION: Evaluasi Keterlambatan Presensi (SRS-FT-21)
 *
 * Rumus sesuai kontrak dokumen Sprint 4:
 * deadlineMs = startMs + gracePeriodMinutes * 60_000
 * - Jika attendanceMs <= deadlineMs: ON_TIME (isLate: false, lateMinutes: 0)
 *   *Edge Case Wajib: Tepat pada akhir masa toleransi (attendanceMs === deadlineMs)
 *   wajib dianggap tepat waktu.
 * - Jika attendanceMs > deadlineMs: LATE (isLate: true, lateMinutes >= 1)
 *
 * @param {Object} params
 * @param {Date|number|import('firebase/firestore').Timestamp} params.attendanceTime
 * @param {Date|number|import('firebase/firestore').Timestamp} params.sessionStartTime
 * @param {number} [params.gracePeriodMinutes=15]
 * @returns {{ isLate: boolean, lateMinutes: number, attendancePunctuality: 'ON_TIME'|'LATE' }}
 */
export const evaluateAttendanceLateness = ({
  attendanceTime,
  sessionStartTime,
  gracePeriodMinutes = 15,
}) => {
  const attendanceMs = toTimestampMillis(attendanceTime);
  const startMs = toTimestampMillis(sessionStartTime);
  const graceMinutes = Math.max(0, Number(gracePeriodMinutes) || 0);

  const deadlineMs = startMs + graceMinutes * 60_000;

  if (attendanceMs <= deadlineMs) {
    return {
      isLate: false,
      lateMinutes: 0,
      attendancePunctuality: 'ON_TIME',
    };
  }

  const diffMs = attendanceMs - deadlineMs;
  const lateMinutes = Math.max(1, Math.ceil(diffMs / 60_000));

  return {
    isLate: true,
    lateMinutes,
    attendancePunctuality: 'LATE',
  };
};

/**
 * 2. IDEMPOTENT FINE CREATION: Pembuatan Tagihan Denda Keterlambatan (SRS-FT-21)
 *
 * Menggunakan Deterministic Document ID: `${sessionId}_${student.studentId}`
 * Menolak duplikasi jika dokumen sudah ada, dan membebaskan denda jika mahasiswa
 * memiliki izin disetujui (excused absence).
 *
 * @param {Object} params
 * @param {Object} params.session - Dokumen sesi praktikum
 * @param {string} params.attendanceId - ID presensi (${sessionId}_${studentId})
 * @param {Object} params.student - Data mahasiswa ({ studentId, studentName, studentNim, studentClass })
 * @param {Object} params.latenessResult - Hasil dari evaluateAttendanceLateness
 * @returns {Promise<{ created: boolean, id?: string, fine?: Object, alreadyExists?: boolean, excused?: boolean, reason?: string }>}
 */
export const createLateFineIfNeeded = async ({
  session,
  attendanceId,
  student,
  latenessResult,
}) => {
  try {
    if (!latenessResult || !latenessResult.isLate) {
      return { created: false, fine: null, reason: 'Presensi tercatat tepat waktu.' };
    }

    if (!session || !session.id || !student || !student.studentId) {
      throw new Error('Data sesi dan mahasiswa wajib disertakan untuk pembuatan tagihan denda.');
    }

    const deterministicFineId = `${session.id}_${student.studentId}`;
    const fineDocRef = doc(db, FINES_COLLECTION, deterministicFineId);

    // 1. Cek idempotensi: Apakah denda sudah pernah dibuat sebelumnya?
    // FIREBASE HIT: Mengecek fine deterministik agar pembuatan bersifat idempoten.
    const existingFineSnap = await getDoc(fineDocRef);
    if (existingFineSnap.exists()) {
      return {
        created: false,
        id: deterministicFineId,
        alreadyExists: true,
        fine: { id: existingFineSnap.id, ...existingFineSnap.data() },
        reason: 'Tagihan denda untuk sesi ini sudah ada.',
      };
    }

    // 2. Cek apakah ada izin disetujui (Excused Absence - SRS-FT-21)
    const leaveDocRef = doc(db, LEAVE_REQUESTS_COLLECTION, `${session.id}_${student.studentId}`);
    try {
      // FIREBASE HIT: Izin approved membebaskan praktikan dari denda.
      const leaveSnap = await getDoc(leaveDocRef);
      if (leaveSnap.exists()) {
        const leaveData = leaveSnap.data();
        if (leaveData.status === 'approved') {
          return {
            created: false,
            id: deterministicFineId,
            excused: true,
            reason: 'Praktikan memiliki izin disetujui (Excused Absence), dibebaskan dari denda.',
          };
        }
      }
    } catch (leaveErr) {
      console.warn('Pengecekan leave_requests gagal (diabaikan jika collection belum siap):', leaveErr);
    }

    // 3. Susun payload tagihan denda sesuai kontrak PRAKMOBILE4.md
    const nominalDenda = Number(session.lateFineAmount ?? 10_000);
    const finePayload = {
      id: deterministicFineId,
      attendanceId: attendanceId || `${session.id}_${student.studentId}`,
      sessionId: session.id,
      sessionName: session.namaPraktikum || session.sessionName || 'Praktikum',
      labId: session.labId || '',
      labName: session.ruangLab || session.labName || '',
      studentId: student.studentId,
      studentName: student.studentName || 'Praktikan',
      studentNim: student.studentNim || '-',
      studentClass: student.studentClass || session.kelas || '-',
      lateMinutes: latenessResult.lateMinutes,
      gracePeriodMinutes: Number(session.gracePeriodMinutes ?? 15),
      amount: nominalDenda,
      paymentStatus: 'pending', // 'pending' | 'success' | 'failed'
      latestOrderId: null,
      latestInvoiceId: null,
      latestInvoiceUrl: null,
      paidAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // FIREBASE HIT: Menulis tagihan setelah seluruh guard lolos.
    await setDoc(fineDocRef, finePayload);

    // Picu remote push tagihan denda baru ke perangkat praktikan pemilik tagihan
    void dispatchRemotePushNotification({
      type: 'fine_created',
      fineId: deterministicFineId,
      studentId: student.studentId,
      sessionName: finePayload.sessionName,
      amount: nominalDenda,
    });

    return {
      created: true,
      id: deterministicFineId,
      fine: finePayload,
      reason: `Tagihan denda keterlambatan sebesar Rp ${nominalDenda.toLocaleString('id-ID')} berhasil dibuat.`,
    };
  } catch (error) {
    console.error('Error createLateFineIfNeeded:', error);
    throw error;
  }
};

/**
 * 3. REAL-TIME LISTENER: Tagihan Denda Mahasiswa Tertentu (SRS-FT-23)
 * Di-sort descending di sisi client agar bebas dependensi composite index Firestore.
 *
 * @param {string} studentId
 * @param {(fines: Array<Object>) => void} onUpdate
 * @param {(error: Error) => void} [onError]
 * @returns {() => void} Unsubscribe function
 */
export const subscribeStudentFines = (studentId, onUpdate, onError) => {
  if (!studentId) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, FINES_COLLECTION),
    where('studentId', '==', studentId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const fines = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));

      // Sort client-side descending berdasarkan waktu dibuat
      fines.sort((a, b) => {
        const timeA = toTimestampMillis(a.createdAt);
        const timeB = toTimestampMillis(b.createdAt);
        return timeB - timeA;
      });

      onUpdate(fines);
    },
    (err) => {
      console.error('Error subscribeStudentFines:', err);
      if (onError) onError(err);
    }
  );
};

/**
 * 4. REAL-TIME LISTENER: Seluruh Dokumen Denda untuk Aslab (SRS-FT-19)
 *
 * @param {(fines: Array<Object>) => void} onUpdate
 * @param {(error: Error) => void} [onError]
 * @returns {() => void} Unsubscribe function
 */
export const subscribeAllFines = (onUpdate, onError) => {
  const q = query(collection(db, FINES_COLLECTION));

  return onSnapshot(
    q,
    (snapshot) => {
      const fines = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));

      fines.sort((a, b) => {
        const timeA = toTimestampMillis(a.createdAt);
        const timeB = toTimestampMillis(b.createdAt);
        return timeB - timeA;
      });

      onUpdate(fines);
    },
    (err) => {
      console.error('Error subscribeAllFines:', err);
      if (onError) onError(err);
    }
  );
};

/**
 * 5. AGREGASI FINANSIAL DENDA: Ringkasan Status dan Total Nominal (SRS-FT-19)
 *
 * @param {Array<Object>} fines - Daftar objek dokumen denda
 * @returns {{
 *   totalFinesCount: number,
 *   totalCollectedAmount: number,
 *   totalPendingAmount: number,
 *   totalFailedAmount: number,
 *   paidCount: number,
 *   pendingCount: number,
 *   failedCount: number
 * }}
 */
export const summarizeFineFinances = (fines = []) => {
  if (!Array.isArray(fines) || fines.length === 0) {
    return {
      totalFinesCount: 0,
      totalCollectedAmount: 0,
      totalPendingAmount: 0,
      totalFailedAmount: 0,
      paidCount: 0,
      pendingCount: 0,
      failedCount: 0,
    };
  }

  let totalCollectedAmount = 0;
  let totalPendingAmount = 0;
  let totalFailedAmount = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let failedCount = 0;

  fines.forEach((fine) => {
    const amount = Number(fine.amount) || 0;
    const status = String(fine.paymentStatus || 'pending').toLowerCase();

    if (status === 'success' || status === 'paid' || status === 'settled') {
      paidCount += 1;
      totalCollectedAmount += amount;
    } else if (status === 'failed' || status === 'expired') {
      failedCount += 1;
      totalFailedAmount += amount;
    } else {
      pendingCount += 1;
      totalPendingAmount += amount;
    }
  });

  return {
    totalFinesCount: fines.length,
    totalCollectedAmount,
    totalPendingAmount,
    totalFailedAmount,
    paidCount,
    pendingCount,
    failedCount,
  };
};
