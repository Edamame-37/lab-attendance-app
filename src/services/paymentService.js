/**
 * Service pembayaran client untuk backend Xendit dan subscription status di Firestore.
 * Secret Xendit tidak pernah digunakan di mobile; client hanya mengirim Firebase ID token.
 */
import { db } from '../config/firebase';
import { backendRequest, getBackendApiUrl } from './backendApi';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';

const PAYMENT_REQUEST_TIMEOUT_MS = 20_000;

const isTimeoutError = (error) =>
  error?.name === 'AbortError' || error?.code === 'ABORT_ERR';

const isNetworkError = (error) =>
  error instanceof TypeError ||
  /network request failed|failed to fetch|fetch failed|connectexception|failed to connect/i.test(
    String(error?.message || '')
  );

/** BACKEND HIT: Mengirim request terautentikasi ke payment backend dengan batas waktu. */
async function paymentRequest(endpoint, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    PAYMENT_REQUEST_TIMEOUT_MS
  );

  try {
    return await backendRequest(endpoint, {
      ...options,
      signal: controller.signal,
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(
        'Waktu permintaan pembayaran habis. Periksa koneksi internet lalu coba lagi.'
      );
    }

    if (isNetworkError(error)) {
      throw new Error(
        'Layanan pembayaran tidak dapat dihubungi. Periksa koneksi internet Anda lalu coba lagi.'
      );
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Membuat invoice/transaksi pembayaran untuk satu dokumen denda. */
export async function createFinePaymentTransaction(fineId) {
  // Fine ID menjadi kunci referensi backend dan wajib tersedia.
  if (!fineId) {
    throw new Error('ID tagihan tidak ditemukan.');
  }

  // BACKEND HIT: Endpoint akan memvalidasi ownership denda melalui Firebase Admin.
  return paymentRequest('/api/payments/create', {
    method: 'POST',
    body: JSON.stringify({ fineId }),
  });
}

/** Meminta backend menyinkronkan status invoice terbaru dari Xendit. */
export async function syncPaymentStatus(externalId) {
  // External ID mengidentifikasi transaksi pada Firestore dan Xendit.
  if (!externalId) {
    throw new Error('ID transaksi tidak ditemukan.');
  }

  // Encode ID sebelum ditempatkan pada URL path.
  return paymentRequest(
    `/api/payments/status/${encodeURIComponent(externalId)}`
  );
}

/** FIREBASE HIT: Subscription transaksi pembayaran milik satu praktikan. */
export function subscribeStudentPaymentTransactions(
  studentId,
  onUpdate,
  onError
) {
  // Query dibatasi studentId agar client tidak mengambil transaksi pengguna lain.
  const paymentQuery = query(
    collection(db, 'payment_transactions'),
    where('studentId', '==', studentId)
  );

  // onSnapshot mengirim data awal dan setiap perubahan berikutnya.
  return onSnapshot(
    paymentQuery,
    (snapshot) => {
      // Mengubah DocumentSnapshot menjadi object yang menyertakan document ID.
      const transactions = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      // Mengurutkan transaksi terbaru terlebih dahulu untuk riwayat pembayaran.
      transactions.sort((a, b) => {
        const dateA = a.createdAt?.toMillis?.() || 0;
        const dateB = b.createdAt?.toMillis?.() || 0;
        return dateB - dateA;
      });

      // Menyerahkan data siap-render kepada subscriber.
      onUpdate(transactions);
    },
    onError
  );
}

/** FIREBASE HIT: Subscription tagihan denda milik satu praktikan. */
export function subscribeStudentFinesRealtime(
  studentId,
  onUpdate,
  onError
) {
  // Query hanya mengambil fine dengan studentId yang sesuai.
  const fineQuery = query(
    collection(db, 'fines'),
    where('studentId', '==', studentId)
  );

  // Listener dikembalikan agar caller dapat melakukan unsubscribe saat unmount.
  return onSnapshot(
    fineQuery,
    (snapshot) => {
      // Memetakan snapshot menjadi object domain sederhana.
      const fines = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      // Mengirim daftar terbaru ke screen/hook.
      onUpdate(fines);
    },
    onError
  );
}

/** BACKEND HIT: Health check untuk memastikan payment backend dapat dijangkau. */
export async function checkPaymentBackend() {
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    PAYMENT_REQUEST_TIMEOUT_MS
  );

  try {
    // Endpoint health tidak membutuhkan payload.
    const response = await fetch(`${getBackendApiUrl()}/health`, {
      signal: controller.signal,
    });

    // Status non-2xx dianggap backend tidak siap.
    if (!response.ok) {
      throw new Error('Payment backend tidak dapat dihubungi.');
    }

    // Mengembalikan metadata health backend.
    return response.json();
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(
        'Pemeriksaan layanan pembayaran melebihi batas waktu. Periksa koneksi internet Anda.'
      );
    }

    if (isNetworkError(error)) {
      throw new Error(
        'Layanan pembayaran tidak dapat dihubungi. Periksa koneksi internet Anda lalu coba lagi.'
      );
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
