/**
 * @file src/services/firestoreService.js
 * @author Farrel (feature/lab-attendance-firestore)
 * @description Layanan Firestore terpusat untuk CRUD Sesi & Kelas, Presensi Terintegrasi 1x,
 * dan Sinkronisasi Real-Time (SRS-FT-02, SRS-FT-03, SRS-FT-04).
 * Sesuai panduan revisi resmi ppk praktikum.pdf.
 *
 * Penanda FIREBASE HIT pada file ini menunjukkan operasi network/database langsung.
 * Helper lain menyiapkan payload atau menjalankan aturan domain sebelum hit tersebut.
 */

import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  GeoPoint,
  Timestamp,
} from 'firebase/firestore';
import { auth, db } from '../config/firebase.js';
import { getLabById } from './labService.js';
import {
  calculateDistanceMeters,
  MAX_LOCATION_ACCURACY_METERS,
  validateCoordinates,
} from './locationService.js';
import {
  buildScheduleTimestampFromDateAndTime,
  createLateFineIfNeeded,
  evaluateAttendanceLateness,
  formatDateToWibIso,
  isSessionScheduleExpired,
  parseSessionScheduleBounds,
  toTimestampMillis,
} from './fineService.js';
import { dispatchRemotePushNotification } from './remotePushDispatch.js';
import { backendRequest } from './backendApi.js';

// Nama koleksi utama di Firestore
export const COLLECTIONS = {
  SESSIONS: 'sessions',
  ATTENDANCES: 'attendances',
  CLASSES: 'classes',
  LABS: 'labs',
  LEAVE_REQUESTS: 'leave_requests',
};

// Guard in-memory agar proses auto-close sesi yang sama tidak berjalan paralel secara ganda
const inFlightAutoCloseSessionIds = new Set();

/**
 * Memastikan sesi praktikum benar-benar berstatus terbuka untuk presensi.
 * Mensyaratkan status === 'open', statusSesi === 'DIBUKA', dan belum melewati batas jadwalSelesaiAt
 * agar selaras dengan validAttendanceCreate pada Firestore Security Rules.
 *
 * @param {Object|null|undefined} sessionData - Dokumen sesi praktikum
 * @param {Date|number} [nowVal=Date.now()] - Waktu acuan pemeriksaan jadwal
 * @returns {boolean} true jika sesi valid dan terbuka untuk presensi
 */
export const isSessionOpenForAttendance = (sessionData, nowVal = Date.now()) =>
  Boolean(
    sessionData &&
      sessionData.status === 'open' &&
      sessionData.statusSesi === 'DIBUKA' &&
      !isSessionScheduleExpired(sessionData, nowVal)
  );

/**
 * Menyusun pasangan Firestore Timestamp jadwalMulaiAt dan jadwalSelesaiAt dari tanggalPraktikum + jamMulai/jamSelesai.
 * Digunakan saat membuat/mengubah sesi agar batas terlambat (+15 menit) dan penutupan otomatis konsisten.
 *
 * @param {Object} params
 * @returns {{ tanggalPraktikum: string, jadwalMulaiAt: Timestamp|null, jadwalSelesaiAt: Timestamp|null }}
 */
export const buildSessionScheduleFields = ({
  tanggalPraktikum,
  jamMulai,
  jamSelesai,
  jadwalMulaiAt,
  jadwalSelesaiAt,
  referenceDate = new Date(),
} = {}) => {
  const cleanDate =
    typeof tanggalPraktikum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(tanggalPraktikum.trim())
      ? tanggalPraktikum.trim()
      : formatDateToWibIso(referenceDate);

  let resolvedStartTs = null;
  if (jadwalMulaiAt instanceof Timestamp) {
    resolvedStartTs = jadwalMulaiAt;
  } else if (jadwalMulaiAt != null) {
    resolvedStartTs = Timestamp.fromMillis(toTimestampMillis(jadwalMulaiAt));
  } else {
    const startDate = buildScheduleTimestampFromDateAndTime(cleanDate, jamMulai, referenceDate);
    if (startDate) {
      resolvedStartTs = Timestamp.fromDate(startDate);
    }
  }

  let resolvedEndTs = null;
  if (jadwalSelesaiAt instanceof Timestamp) {
    resolvedEndTs = jadwalSelesaiAt;
  } else if (jadwalSelesaiAt != null) {
    resolvedEndTs = Timestamp.fromMillis(toTimestampMillis(jadwalSelesaiAt));
  } else {
    const endDate = buildScheduleTimestampFromDateAndTime(cleanDate, jamSelesai, referenceDate);
    if (endDate) {
      if (resolvedStartTs && endDate.getTime() <= resolvedStartTs.toMillis()) {
        endDate.setTime(endDate.getTime() + 24 * 60 * 60 * 1000);
      }
      resolvedEndTs = Timestamp.fromDate(endDate);
    }
  }

  return {
    tanggalPraktikum: cleanDate,
    jadwalMulaiAt: resolvedStartTs,
    jadwalSelesaiAt: resolvedEndTs,
  };
};

/**
 * PURE HELPER: Memilih daftar peserta terdaftar yang wajib dicatat sebagai TIDAK_HADIR
 * setelah sesi berakhir atau ditutup.
 * Melewati peserta yang sudah memiliki catatan presensi (HADIR / TIDAK_HADIR)
 * maupun peserta yang memiliki izin disetujui (status === 'approved').
 *
 * @param {Object} params
 * @param {Object} params.session - Dokumen sesi praktikum
 * @param {Object|null} [params.lab] - Dokumen laboratorium terkait sesi
 * @param {Array<Object>} [params.existingAttendances=[]] - Dokumen presensi yang sudah ada pada sesi
 * @param {Set<string>|Array<string>} [params.approvedLeaveStudentIds=[]] - Daftar UID dengan izin approved
 * @returns {Array<{ studentId: string, studentName: string, studentNim: string, studentClass: string }>}
 */
export const selectAbsentCandidatesForSession = ({
  session,
  lab = null,
  existingAttendances = [],
  approvedLeaveStudentIds = [],
} = {}) => {
  if (!session) return [];

  const attendedIds = new Set(
    (existingAttendances || [])
      .map((item) => String(item?.studentId || item?.praktikanId || '').trim())
      .filter(Boolean)
  );
  const approvedSet =
    approvedLeaveStudentIds instanceof Set
      ? approvedLeaveStudentIds
      : new Set((approvedLeaveStudentIds || []).map((id) => String(id).trim()).filter(Boolean));

  const sessionClass = String(session.kelas || '').trim();
  const candidateMap = new Map();

  const registerCandidate = (rawMember) => {
    const uid = String(rawMember?.uid || rawMember?.studentId || '').trim();
    if (!uid) return;

    const memberClass = String(rawMember?.kelas || rawMember?.studentClass || '').trim();
    // Jika sesi spesifik kelas dan peserta memiliki kelas berbeda, lewati
    if (sessionClass && memberClass && memberClass !== sessionClass) {
      return;
    }

    if (!candidateMap.has(uid)) {
      candidateMap.set(uid, {
        studentId: uid,
        studentName: String(rawMember?.nama || rawMember?.studentName || 'Praktikan').trim(),
        studentNim: String(rawMember?.nomorInduk || rawMember?.nim || rawMember?.studentNim || '-').trim(),
        studentClass: memberClass || sessionClass || '-',
      });
    }
  };

  if (Array.isArray(session.daftarPeserta)) {
    session.daftarPeserta.forEach(registerCandidate);
  }
  if (Array.isArray(lab?.studentMembers)) {
    lab.studentMembers.forEach(registerCandidate);
  }

  return Array.from(candidateMap.values()).filter(
    (candidate) => !attendedIds.has(candidate.studentId) && !approvedSet.has(candidate.studentId)
  );
};

/**
 * Memeriksa apakah sebuah sesi praktikum sudah terbagi/ditugaskan ke Asprak atau Praktikan.
 * Sesi kosong (belum memiliki asistenId maupun peserta terdaftar) disaring agar tidak masuk ke tampilan sistem.
 *
 * @param {Object|null|undefined} sessionData
 * @returns {boolean}
 */
export const isSessionAssigned = (sessionData) => {
  if (!sessionData) return false;
  const hasAsprak = typeof sessionData.asistenId === 'string' && sessionData.asistenId.trim().length > 0;
  const hasPesertaIds =
    Array.isArray(sessionData.daftarPesertaIds) && sessionData.daftarPesertaIds.length > 0;
  const hasPeserta =
    Array.isArray(sessionData.daftarPeserta) && sessionData.daftarPeserta.length > 0;
  return Boolean(hasAsprak || hasPesertaIds || hasPeserta);
};

/**
 * Memeriksa apakah seorang praktikan berhak mengikuti/presensi pada sesi tertentu.
 * Selaras dengan `isPraktikanEnrolledInSession` pada firestore.rules:
 * - Jika sesi memiliki daftar peserta eksplisit (`daftarPesertaIds` atau `daftarPeserta`),
 *   praktikan lolos jika UID-nya tercantum di dalamnya (mendukung penugasan kelas acak lintas praktikum).
 * - Jika daftar peserta kosong, fallback memeriksa kesesuaian `kelas` akun dengan `session.kelas`.
 *
 * @param {Object|null|undefined} sessionData - Dokumen sesi praktikum
 * @param {string|null|undefined} studentId - UID praktikan
 * @param {string|null|undefined} [studentClass=''] - Kelas profil praktikan
 * @returns {boolean}
 */
export const isStudentEnrolledInSession = (sessionData, studentId, studentClass = '') => {
  if (!sessionData) return false;
  const cleanUid = String(studentId || '').trim();

  const enrolledIds = new Set();
  if (Array.isArray(sessionData.daftarPesertaIds)) {
    sessionData.daftarPesertaIds.forEach((id) => {
      if (typeof id === 'string' && id.trim()) enrolledIds.add(id.trim());
    });
  }
  if (Array.isArray(sessionData.daftarPeserta)) {
    sessionData.daftarPeserta.forEach((entry) => {
      const uid =
        typeof entry === 'string'
          ? entry.trim()
          : String(entry?.uid || entry?.studentId || '').trim();
      if (uid) enrolledIds.add(uid);
    });
  }

  // PEMBAGIAN PRAKTIKAN PRIORITAS 1: daftar peserta eksplisit mengalahkan fallback kelas.
  if (enrolledIds.size > 0) {
    return Boolean(cleanUid && enrolledIds.has(cleanUid));
  }

  // PEMBAGIAN PRAKTIKAN PRIORITAS 2: tanpa daftar eksplisit, cocokkan kelas profil dan sesi.
  const cleanStudentClass = String(studentClass || '').trim();
  const cleanSessionClass = String(sessionData.kelas || '').trim();
  return !cleanSessionClass || !cleanStudentClass || cleanSessionClass === cleanStudentClass;
};

/**
 * Memeriksa apakah akun Asprak/Asisten berhak mengelola sesi pada laboratorium tertentu.
 * Selaras dengan fungsi canManageSessionLab pada firestore.rules:
 * laboratorium harus aktif dan asprakIds kosong atau memuat UID pengguna.
 *
 * @param {Object|null|undefined} labData - Dokumen laboratorium
 * @param {string|null|undefined} userId - UID asisten yang sedang login
 * @returns {boolean} true jika pengguna berhak mengelola sesi pada lab tersebut
 */
export const canAsprakManageLab = (labData, userId) => {
  if (!labData || labData.isActive === false || !userId) {
    return false;
  }
  // PEMBAGIAN ASPRAK: asprakIds menjadi sumber hak pengelolaan lab pada runtime.
  const assignedIds = Array.isArray(labData.asprakIds)
    ? labData.asprakIds.filter((id) => typeof id === 'string' && id.trim())
    : [];
  return assignedIds.length === 0 || assignedIds.includes(userId);
};

/**
 * Memeriksa apakah akun Asprak/Aslab berhak mengubah, membuka, menutup, atau menghapus sesi.
 * Selaras dengan firestore.rules: pembuat sesi, role aslab, atau Asprak yang ditugaskan pada lab sesi.
 *
 * @param {Object|null|undefined} sessionData - Dokumen sesi praktikum
 * @param {Object|null|undefined} labData - Dokumen laboratorium terkait sesi
 * @param {string|null|undefined} userId - UID pengguna yang sedang login
 * @param {boolean} [isAslabRole=false] - true jika pengguna memiliki role aslab
 * @returns {boolean} true jika pengguna berhak memodifikasi sesi
 */
export const canAsprakModifySession = (
  sessionData,
  labData,
  userId,
  isAslabRole = false
) => {
  if (!sessionData || !userId) {
    return false;
  }
  if (!canAsprakManageLab(labData, userId)) {
    return false;
  }
  if (isAslabRole || sessionData.asistenId === userId) {
    return true;
  }
  const assignedIds = Array.isArray(labData?.asprakIds)
    ? labData.asprakIds.filter((id) => typeof id === 'string' && id.trim())
    : [];
  return assignedIds.includes(userId);
};

export const validateSessionLabConnection = (sessionData, labData) => {
  if (!sessionData?.labId) {
    throw new Error('Pilih laboratorium sebelum membuka sesi');
  }
  if (!labData || labData.id !== sessionData.labId) {
    throw new Error('Laboratorium sesi tidak ditemukan');
  }
  if (labData.isActive === false) {
    throw new Error('Laboratorium sesi sedang nonaktif');
  }
  if (!labData.location) {
    throw new Error('Laboratorium sesi belum memiliki koordinat');
  }
  return true;
};

/**
 * ============================================================================
 * 1. PENGELOLAAN SESI & KELAS PRAKTIKUM (SRS-FT-02)
 * ============================================================================
 */

/**
 * Mengambil seluruh sesi praktikum dari Firestore
 */
export const getSessions = async () => {
  try {
    const q = query(collection(db, COLLECTIONS.SESSIONS), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));
  } catch (error) {
    console.error('Error getSessions:', error);
    // Fallback query tanpa orderBy jika index belum dibuat
    try {
      const fallbackSnap = await getDocs(collection(db, COLLECTIONS.SESSIONS));
      return fallbackSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (_error) {
      throw error;
    }
  }
};

/**
 * Mengambil satu dokumen sesi berdasarkan ID
 */
export const getSessionById = async (sessionId) => {
  try {
    const docRef = doc(db, COLLECTIONS.SESSIONS, sessionId);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) {
      return null;
    }
    return { id: docSnap.id, ...docSnap.data() };
  } catch (error) {
    console.error('Error getSessionById:', error);
    throw error;
  }
};

/**
 * Menambahkan sesi praktikum baru ke Firestore (Khusus Asisten - SRS-FT-02)
 * @param {Object} sessionData - Data sesi (namaPraktikum, kelas, ruangLab, topikMateri, dll)
 */
export const createSession = async (sessionData) => {
  try {
    if (!sessionData.namaPraktikum || !sessionData.kelas || !sessionData.labId) {
      throw new Error('Nama praktikum, kelas, dan laboratorium wajib diisi');
    }
    if (!auth.currentUser?.uid) {
      throw new Error('Sesi login asisten tidak tersedia');
    }

    const selectedLab = await getLabById(sessionData.labId);
    if (!selectedLab || selectedLab.isActive === false) {
      throw new Error('Laboratorium yang dipilih tidak tersedia atau sedang nonaktif');
    }
    // Validasi penugasan Asprak pada laboratorium agar selaras dengan canManageSessionLab di Firestore Rules
    if (!canAsprakManageLab(selectedLab, auth.currentUser.uid)) {
      throw new Error(
        `Anda belum ditugaskan sebagai Asprak pada laboratorium "${selectedLab.name}". Minta Aslab menambahkan akun Anda ke laboratorium ini atau pilih laboratorium lain.`
      );
    }

    const pertemuanPerMinggu = Math.max(
      1,
      Math.round(Number(sessionData.pertemuanPerMinggu ?? selectedLab.pertemuanPerMinggu ?? 2) || 2)
    );
    const totalPertemuan = Math.max(
      pertemuanPerMinggu,
      Math.round(Number(sessionData.totalPertemuan ?? selectedLab.totalPertemuan ?? 12) || 12)
    );
    const pertemuanKe = Math.max(1, Math.round(Number(sessionData.pertemuanKe ?? 1) || 1));
    const mingguKe = Math.max(
      1,
      Math.round(
        Number(sessionData.mingguKe ?? Math.ceil(pertemuanKe / pertemuanPerMinggu)) || 1
      )
    );
    const jamMulai = sessionData.jamMulai || '08:00';
    const jamSelesai = sessionData.jamSelesai || '10:30';
    const scheduleFields = buildSessionScheduleFields({
      tanggalPraktikum: sessionData.tanggalPraktikum,
      jamMulai,
      jamSelesai,
      jadwalMulaiAt: sessionData.jadwalMulaiAt,
      jadwalSelesaiAt: sessionData.jadwalSelesaiAt,
    });

    const defaultPeserta =
      Array.isArray(sessionData.daftarPeserta) && sessionData.daftarPeserta.length > 0
        ? sessionData.daftarPeserta
        : (selectedLab.studentMembers || []).filter(
            (member) => !member.kelas || member.kelas === sessionData.kelas.trim()
          );
    const defaultPesertaIds = [
      ...new Set(
        defaultPeserta
          .map((entry) =>
            typeof entry === 'string'
              ? entry.trim()
              : String(entry?.uid || entry?.studentId || '').trim()
          )
          .filter(Boolean)
      ),
    ];

    const payload = {
      kodeMataKuliah: sessionData.kodeMataKuliah || selectedLab.courseCode || 'PPK-2026',
      namaPraktikum: sessionData.namaPraktikum.trim(),
      topikMateri: sessionData.topikMateri ? sessionData.topikMateri.trim() : 'Praktikum Umum',
      kelas: sessionData.kelas.trim(),
      labId: selectedLab.id,
      ruangLab: selectedLab.name,
      hari: sessionData.hari || 'Senin',
      jamMulai,
      jamSelesai,
      // Skema baru penjadwalan multi-pertemuan per minggu & batas waktu pasti
      pertemuanKe,
      mingguKe,
      pertemuanPerMinggu,
      totalPertemuan,
      tanggalPraktikum: scheduleFields.tanggalPraktikum,
      jadwalMulaiAt: scheduleFields.jadwalMulaiAt,
      jadwalSelesaiAt: scheduleFields.jadwalSelesaiAt,
      autoClosedAt: null,
      gracePeriodMinutes: Number(sessionData.gracePeriodMinutes ?? selectedLab.gracePeriodMinutes ?? 15),
      lateFineAmount: Number(sessionData.lateFineAmount ?? selectedLab.lateFineAmount ?? 10000),
      namaAsisten: sessionData.namaAsisten?.trim() || 'Asisten Praktikum',
      asistenId: auth.currentUser.uid,
      status: 'closed', // 'open' | 'closed'
      statusSesi: 'DITUTUP', // 'DIBUKA' | 'DITUTUP' | 'SELESAI'
      catatanPembuka: '',
      waktuBuka: null,
      waktuTutup: null,
      daftarPeserta: defaultPeserta,
      daftarPesertaIds: defaultPesertaIds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const docRef = await addDoc(collection(db, COLLECTIONS.SESSIONS), payload);
    return { success: true, id: docRef.id, message: 'Sesi praktikum berhasil dibuat' };
  } catch (error) {
    console.error('Error createSession:', error);
    const friendlyMessage = error?.code === 'permission-denied'
      ? 'Akses ditolak (Missing or insufficient permissions). Pastikan akun Anda berstatus aktif dengan role "asisten"/"aslab" dan telah ditugaskan pada laboratorium yang dipilih.'
      : error.message || 'Gagal membuat sesi praktikum.';
    return { success: false, message: friendlyMessage };
  }
};

/**
 * Memfilter daftar sesi praktikum agar Asprak hanya melihat dan mengelola sesi
 * yang menjadi pembagiannya sendiri (SRS-FT-20).
 * - Jika Asprak memiliki sesi dengan `asistenId === asprakUid`, hanya sesi miliknya yang dikembalikan
 *   sehingga tidak tercampur dengan sesi Asprak lain maupun sesi kosong pada lab yang sama.
 * - Jika Asprak belum memiliki sesi eksplisit, fallback ke sesi yang belum diklaim Asprak lain pada lab binaannya.
 *
 * @param {Array<Object>} sessions - Daftar seluruh sesi
 * @param {Array<Object>} labs - Daftar laboratorium
 * @param {string} asprakUid - UID asisten praktikum yang sedang login
 * @returns {Array<Object>} Sesi yang menjadi tanggung jawab Asprak
 */
export const filterSessionsForAsprak = (sessions = [], labs = [], asprakUid) => {
  if (!Array.isArray(sessions)) return [];
  const cleanUid = String(asprakUid || '').trim();
  if (!cleanUid) return sessions.filter(isSessionAssigned);

  // PEMBAGIAN ASPRAK PRIORITAS 1: session.asistenId adalah ownership paling spesifik.
  const explicitlyOwned = sessions.filter((session) => session?.asistenId === cleanUid);
  if (explicitlyOwned.length > 0) {
    return explicitlyOwned;
  }

  // PEMBAGIAN ASPRAK PRIORITAS 2: turunkan lab binaan dari labs.asprakIds.
  const assignedLabIds = new Set(
    (labs || [])
      .filter((lab) => Array.isArray(lab.asprakIds) && lab.asprakIds.includes(cleanUid))
      .map((lab) => lab.id)
  );

  // Fallback jika Asprak belum punya sesi eksplisit: hanya sesi di lab binaannya yang tidak dimiliki Asprak lain
  return sessions.filter((session) => {
    const ownerId = String(session?.asistenId || '').trim();
    if (ownerId && ownerId !== cleanUid) return false;
    if (assignedLabIds.size > 0) {
      return Boolean(session?.labId && assignedLabIds.has(session.labId) && isSessionAssigned(session));
    }
    return isSessionAssigned(session);
  });
};

/**
 * Memastikan setiap mata praktikum (`kodeMataKuliah` / `namaPraktikum`) maksimal hanya muncul
 * 1 kelas bagi satu akun (Praktikan maupun Asprak). Jika secara tak sengaja ada lebih dari satu
 * kelas untuk mata praktikum yang sama, sesi yang sedang DIBUKA diprioritaskan.
 *
 * @param {Array<Object>} sessions
 * @returns {Array<Object>}
 */
export const deduplicateOneSessionPerPracticum = (sessions = []) => {
  if (!Array.isArray(sessions) || sessions.length <= 1) return Array.isArray(sessions) ? sessions : [];

  const byCourse = new Map();
  for (const session of sessions) {
    const courseKey = String(
      session?.kodeMataKuliah || session?.namaPraktikum || session?.id || ''
    )
      .trim()
      .toUpperCase();
    if (!courseKey) continue;

    const existing = byCourse.get(courseKey);
    if (!existing) {
      byCourse.set(courseKey, session);
      continue;
    }

    // Prioritaskan sesi yang sedang aktif DIBUKA dibanding DITUTUP/SELESAI
    const existingOpen = isSessionOpenForAttendance(existing);
    const candidateOpen = isSessionOpenForAttendance(session);
    if (!existingOpen && candidateOpen) {
      byCourse.set(courseKey, session);
    }
  }

  return Array.from(byCourse.values());
};

/**
 * Filter terpusat jadwal sesi berdasarkan peran & akun aktif agar hanya jadwal yang terbagi
 * sesuai akun (Praktikan: 7 sesi miliknya, Asprak: 7 sesi miliknya, Aslab: sesi yang sudah terbagi)
 * yang masuk ke seluruh layar sistem.
 * Untuk Praktikan dan Asprak, dijamin maksimal hanya 1 kelas per jenis praktikum.
 *
 * @param {Array<Object>} sessions
 * @param {Object} params
 * @param {'praktikan'|'asisten'|'aslab'|string} [params.role]
 * @param {string} [params.uid]
 * @param {string} [params.userClass]
 * @param {Array<Object>} [params.labs=[]]
 * @returns {Array<Object>}
 */
export const filterSessionsForUser = (
  sessions = [],
  { role = '', uid = '', userClass = '', labs = [] } = {}
) => {
  if (!Array.isArray(sessions) || sessions.length === 0) return [];
  const cleanUid = String(uid || '').trim();

  if (role === 'praktikan') {
    const enrolled = sessions.filter(
      (session) =>
        isSessionAssigned(session) && isStudentEnrolledInSession(session, cleanUid, userClass)
    );
    return deduplicateOneSessionPerPracticum(enrolled);
  }

  if (role === 'asisten') {
    const owned = filterSessionsForAsprak(sessions, labs, cleanUid);
    return deduplicateOneSessionPerPracticum(owned);
  }

  // Untuk Aslab (atau tampilan ringkasan global): hanya tampilkan sesi yang sudah terbagi
  const assignedSessions = sessions.filter(isSessionAssigned);
  return assignedSessions.length > 0 ? assignedSessions : sessions;
};

/**
 * Mengubah data sesi praktikum yang sudah ada (Khusus Asisten - SRS-FT-02)
 */
export const updateSession = async (sessionId, updateData) => {
  try {
    if (!sessionId) {
      throw new Error('Session ID wajib diisi');
    }
    const sanitizedUpdate = { ...updateData };
    if (updateData.labId) {
      const selectedLab = await getLabById(updateData.labId);
      if (!selectedLab || selectedLab.isActive === false) {
        throw new Error('Laboratorium yang dipilih tidak tersedia atau sedang nonaktif');
      }
      // Validasi penugasan Asprak saat memindahkan atau mengubah laboratorium sesi
      if (auth.currentUser?.uid && !canAsprakManageLab(selectedLab, auth.currentUser.uid)) {
        throw new Error(
          `Anda belum ditugaskan sebagai Asprak pada laboratorium "${selectedLab.name}". Pilih laboratorium yang menjadi tanggung jawab Anda.`
        );
      }
      sanitizedUpdate.labId = selectedLab.id;
      sanitizedUpdate.ruangLab = selectedLab.name;
      if (sanitizedUpdate.pertemuanPerMinggu == null) {
        sanitizedUpdate.pertemuanPerMinggu = selectedLab.pertemuanPerMinggu ?? 2;
      }
      if (sanitizedUpdate.totalPertemuan == null) {
        sanitizedUpdate.totalPertemuan = selectedLab.totalPertemuan ?? 12;
      }
    }

    // Sinkronkan ulang jadwalMulaiAt & jadwalSelesaiAt saat jam atau tanggal praktik diubah
    if (
      sanitizedUpdate.jamMulai ||
      sanitizedUpdate.jamSelesai ||
      sanitizedUpdate.tanggalPraktikum
    ) {
      const existingSnap = await getDoc(doc(db, COLLECTIONS.SESSIONS, sessionId));
      const existingData = existingSnap.exists() ? existingSnap.data() : {};
      const scheduleFields = buildSessionScheduleFields({
        tanggalPraktikum: sanitizedUpdate.tanggalPraktikum ?? existingData.tanggalPraktikum,
        jamMulai: sanitizedUpdate.jamMulai ?? existingData.jamMulai,
        jamSelesai: sanitizedUpdate.jamSelesai ?? existingData.jamSelesai,
      });
      sanitizedUpdate.tanggalPraktikum = scheduleFields.tanggalPraktikum;
      sanitizedUpdate.jadwalMulaiAt = scheduleFields.jadwalMulaiAt;
      sanitizedUpdate.jadwalSelesaiAt = scheduleFields.jadwalSelesaiAt;
    }

    if (sanitizedUpdate.pertemuanKe != null) {
      sanitizedUpdate.pertemuanKe = Math.max(1, Math.round(Number(sanitizedUpdate.pertemuanKe) || 1));
    }
    if (sanitizedUpdate.mingguKe != null) {
      sanitizedUpdate.mingguKe = Math.max(1, Math.round(Number(sanitizedUpdate.mingguKe) || 1));
    }

    const docRef = doc(db, COLLECTIONS.SESSIONS, sessionId);
    await updateDoc(docRef, {
      ...sanitizedUpdate,
      updatedAt: serverTimestamp(),
    });
    // Picu remote push perubahan jadwal ke praktikan kelas terkait secara non-blocking
    void dispatchRemotePushNotification({
      type: 'schedule_changed',
      sessionId,
      namaPraktikum: sanitizedUpdate.namaPraktikum,
      kelas: sanitizedUpdate.kelas,
      ruangLab: sanitizedUpdate.ruangLab,
      hari: sanitizedUpdate.hari,
      jamMulai: sanitizedUpdate.jamMulai,
      jamSelesai: sanitizedUpdate.jamSelesai,
    });
    return { success: true, message: 'Data sesi berhasil diperbarui' };
  } catch (error) {
    console.error('Error updateSession:', error);
    const friendlyMessage = error?.code === 'permission-denied'
      ? 'Akses ditolak (Missing or insufficient permissions). Pastikan akun Anda memiliki hak asisten pada laboratorium ini, sesi dibuat oleh Anda (atau role aslab), dan sesi belum berstatus SELESAI.'
      : error.message || 'Gagal memperbarui data sesi.';
    return { success: false, message: friendlyMessage };
  }
};

/**
 * Menghapus dokumen sesi praktikum dari Firestore (Khusus Asisten - SRS-FT-02)
 */
export const deleteSession = async (sessionId) => {
  try {
    if (!sessionId) {
      throw new Error('Session ID wajib diisi');
    }
    const docRef = doc(db, COLLECTIONS.SESSIONS, sessionId);
    await deleteDoc(docRef);
    return { success: true, message: 'Sesi praktikum berhasil dihapus' };
  } catch (error) {
    console.error('Error deleteSession:', error);
    const friendlyMessage = error?.code === 'permission-denied'
      ? 'Akses ditolak. Hanya pembuat sesi, Asprak yang ditugaskan pada lab ini, atau Aslab yang dapat menghapus sesi.'
      : error.message || 'Gagal menghapus sesi praktikum.';
    return { success: false, message: friendlyMessage };
  }
};

/**
 * Membuka sesi praktikum agar praktikan bisa presensi (SRS-FT-02 & SRS-FT-04)
 */
export const openSession = async (sessionId, catatan = '') => {
  try {
    const docRef = doc(db, COLLECTIONS.SESSIONS, sessionId);
    const sessionSnapshot = await getDoc(docRef);
    if (!sessionSnapshot.exists()) {
      throw new Error('Sesi praktikum tidak ditemukan');
    }

    const sessionData = sessionSnapshot.data();
    // Validasi transisi: sesi berstatus SELESAI sudah terkunci sesuai validSessionTransition di Rules
    if (sessionData.statusSesi === 'SELESAI') {
      throw new Error('Sesi praktikum sudah berstatus SELESAI dan tidak dapat dibuka kembali.');
    }

    const selectedLab = await getLabById(sessionData.labId);
    validateSessionLabConnection(sessionData, selectedLab);

    const updatePayload = {
      status: 'open',
      statusSesi: 'DIBUKA',
      ruangLab: selectedLab.name,
      waktuBuka: serverTimestamp(),
      catatanPembuka: catatan ? catatan.trim() : '',
      updatedAt: serverTimestamp(),
    };

    await updateDoc(docRef, updatePayload);
    // Picu remote push pembukaan sesi ke praktikan kelas terkait (background/terminated)
    void dispatchRemotePushNotification({
      type: 'session_opened',
      sessionId,
      namaPraktikum: sessionData.namaPraktikum,
      kelas: sessionData.kelas,
      ruangLab: selectedLab.name,
    });
    return { success: true, message: 'Sesi praktikum berhasil dibuka' };
  } catch (error) {
    console.error('Error openSession:', error);
    const friendlyMessage = error?.code === 'permission-denied'
      ? 'Akses ditolak. Pastikan Anda adalah pembuat sesi, Asprak yang ditugaskan pada lab ini, atau Aslab, dan sesi belum berstatus SELESAI.'
      : error.message || 'Gagal membuka sesi praktikum.';
    return { success: false, message: friendlyMessage };
  }
};

/**
 * Mencatat status baru TIDAK_HADIR (ABSENT) secara idempoten untuk peserta sesi
 * yang tidak melakukan presensi dan tidak memiliki izin disetujui setelah sesi berakhir/ditutup.
 *
 * @param {Object} sessionData - Dokumen sesi (wajib memuat id)
 * @param {Object} [options]
 * @param {Object|null} [options.lab] - Dokumen lab terkait (opsional; diambil otomatis jika kosong)
 * @param {'system_auto_close'|'asisten_close'} [options.recordedBy='system_auto_close']
 * @param {Object|null} [options.targetStudent] - Jika diisi (konteks praktikan), hanya cek & catat untuk 1 praktikan tersebut
 * @returns {Promise<{ recordedCount: number, skippedCount: number }>}
 */
export const recordAbsentStudentsForSession = async (
  sessionData,
  { lab = null, recordedBy = 'system_auto_close', targetStudent = null } = {}
) => {
  if (!sessionData?.id) {
    return { recordedCount: 0, skippedCount: 0 };
  }

  const sessionId = sessionData.id;
  const now = new Date();
  const tanggalStr = sessionData.tanggalPraktikum || formatDateToWibIso(now);

  // Jalur khusus praktikan: hanya cek & catat ketidakhadiran dirinya sendiri jika belum hadir/izin
  if (targetStudent?.uid) {
    const attendanceDocId = `${sessionId}_${targetStudent.uid}`;
    const attendanceRef = doc(db, COLLECTIONS.ATTENDANCES, attendanceDocId);
    const existingSnap = await getDoc(attendanceRef);
    if (existingSnap.exists()) {
      return { recordedCount: 0, skippedCount: 1 };
    }

    try {
      const leaveSnap = await getDoc(doc(db, COLLECTIONS.LEAVE_REQUESTS, attendanceDocId));
      if (leaveSnap.exists() && leaveSnap.data()?.status === 'approved') {
        return { recordedCount: 0, skippedCount: 1 };
      }
    } catch (_leaveErr) {
      // Lanjutkan jika dokumen izin belum ada atau tidak dapat diakses
    }

    await setDoc(attendanceRef, {
      id: attendanceDocId,
      sessionId,
      namaPraktikum: sessionData.namaPraktikum || 'Praktikum',
      topikMateri: sessionData.topikMateri || '',
      studentId: targetStudent.uid,
      studentName: targetStudent.nama || 'Praktikan',
      studentNim: targetStudent.nomorInduk || '-',
      studentClass: targetStudent.kelas || sessionData.kelas || '-',
      statusKehadiran: 'TIDAK_HADIR',
      isLate: false,
      lateMinutes: 0,
      attendancePunctuality: 'ABSENT',
      recordedBy,
      catatan: 'Sesi telah berakhir tanpa presensi maupun izin disetujui.',
      timestamp: serverTimestamp(),
      waktuPresensi: 'Tidak Hadir',
      tanggal: tanggalStr,
      labId: sessionData.labId || '',
      location: null,
      locationAccuracyMeters: null,
      distanceMeters: null,
      locationCapturedAt: null,
    });

    return { recordedCount: 1, skippedCount: 0 };
  }

  // Jalur Asisten / Aslab: proses seluruh peserta terdaftar pada sesi/lab
  const resolvedLab = lab || (sessionData.labId ? await getLabById(sessionData.labId) : null);
  const existingAttendancesSnap = await getDocs(
    query(collection(db, COLLECTIONS.ATTENDANCES), where('sessionId', '==', sessionId))
  );
  const existingAttendances = existingAttendancesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const approvedLeaveIds = new Set();
  try {
    const leaveSnap = await getDocs(
      query(collection(db, COLLECTIONS.LEAVE_REQUESTS), where('sessionId', '==', sessionId))
    );
    leaveSnap.docs.forEach((d) => {
      const data = d.data();
      if (data?.status === 'approved' && data?.studentId) {
        approvedLeaveIds.add(String(data.studentId).trim());
      }
    });
  } catch (leaveErr) {
    console.warn('[recordAbsentStudentsForSession] Gagal membaca leave_requests:', leaveErr);
  }

  const absentCandidates = selectAbsentCandidatesForSession({
    session: sessionData,
    lab: resolvedLab,
    existingAttendances,
    approvedLeaveStudentIds: approvedLeaveIds,
  });

  let recordedCount = 0;
  let skippedCount = existingAttendances.length;

  for (const candidate of absentCandidates) {
    const attendanceDocId = `${sessionId}_${candidate.studentId}`;
    const attendanceRef = doc(db, COLLECTIONS.ATTENDANCES, attendanceDocId);
    try {
      await setDoc(attendanceRef, {
        id: attendanceDocId,
        sessionId,
        namaPraktikum: sessionData.namaPraktikum || 'Praktikum',
        topikMateri: sessionData.topikMateri || '',
        studentId: candidate.studentId,
        studentName: candidate.studentName,
        studentNim: candidate.studentNim,
        studentClass: candidate.studentClass,
        statusKehadiran: 'TIDAK_HADIR',
        isLate: false,
        lateMinutes: 0,
        attendancePunctuality: 'ABSENT',
        recordedBy,
        catatan: 'Dicatat otomatis tidak hadir setelah jadwal sesi berakhir.',
        timestamp: serverTimestamp(),
        waktuPresensi: 'Tidak Hadir',
        tanggal: tanggalStr,
        labId: sessionData.labId || '',
        location: null,
        locationAccuracyMeters: null,
        distanceMeters: null,
        locationCapturedAt: null,
      });
      recordedCount += 1;
    } catch (writeErr) {
      // Abaikan jika sudah ada dokumen presensi atau tidak memenuhi aturan (idempoten)
      skippedCount += 1;
      console.warn(
        `[recordAbsentStudentsForSession] Melewati pencatatan TIDAK_HADIR untuk ${attendanceDocId}:`,
        writeErr?.message || writeErr
      );
    }
  }

  return { recordedCount, skippedCount };
};

/**
 * Menutup sesi secara otomatis jika waktu saat ini sudah melewati jadwalSelesaiAt,
 * lalu mencatat data TIDAK_HADIR bagi peserta yang tidak presensi.
 *
 * @param {Object} sessionData - Dokumen sesi lengkap beserta id
 * @param {Object} [options]
 * @returns {Promise<{ closed: boolean, recordedCount: number }>}
 */
export const autoCloseExpiredSessionAndRecordAbsences = async (
  sessionData,
  { lab = null, isAsistenUser = false, currentUserProfile = null } = {}
) => {
  if (!sessionData?.id || !isSessionScheduleExpired(sessionData)) {
    return { closed: false, recordedCount: 0 };
  }

  if (inFlightAutoCloseSessionIds.has(sessionData.id)) {
    return { closed: false, recordedCount: 0 };
  }

  inFlightAutoCloseSessionIds.add(sessionData.id);
  try {
    let closed = false;
    // 1. Jika status di Firestore masih DIBUKA, tutup otomatis menjadi SELESAI
    if (sessionData.status === 'open' && sessionData.statusSesi === 'DIBUKA') {
      const docRef = doc(db, COLLECTIONS.SESSIONS, sessionData.id);
      await updateDoc(docRef, {
        status: 'closed',
        statusSesi: 'SELESAI',
        waktuTutup: serverTimestamp(),
        autoClosedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      closed = true;
    }

    // 2. Catat TIDAK_HADIR untuk peserta yang tidak presensi dan tidak berizin disetujui
    let recordedCount = 0;
    if (isAsistenUser) {
      const result = await recordAbsentStudentsForSession(
        { ...sessionData, status: 'closed', statusSesi: 'SELESAI' },
        { lab, recordedBy: 'system_auto_close' }
      );
      recordedCount = result.recordedCount;
    } else if (
      currentUserProfile?.uid &&
      (!sessionData.kelas || !currentUserProfile.kelas || sessionData.kelas === currentUserProfile.kelas)
    ) {
      const result = await recordAbsentStudentsForSession(
        { ...sessionData, status: 'closed', statusSesi: 'SELESAI' },
        { recordedBy: 'system_auto_close', targetStudent: currentUserProfile }
      );
      recordedCount = result.recordedCount;
    }

    return { closed, recordedCount };
  } catch (error) {
    console.warn(
      `[autoCloseExpiredSessionAndRecordAbsences] Gagal auto-close sesi ${sessionData.id}:`,
      error?.message || error
    );
    return { closed: false, recordedCount: 0 };
  } finally {
    inFlightAutoCloseSessionIds.delete(sessionData.id);
  }
};

/**
 * Memindai daftar sesi dan menjalankan penutupan otomatis + pencatatan TIDAK_HADIR
 * pada sesi yang telah melewati jadwalSelesaiAt.
 *
 * @param {Array<Object>} sessions
 * @param {Object} [options]
 */
export const syncExpiredSessions = async (
  sessions = [],
  { labs = [], isAsistenUser = false, currentUserProfile = null } = {}
) => {
  if (!Array.isArray(sessions) || sessions.length === 0) return;

  const labMap = new Map((labs || []).map((lab) => [lab.id, lab]));
  const expiredCandidates = sessions.filter((session) => {
    if (!isSessionScheduleExpired(session)) return false;
    // Proses sesi yang masih open di DB agar segera berubah menjadi SELESAI,
    // atau sesi yang baru saja selesai (untuk melengkapi pencatatan TIDAK_HADIR bagi praktikan terkait)
    return session.status === 'open' || session.statusSesi === 'DIBUKA';
  });

  for (const session of expiredCandidates) {
    await autoCloseExpiredSessionAndRecordAbsences(session, {
      lab: labMap.get(session.labId) || null,
      isAsistenUser,
      currentUserProfile,
    });
  }
};

/**
 * Menutup sesi praktikum dan mengunci presensi (SRS-FT-02 & SRS-FT-04).
 * Sekaligus mencatat TIDAK_HADIR untuk peserta terdaftar yang tidak presensi dan tidak berizin disetujui.
 */
export const closeSession = async (sessionId) => {
  try {
    const docRef = doc(db, COLLECTIONS.SESSIONS, sessionId);
    const sessionSnapshot = await getDoc(docRef);
    if (!sessionSnapshot.exists()) {
      throw new Error('Sesi praktikum tidak ditemukan');
    }

    const sessionData = { id: sessionSnapshot.id, ...sessionSnapshot.data() };
    // Validasi transisi: hanya sesi berstatus DIBUKA yang dapat ditutup menjadi SELESAI
    if (!(sessionData.status === 'open' && sessionData.statusSesi === 'DIBUKA')) {
      throw new Error('Sesi praktikum sudah ditutup atau belum dibuka.');
    }

    await updateDoc(docRef, {
      status: 'closed',
      statusSesi: 'SELESAI',
      waktuTutup: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Catat TIDAK_HADIR secara non-blocking untuk peserta yang belum hadir & tidak punya izin approved
    const absentResult = await recordAbsentStudentsForSession(
      { ...sessionData, status: 'closed', statusSesi: 'SELESAI' },
      { recordedBy: 'asisten_close' }
    ).catch((err) => {
      console.warn('[closeSession] Gagal mencatat TIDAK_HADIR otomatis:', err);
      return { recordedCount: 0, skippedCount: 0 };
    });

    return {
      success: true,
      absentRecordedCount: absentResult.recordedCount,
      message:
        absentResult.recordedCount > 0
          ? `Sesi praktikum berhasil ditutup. ${absentResult.recordedCount} peserta tanpa presensi dicatat TIDAK HADIR.`
          : 'Sesi praktikum berhasil ditutup',
    };
  } catch (error) {
    console.error('Error closeSession:', error);
    const friendlyMessage = error?.code === 'permission-denied'
      ? 'Akses ditolak. Pastikan Anda adalah pembuat sesi, Asprak yang ditugaskan pada lab ini, atau Aslab.'
      : error.message || 'Gagal menutup sesi praktikum.';
    return { success: false, message: friendlyMessage };
  }
};

/**
 * ============================================================================
 * 2. PRESENSI TERINTEGRASI & VALIDASI 1x PER SESI (SRS-FT-03)
 * ============================================================================
 */

/**
 * Memeriksa apakah praktikan sudah pernah presensi pada sesi tertentu
 */
export const checkExistingAttendance = async (sessionId, studentId) => {
  try {
    if (!sessionId || !studentId) return false;

    // 1. Cek langsung via deterministic doc ID: `${sessionId}_${studentId}`
    const docRef = doc(db, COLLECTIONS.ATTENDANCES, `${sessionId}_${studentId}`);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      return true;
    }

    // 2. Fallback query where
    const q = query(
      collection(db, COLLECTIONS.ATTENDANCES),
      where('sessionId', '==', sessionId),
      where('studentId', '==', studentId)
    );
    const querySnap = await getDocs(q);
    return !querySnap.empty;
  } catch (error) {
    console.error('Error checkExistingAttendance:', error);
    return false;
  }
};

/**
 * Mencatat presensi praktikan ke Firestore dengan pencegahan presensi ganda (SRS-FT-03)
 */
export const submitAttendance = async ({ sessionId, deviceLocation }) => {
  try {
    return await backendRequest('/api/attendance', {
      method: 'POST',
      body: JSON.stringify({
        sessionId,
        location: deviceLocation,
      }),
    });
  } catch (error) {
    return {
      success: false,
      message: error?.message || 'Presensi tidak dapat diproses oleh server.',
    };
  }
};

/**
 * @deprecated Jalur tulis langsung dipertahankan sementara untuk kompatibilitas
 * migrasi. Firestore Rules menolaknya; gunakan submitAttendance melalui backend.
 */
export const submitAttendanceDirectLegacy = async ({
  sessionId,
  studentId,
  studentName,
  studentNim,
  studentClass = '',
  statusKehadiran = 'HADIR',
  catatan = '',
  deviceLocation,
}) => {
  try {
    if (!sessionId || !studentId) {
      throw new Error('Sesi ID dan Mahasiswa ID wajib disertakan');
    }
    if (!auth.currentUser || auth.currentUser.uid !== studentId) {
      throw new Error('Identitas pengguna tidak sesuai dengan akun yang sedang login');
    }
    if (!deviceLocation) {
      throw new Error('Lokasi perangkat wajib disertakan untuk presensi');
    }

    // 1. Validasi keberadaan & status sesi
    const sessionSnap = await getDoc(doc(db, COLLECTIONS.SESSIONS, sessionId));
    if (!sessionSnap.exists()) {
      throw new Error('Sesi praktikum tidak ditemukan di sistem');
    }
    const sessionData = { id: sessionSnap.id, ...sessionSnap.data() };
    const now = new Date();

    // 1a. Jika jadwal sesi telah melewati jadwalSelesaiAt, tutup sesi otomatis & tolak presensi
    if (isSessionScheduleExpired(sessionData, now)) {
      void autoCloseExpiredSessionAndRecordAbsences(sessionData, {
        isAsistenUser: false,
        currentUserProfile: {
          uid: studentId,
          nama: studentName,
          nomorInduk: studentNim,
          kelas: studentClass || sessionData.kelas,
        },
      });
      return {
        success: false,
        message:
          'Presensi ditolak: Jadwal sesi praktikum telah selesai. Sesi ditutup otomatis dan status Anda dicatat TIDAK HADIR.',
      };
    }

    // 1b. Validasi ketat status === 'open' && statusSesi === 'DIBUKA' agar selaras dengan Firestore Rules
    const isSesiOpen = isSessionOpenForAttendance(sessionData, now);

    if (!isSesiOpen) {
      const isInconsistentStatus =
        sessionData.status === 'open' || sessionData.statusSesi === 'DIBUKA';
      return {
        success: false,
        message: isInconsistentStatus
          ? 'Presensi ditolak: Status sesi tidak sinkron di server (status dan statusSesi harus sama-sama terbuka). Hubungi asisten untuk membuka ulang sesi.'
          : 'Presensi ditolak: Sesi praktikum saat ini belum dibuka atau sudah ditutup oleh asisten.',
      };
    }

    // Validasi keanggotaan praktikan (mendukung daftarPesertaIds lintas kelas acak & fallback kelas)
    if (!isStudentEnrolledInSession(sessionData, studentId, studentClass)) {
      const cleanStudentClass = String(studentClass || '').trim();
      const cleanSessionClass = String(sessionData.kelas || '').trim();
      return {
        success: false,
        message:
          Array.isArray(sessionData.daftarPesertaIds) && sessionData.daftarPesertaIds.length > 0
            ? `Presensi ditolak: Akun Anda tidak terdaftar sebagai peserta pada sesi ${sessionData.namaPraktikum || ''} kelas ${cleanSessionClass}.`
            : `Presensi ditolak: Kelas akun Anda (${cleanStudentClass}) tidak sesuai dengan kelas sesi (${cleanSessionClass}).`,
      };
    }

    if (!sessionData.labId) {
      return {
        success: false,
        message: 'Presensi ditolak: Sesi belum dikaitkan dengan lokasi laboratorium.',
      };
    }

    const labData = await getLabById(sessionData.labId);
    if (!labData || labData.isActive === false || !labData.location) {
      return {
        success: false,
        message: 'Presensi ditolak: Konfigurasi lokasi laboratorium tidak tersedia.',
      };
    }

    const validatedLocation = validateCoordinates(
      deviceLocation.latitude,
      deviceLocation.longitude
    );
    const locationAccuracyMeters = Number(deviceLocation.accuracyMeters);
    if (
      !Number.isFinite(locationAccuracyMeters) ||
      locationAccuracyMeters < 0 ||
      locationAccuracyMeters > MAX_LOCATION_ACCURACY_METERS
    ) {
      return {
        success: false,
        message: `Presensi ditolak: Akurasi lokasi wajib maksimal ${MAX_LOCATION_ACCURACY_METERS} meter.`,
      };
    }
    const capturedAt = Number(deviceLocation.capturedAt);
    if (
      !Number.isFinite(capturedAt) ||
      Date.now() - capturedAt > 60_000 ||
      capturedAt > Date.now() + 5_000
    ) {
      return {
        success: false,
        message: 'Presensi ditolak: Lokasi perangkat sudah kedaluwarsa.',
      };
    }

    const distanceMeters = calculateDistanceMeters(validatedLocation, {
      latitude: labData.location.latitude,
      longitude: labData.location.longitude,
    });
    const labRadiusMeters = Number(labData.radiusMeters) || 50;
    if (distanceMeters > labRadiusMeters) {
      return {
        success: false,
        message: `Presensi ditolak: Jarak perangkat ${Math.round(distanceMeters)} meter, di luar radius ${labRadiusMeters} meter.`,
      };
    }

    // 2. Validasi pencegahan presensi ganda (SRS-FT-03: tidak dapat presensi 2x pada sesi yang sama)
    const alreadyAttended = await checkExistingAttendance(sessionId, studentId);
    if (alreadyAttended) {
      return {
        success: false,
        message: 'Presensi ditolak: Anda sudah melakukan presensi pada sesi ini. Presensi hanya diperbolehkan satu kali.',
      };
    }

    // 3. Gunakan Deterministic Doc ID `${sessionId}_${studentId}` untuk proteksi idempotensi level basis data
    const attendanceDocId = `${sessionId}_${studentId}`;
    const attendanceDocRef = doc(db, COLLECTIONS.ATTENDANCES, attendanceDocId);

    const jamStr = String(now.getHours()).padStart(2, '0');
    const menitStr = String(now.getMinutes()).padStart(2, '0');
    const detikStr = String(now.getSeconds()).padStart(2, '0');
    const waktuPresensiStr = `${jamStr}:${menitStr}:${detikStr} WIB`;

    // 4. Evaluasi toleransi keterlambatan berbasis JADWAL MULAI (+15 menit setelah jadwal dimulai)
    // Prioritas: jadwalMulaiAt -> (tanggalPraktikum + jamMulai) -> waktuBuka -> now
    const scheduleBounds = parseSessionScheduleBounds(sessionData, now);
    const sessionStartTime = scheduleBounds.startMs != null ? new Date(scheduleBounds.startMs) : now;

    const gracePeriodMinutes = Number(
      sessionData.gracePeriodMinutes ?? labData.gracePeriodMinutes ?? 15
    );
    const nominalDenda = Number(
      sessionData.lateFineAmount ?? labData.lateFineAmount ?? 10000
    );

    const lateness = evaluateAttendanceLateness({
      attendanceTime: now,
      sessionStartTime,
      gracePeriodMinutes,
    });

    const payload = {
      id: attendanceDocId,
      sessionId,
      namaPraktikum: sessionData.namaPraktikum || 'Praktikum',
      topikMateri: sessionData.topikMateri || '',
      studentId,
      studentName: studentName || 'Praktikan',
      studentNim: studentNim || '-',
      studentClass: studentClass || sessionData.kelas || 'A',
      statusKehadiran: statusKehadiran.toUpperCase(), // 'HADIR' (tidak pernah diubah oleh pembayaran denda)
      isLate: lateness.isLate,
      lateMinutes: lateness.lateMinutes,
      attendancePunctuality: lateness.attendancePunctuality,
      recordedBy: 'student',
      catatan: catatan ? catatan.trim() : '',
      timestamp: serverTimestamp(),
      waktuPresensi: waktuPresensiStr,
      tanggal: formatDateToWibIso(now),
      labId: sessionData.labId,
      location: new GeoPoint(validatedLocation.latitude, validatedLocation.longitude),
      locationAccuracyMeters,
      distanceMeters,
      locationCapturedAt: Timestamp.fromMillis(capturedAt),
    };

    await setDoc(attendanceDocRef, payload);

    // 5. Jika terlambat, buat tagihan denda idempoten pada koleksi fines (SRS-FT-21)
    let fineResult = null;
    if (lateness.isLate) {
      fineResult = await createLateFineIfNeeded({
        session: {
          id: sessionId,
          ...sessionData,
          lateFineAmount: nominalDenda,
          gracePeriodMinutes,
        },
        attendanceId: attendanceDocId,
        student: {
          studentId,
          studentName: studentName || 'Praktikan',
          studentNim: studentNim || '-',
          studentClass: studentClass || sessionData.kelas || 'A',
        },
        latenessResult: lateness,
      });
    }

    return {
      success: true,
      id: attendanceDocId,
      message: lateness.isLate
        ? `Presensi tercatat terlambat (+${lateness.lateMinutes} menit). Tagihan denda sebesar Rp ${nominalDenda.toLocaleString('id-ID')} telah dibuat.`
        : 'Presensi Anda berhasil dicatat tepat waktu ke dalam Cloud Firestore!',
      data: payload,
      isLate: lateness.isLate,
      lateMinutes: lateness.lateMinutes,
      attendancePunctuality: lateness.attendancePunctuality,
      fineCreated: fineResult?.created || false,
      fineAmount: fineResult?.fine?.amount || (lateness.isLate ? nominalDenda : 0),
    };
  } catch (error) {
    console.error('Error submitAttendance:', error);
    const friendlyMessage = error?.code === 'permission-denied'
      ? 'Akses ditolak (Missing or insufficient permissions). Pastikan akun Anda memiliki role "praktikan" aktif di Firestore, kelas akun sesuai kelas sesi, akurasi GPS <= 50 m, dan jam perangkat sinkron.'
      : error.message || 'Gagal menyimpan presensi ke Firestore';
    return {
      success: false,
      message: friendlyMessage,
    };
  }
};

/**
 * Mengambil riwayat kehadiran seorang praktikan dari Firestore
 */
export const getStudentAttendanceHistory = async (studentId) => {
  try {
    const q = query(
      collection(db, COLLECTIONS.ATTENDANCES),
      where('studentId', '==', studentId)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    // Sort descending by timestamp or tanggal
    return list.sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));
  } catch (error) {
    console.error('Error getStudentAttendanceHistory:', error);
    return [];
  }
};

/**
 * ============================================================================
 * 3. REAL-TIME LISTENER / ON_SNAPSHOT (SRS-FT-04)
 * ============================================================================
 */

/**
 * Mendengarkan pembaruan seluruh sesi praktikum secara real-time
 */
export const subscribeToSessions = (
  onUpdate,
  onError,
  { role = '', userId = '' } = {}
) => {
  let q;

  if (role === 'aslab') {
    q = query(collection(db, COLLECTIONS.SESSIONS));
  } else if (role === 'asisten' && userId) {
    const sourceSessions = new Map();
    let assignedSessionUnsubscribers = [];
    const emitMergedSessions = () => {
      const merged = new Map();
      sourceSessions.forEach((sessions) => {
        sessions.forEach((session) => merged.set(session.id, session));
      });
      onUpdate([...merged.values()]);
    };
    const mapSessionSnapshot = (snapshot) => snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));

    const ownedSessionsQuery = query(
      collection(db, COLLECTIONS.SESSIONS),
      where('asistenId', '==', userId)
    );
    const unsubscribeOwnedSessions = onSnapshot(
      ownedSessionsQuery,
      (snapshot) => {
        sourceSessions.set('owned', mapSessionSnapshot(snapshot));
        emitMergedSessions();
      },
      onError
    );

    const assignedLabsQuery = query(
      collection(db, COLLECTIONS.LABS),
      where('asprakIds', 'array-contains', userId)
    );
    const unsubscribeAssignedLabs = onSnapshot(
      assignedLabsQuery,
      (snapshot) => {
        assignedSessionUnsubscribers.forEach((unsubscribe) => unsubscribe());
        assignedSessionUnsubscribers = [];
        [...sourceSessions.keys()]
          .filter((key) => key.startsWith('labs:'))
          .forEach((key) => sourceSessions.delete(key));

        const labIds = snapshot.docs.map((labDoc) => labDoc.id);
        for (let index = 0; index < labIds.length; index += 30) {
          const chunk = labIds.slice(index, index + 30);
          const sourceKey = `labs:${index / 30}`;
          const assignedSessionsQuery = query(
            collection(db, COLLECTIONS.SESSIONS),
            where('labId', 'in', chunk)
          );
          assignedSessionUnsubscribers.push(onSnapshot(
            assignedSessionsQuery,
            (sessionSnapshot) => {
              sourceSessions.set(sourceKey, mapSessionSnapshot(sessionSnapshot));
              emitMergedSessions();
            },
            onError
          ));
        }

        emitMergedSessions();
      },
      onError
    );

    return () => {
      unsubscribeOwnedSessions();
      unsubscribeAssignedLabs();
      assignedSessionUnsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  } else if (role === 'praktikan' && userId) {
    q = query(
      collection(db, COLLECTIONS.SESSIONS),
      where('daftarPesertaIds', 'array-contains', userId)
    );
  } else {
    onUpdate([]);
    return () => {};
  }

  return onSnapshot(
    q,
    (snapshot) => {
      const sessions = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      onUpdate(sessions);
    },
    (err) => {
      console.error('Snapshot error subscribeToSessions:', err);
      if (onError) onError(err);
    }
  );
};

/**
 * Mendengarkan sesi yang berstatus 'open' / 'DIBUKA' secara real-time
 */
export const subscribeToActiveSessions = (onUpdate, onError) => {
  const q = query(
    collection(db, COLLECTIONS.SESSIONS),
    where('status', '==', 'open')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const activeSessions = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      onUpdate(activeSessions);
    },
    (err) => {
      console.error('Snapshot error subscribeToActiveSessions:', err);
      if (onError) onError(err);
    }
  );
};

/**
 * Mendengarkan daftar presensi pada satu sesi tertentu secara real-time (Untuk Asisten)
 */
export const subscribeToSessionAttendances = (sessionId, onUpdate, onError) => {
  if (!sessionId) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, COLLECTIONS.ATTENDANCES),
    where('sessionId', '==', sessionId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const attendances = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      onUpdate(attendances);
    },
    (err) => {
      console.error('Snapshot error subscribeToSessionAttendances:', err);
      if (onError) onError(err);
    }
  );
};

/**
 * Mendengarkan status presensi praktikan tertentu pada sesi aktif secara real-time (Untuk Praktikan)
 */
export const subscribeToUserAttendance = (sessionId, studentId, onUpdate, onError) => {
  if (!sessionId || !studentId) {
    onUpdate(null);
    return () => {};
  }

  const docRef = doc(db, COLLECTIONS.ATTENDANCES, `${sessionId}_${studentId}`);
  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        onUpdate({ id: docSnap.id, ...docSnap.data() });
      } else {
        onUpdate(null);
      }
    },
    (err) => {
      console.error('Snapshot error subscribeToUserAttendance:', err);
      if (onError) onError(err);
    }
  );
};
