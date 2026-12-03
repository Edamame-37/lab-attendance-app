/**
 * Service pengajuan izin praktikan dan proses review asisten.
 * Seluruh write dibuat idempoten melalui document ID gabungan session dan student.
 */
import {
  collection,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';

import { db } from '../config/firebase';
import { dispatchRemotePushNotification } from './remotePushDispatch';

// Nama koleksi dipusatkan agar seluruh query izin menggunakan target yang sama.
const COLLECTION_NAME = 'leave_requests';

/** Mengubah berbagai bentuk timestamp menjadi millisecond untuk sorting lokal. */
const getCreatedAtMillis = (createdAt) => {
  // Firebase Timestamp SDK menyediakan helper toMillis.
  if (typeof createdAt?.toMillis === 'function') {
    return createdAt.toMillis();
  }

  // Object hasil serialisasi Firestore dapat hanya memiliki field seconds.
  if (typeof createdAt?.seconds === 'number') {
    return createdAt.seconds * 1000;
  }

  // String tanggal diparse sebagai fallback; nilai invalid ditempatkan paling akhir.
  const parsedTimestamp = Date.parse(createdAt);
  return Number.isFinite(parsedTimestamp) ? parsedTimestamp : 0;
};

/** Mengurutkan pengajuan terbaru tanpa memutasi array milik caller. */
export const sortLeaveRequestsByCreatedAt = (requests = []) => {
  return [...requests].sort(
    (firstRequest, secondRequest) =>
      getCreatedAtMillis(secondRequest.createdAt) -
      getCreatedAtMillis(firstRequest.createdAt)
  );
};

/** FIREBASE HIT: Membuat pengajuan izin baru secara idempoten. */
export const submitLeaveRequest = async (payload) => {
  // Payload wajib tersedia sebelum destructuring.
  if (!payload) {
    throw new Error('Data pengajuan izin belum lengkap.');
  }

  // Mengambil hanya field domain yang digunakan untuk dokumen izin.
  const {
    studentId,
    studentName,
    studentNim,
    sessionId,
    sessionName,
    labId,
    reason,
  } = payload;

  // Identitas user dan sesi wajib lengkap agar rules dapat memvalidasi ownership.
  if (
    !studentId ||
    !studentName ||
    !studentNim ||
    !sessionId ||
    !sessionName ||
    !labId ||
    typeof reason !== 'string'
  ) {
    throw new Error('Data pengajuan izin belum lengkap.');
  }

  // Alasan disimpan tanpa whitespace luar.
  const cleanReason = reason.trim();

  // Batas minimal mencegah alasan yang tidak informatif.
  if (cleanReason.length < 10) {
    throw new Error('Alasan izin minimal 10 karakter.');
  }

  // Batas maksimal menjaga ukuran dokumen dan UI tetap wajar.
  if (cleanReason.length > 1000) {
    throw new Error('Alasan izin maksimal 1.000 karakter.');
  }

  // ID deterministik memastikan satu praktikan hanya memiliki satu request per sesi.
  const requestId = `${sessionId}_${studentId}`;
  // FIREBASE REFERENCE: Menunjuk leave_requests/{sessionId_studentId}.
  const requestRef = doc(db, COLLECTION_NAME, requestId);

  // Membentuk schema lengkap yang sesuai firestore.rules.
  const requestData = {
    studentId,
    studentName,
    studentNim,
    sessionId,
    sessionName,
    labId,
    reason: cleanReason,
    aiCategory: payload.aiCategory || null,
    aiStatus: payload.aiStatus || 'unknown',
    aiExperimental: payload.aiExperimental ?? true,
    aiScoreType: payload.aiScoreType || null,
    status: 'pending',
    reviewedBy: null,
    reviewedByUid: null,
    reviewedAt: null,
    // Server timestamp mencegah ketergantungan pada jam perangkat.
    createdAt: serverTimestamp(),
  };

  try {
    // Gunakan return value transaksi agar kondisi "sudah mengajukan izin" ditangani
    // secara informatif tanpa throw exception maupun console.error (LogBox merah).
    // FIREBASE HIT: Transaction membaca request lama lalu membuat dokumen bila belum ada.
    const txResult = await runTransaction(db, async (transaction) => {
      const existingRequest = await transaction.get(requestRef);

      // Dokumen yang sudah ada tidak ditimpa agar keputusan lama tetap terjaga.
      if (existingRequest.exists()) {
        const existingData = existingRequest.data() || {};
        return {
          alreadySubmitted: true,
          existingStatus: existingData.status || 'pending',
        };
      }

      // Write dilakukan di transaction yang sama dengan pemeriksaan eksistensi.
      transaction.set(requestRef, requestData);
      return { alreadySubmitted: false };
    });

    // Mengembalikan hasil informatif tanpa menjadikan duplikasi sebagai error teknis.
    if (txResult?.alreadySubmitted) {
      return {
        success: false,
        alreadySubmitted: true,
        id: requestId,
        existingStatus: txResult.existingStatus,
        message: 'Kamu sudah pernah mengajukan izin untuk sesi ini.',
      };
    }

    // Picu remote push pengajuan izin baru ke Asprak pengelola lab sesi terkait
    // EXTERNAL PUSH: Notifikasi dikirim non-blocking agar penyimpanan izin tidak tertahan.
    void dispatchRemotePushNotification({
      type: 'new_leave_request',
      requestId,
      sessionId,
      studentName,
      sessionName,
    });

    // Menandai bahwa dokumen baru berhasil dibuat.
    return {
      success: true,
      alreadySubmitted: false,
      id: requestId,
    };
  } catch (error) {
    // Mencatat error teknis sebelum diteruskan ke screen.
    console.error(
      '[permissionService] Gagal menyimpan pengajuan:',
      error
    );

    throw error;
  }
};

/** FIREBASE HIT: Subscription realtime izin milik satu praktikan. */
export const subscribeStudentLeaveRequests = (
  studentId,
  onUpdate,
  onError
) => {
  // Tanpa UID, caller menerima daftar kosong dan unsubscribe no-op.
  if (!studentId) {
    onUpdate([]);
    return () => {};
  }

  // Query ownership sesuai studentId yang login.
  const q = query(
    collection(db, COLLECTION_NAME),
    where('studentId', '==', studentId)
  );

  // FIREBASE HIT: onSnapshot mengirim initial snapshot dan perubahan berikutnya.
  return onSnapshot(
    q,
    (snapshot) => {
      // Snapshot dipetakan dan diurutkan terbaru dahulu untuk UI.
      const items = sortLeaveRequestsByCreatedAt(
        snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }))
      );

      // Menyerahkan data bersih kepada subscriber.
      onUpdate(items);
    },
    (error) => {
      console.error(
        '[permissionService] Gagal memantau pengajuan:',
        error
      );

      if (onError) onError(error);
    }
  );
};

/** FIREBASE HIT: Subscription seluruh izin untuk antrian review asisten. */
export const subscribeAllLeaveRequests = (
  onUpdate,
  onError,
  { role = '', userId = '' } = {}
) => {
  const handleError = (error) => {
    console.error('[permissionService] Gagal memantau pengajuan:', error);
    if (onError) onError(error);
  };

  if (role === 'aslab') {
    const allRequestsQuery = query(
      collection(db, COLLECTION_NAME),
      orderBy('createdAt', 'desc')
    );
    return onSnapshot(
      allRequestsQuery,
      (snapshot) => onUpdate(snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }))),
      handleError
    );
  }

  if (role !== 'asisten' || !userId) {
    onUpdate([]);
    return () => {};
  }

  let leaveUnsubscribers = [];
  const labQuery = query(
    collection(db, 'labs'),
    where('asprakIds', 'array-contains', userId)
  );

  const unsubscribeLabs = onSnapshot(
    labQuery,
    (labSnapshot) => {
      leaveUnsubscribers.forEach((unsubscribe) => unsubscribe());
      leaveUnsubscribers = [];

      const labIds = labSnapshot.docs.map((labDoc) => labDoc.id);
      if (labIds.length === 0) {
        onUpdate([]);
        return;
      }

      const chunks = [];
      for (let index = 0; index < labIds.length; index += 30) {
        chunks.push(labIds.slice(index, index + 30));
      }

      const resultsByChunk = new Map();
      chunks.forEach((labIdChunk, chunkIndex) => {
        const requestsQuery = query(
          collection(db, COLLECTION_NAME),
          where('labId', 'in', labIdChunk)
        );
        const unsubscribe = onSnapshot(
          requestsQuery,
          (snapshot) => {
            resultsByChunk.set(chunkIndex, snapshot.docs.map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            })));
            onUpdate(sortLeaveRequestsByCreatedAt(
              [...resultsByChunk.values()].flat()
            ));
          },
          handleError
        );
        leaveUnsubscribers.push(unsubscribe);
      });
    },
    handleError
  );

  return () => {
    unsubscribeLabs();
    leaveUnsubscribers.forEach((unsubscribe) => unsubscribe());
  };
};

/** FIREBASE HIT: Memproses keputusan izin menggunakan transaction. */
export const reviewLeaveRequest = async (
  requestId,
  decision,
  assistantName,
  assistantUid
) => {
  // Request ID wajib menunjuk dokumen yang akan direview.
  if (!requestId) {
    throw new Error('ID pengajuan tidak tersedia.');
  }

  // Hanya dua transisi keputusan yang didukung domain.
  if (!['approved', 'rejected'].includes(decision)) {
    throw new Error('Keputusan harus approved atau rejected.');
  }

  // Nama reviewer ditampilkan dalam riwayat keputusan.
  const reviewer = assistantName?.trim();

  if (!reviewer) {
    throw new Error('Nama Asisten tidak tersedia.');
  }

  // UID reviewer diperlukan untuk audit dan security rules.
  if (!assistantUid) {
    throw new Error('UID Asisten tidak tersedia.');
  }

  try {
    // FIREBASE REFERENCE: Dokumen izin yang akan diputuskan.
    const requestRef = doc(db, COLLECTION_NAME, requestId);

    // Menyimpan metadata penerima untuk push setelah transaction selesai.
    let reviewedLeaveMeta = null;

    // FIREBASE HIT: Read dan update atomik mencegah dua reviewer memutus request yang sama.
    await runTransaction(db, async (transaction) => {
      const requestSnapshot = await transaction.get(requestRef);

      // Request harus ada sebelum status diperiksa.
      if (!requestSnapshot.exists()) {
        throw new Error('Pengajuan izin tidak ditemukan.');
      }

      const requestData = requestSnapshot.data();

      // Hanya status pending yang boleh bertransisi.
      if (requestData.status !== 'pending') {
        throw new Error(
          'Pengajuan ini sudah pernah diputuskan.'
        );
      }

      // Mengambil data minimum yang diperlukan remote push.
      reviewedLeaveMeta = {
        studentId: requestData.studentId,
        sessionName: requestData.sessionName,
      };

      // Menyimpan keputusan dan jejak reviewer dengan server time.
      transaction.update(requestRef, {
        status: decision,
        reviewedBy: reviewer,
        reviewedByUid: assistantUid,
        reviewedAt: serverTimestamp(),
      });
    });

    // Picu remote push keputusan izin langsung ke perangkat praktikan pemilik pengajuan
    // EXTERNAL PUSH: Keputusan dikirim non-blocking ke perangkat praktikan.
    void dispatchRemotePushNotification({
      type: 'leave_decision',
      requestId,
      decision,
      studentId: reviewedLeaveMeta?.studentId,
      sessionName: reviewedLeaveMeta?.sessionName,
    });

    return { success: true };
  } catch (error) {
    console.error(
      '[permissionService] Gagal memproses pengajuan:',
      error
    );

    throw error;
  }
};
