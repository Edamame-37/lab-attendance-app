import { auth, db } from '../config/firebase';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';

const PAYMENT_API_URL = process.env.EXPO_PUBLIC_PAYMENT_API_URL?.replace(
  /\/+$/,
  ''
);

function getPaymentApiUrl() {
  if (!PAYMENT_API_URL) {
    throw new Error(
      'EXPO_PUBLIC_PAYMENT_API_URL belum dikonfigurasi untuk layanan pembayaran.'
    );
  }

  return PAYMENT_API_URL;
}

// Mengambil Firebase ID Token.
async function getAuthToken() {
  const currentUser = auth.currentUser;

  if (!currentUser) {
    throw new Error('Silakan login terlebih dahulu.');
  }

  return currentUser.getIdToken();
}

// Mengirim request ke backend.
async function paymentRequest(endpoint, options = {}) {
  const token = await getAuthToken();

  const response = await fetch(`${getPaymentApiUrl()}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.message || 'Layanan pembayaran sedang bermasalah.'
    );
  }

  return result;
}

// Membuat transaksi pembayaran denda.
export async function createFinePaymentTransaction(fineId) {
  if (!fineId) {
    throw new Error('ID tagihan tidak ditemukan.');
  }

  return paymentRequest('/api/payments/create', {
    method: 'POST',
    body: JSON.stringify({ fineId }),
  });
}

// Mengecek status pembayaran dari backend dan Xendit.
export async function syncPaymentStatus(externalId) {
  if (!externalId) {
    throw new Error('ID transaksi tidak ditemukan.');
  }

  return paymentRequest(
    `/api/payments/status/${encodeURIComponent(externalId)}`
  );
}

// Mendengarkan transaksi pembayaran praktikan secara realtime.
export function subscribeStudentPaymentTransactions(
  studentId,
  onUpdate,
  onError
) {
  const paymentQuery = query(
    collection(db, 'payment_transactions'),
    where('studentId', '==', studentId)
  );

  return onSnapshot(
    paymentQuery,
    (snapshot) => {
      const transactions = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      transactions.sort((a, b) => {
        const dateA = a.createdAt?.toMillis?.() || 0;
        const dateB = b.createdAt?.toMillis?.() || 0;
        return dateB - dateA;
      });

      onUpdate(transactions);
    },
    onError
  );
}

// Mendengarkan tagihan denda praktikan secara realtime.
export function subscribeStudentFinesRealtime(
  studentId,
  onUpdate,
  onError
) {
  const fineQuery = query(
    collection(db, 'fines'),
    where('studentId', '==', studentId)
  );

  return onSnapshot(
    fineQuery,
    (snapshot) => {
      const fines = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      onUpdate(fines);
    },
    onError
  );
}

// Mengecek koneksi backend.
export async function checkPaymentBackend() {
  const response = await fetch(`${getPaymentApiUrl()}/health`);

  if (!response.ok) {
    throw new Error('Payment backend tidak dapat dihubungi.');
  }

  return response.json();
}
