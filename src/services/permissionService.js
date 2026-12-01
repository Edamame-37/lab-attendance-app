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

const COLLECTION_NAME = 'leave_requests';

const getCreatedAtMillis = (createdAt) => {
  if (typeof createdAt?.toMillis === 'function') {
    return createdAt.toMillis();
  }

  if (typeof createdAt?.seconds === 'number') {
    return createdAt.seconds * 1000;
  }

  const parsedTimestamp = Date.parse(createdAt);
  return Number.isFinite(parsedTimestamp) ? parsedTimestamp : 0;
};

export const sortLeaveRequestsByCreatedAt = (requests = []) => {
  return [...requests].sort(
    (firstRequest, secondRequest) =>
      getCreatedAtMillis(secondRequest.createdAt) -
      getCreatedAtMillis(firstRequest.createdAt)
  );
};

// Membuat pengajuan izin baru dari Praktikan.
export const submitLeaveRequest = async (payload) => {
  if (!payload) {
    throw new Error('Data pengajuan izin belum lengkap.');
  }

  const {
    studentId,
    studentName,
    studentNim,
    sessionId,
    sessionName,
    reason,
  } = payload;

  if (
    !studentId ||
    !studentName ||
    !studentNim ||
    !sessionId ||
    !sessionName ||
    typeof reason !== 'string'
  ) {
    throw new Error('Data pengajuan izin belum lengkap.');
  }

  const cleanReason = reason.trim();

  if (cleanReason.length < 10) {
    throw new Error('Alasan izin minimal 10 karakter.');
  }

  if (cleanReason.length > 1000) {
    throw new Error('Alasan izin maksimal 1.000 karakter.');
  }

  const requestId = `${sessionId}_${studentId}`;
  const requestRef = doc(db, COLLECTION_NAME, requestId);

  const requestData = {
    studentId,
    studentName,
    studentNim,
    sessionId,
    sessionName,
    reason: cleanReason,
    aiCategory: payload.aiCategory || null,
    aiStatus: payload.aiStatus || 'unknown',
    aiExperimental: payload.aiExperimental ?? true,
    aiScoreType: payload.aiScoreType || null,
    status: 'pending',
    reviewedBy: null,
    reviewedByUid: null,
    reviewedAt: null,
    createdAt: serverTimestamp(),
  };

  try {
    // Gunakan return value transaksi agar kondisi "sudah mengajukan izin" ditangani
    // secara informatif tanpa throw exception maupun console.error (LogBox merah).
    const txResult = await runTransaction(db, async (transaction) => {
      const existingRequest = await transaction.get(requestRef);

      if (existingRequest.exists()) {
        const existingData = existingRequest.data() || {};
        return {
          alreadySubmitted: true,
          existingStatus: existingData.status || 'pending',
        };
      }

      transaction.set(requestRef, requestData);
      return { alreadySubmitted: false };
    });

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
    void dispatchRemotePushNotification({
      type: 'new_leave_request',
      requestId,
      sessionId,
      studentName,
      sessionName,
    });

    return {
      success: true,
      alreadySubmitted: false,
      id: requestId,
    };
  } catch (error) {
    console.error(
      '[permissionService] Gagal menyimpan pengajuan:',
      error
    );

    throw error;
  }
};

// Memantau pengajuan milik Praktikan.
export const subscribeStudentLeaveRequests = (
  studentId,
  onUpdate,
  onError
) => {
  if (!studentId) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, COLLECTION_NAME),
    where('studentId', '==', studentId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = sortLeaveRequestsByCreatedAt(
        snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }))
      );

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

// Memantau seluruh pengajuan untuk Asisten.
export const subscribeAllLeaveRequests = (
  onUpdate,
  onError
) => {
  const q = query(
    collection(db, COLLECTION_NAME),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));

      onUpdate(items);
    },
    (error) => {
      console.error(
        '[permissionService] Gagal memantau seluruh pengajuan:',
        error
      );

      if (onError) onError(error);
    }
  );
};

// Memproses keputusan Asisten menggunakan Firestore Transaction.
export const reviewLeaveRequest = async (
  requestId,
  decision,
  assistantName,
  assistantUid
) => {
  if (!requestId) {
    throw new Error('ID pengajuan tidak tersedia.');
  }

  if (!['approved', 'rejected'].includes(decision)) {
    throw new Error('Keputusan harus approved atau rejected.');
  }

  const reviewer = assistantName?.trim();

  if (!reviewer) {
    throw new Error('Nama Asisten tidak tersedia.');
  }

  if (!assistantUid) {
    throw new Error('UID Asisten tidak tersedia.');
  }

  try {
    const requestRef = doc(db, COLLECTION_NAME, requestId);

    let reviewedLeaveMeta = null;

    await runTransaction(db, async (transaction) => {
      const requestSnapshot = await transaction.get(requestRef);

      if (!requestSnapshot.exists()) {
        throw new Error('Pengajuan izin tidak ditemukan.');
      }

      const requestData = requestSnapshot.data();

      if (requestData.status !== 'pending') {
        throw new Error(
          'Pengajuan ini sudah pernah diputuskan.'
        );
      }

      reviewedLeaveMeta = {
        studentId: requestData.studentId,
        sessionName: requestData.sessionName,
      };

      transaction.update(requestRef, {
        status: decision,
        reviewedBy: reviewer,
        reviewedByUid: assistantUid,
        reviewedAt: serverTimestamp(),
      });
    });

    // Picu remote push keputusan izin langsung ke perangkat praktikan pemilik pengajuan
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