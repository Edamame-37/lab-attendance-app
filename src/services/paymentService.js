/**
 * Service pembayaran client untuk backend Xendit dan subscription status di Firestore.
 * Secret Xendit tidak pernah digunakan di mobile; client hanya mengirim Firebase ID token.
 */
import { auth, db } from '../config/firebase';
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';

// Menghapus trailing slash agar penggabungan endpoint tidak menghasilkan double slash.
const PAYMENT_API_URL = process.env.EXPO_PUBLIC_PAYMENT_API_URL?.replace(
  /\/+$/,
  ''
);

/** Memastikan base URL backend tersedia sebelum request dilakukan. */
function getPaymentApiUrl() {
  // Konfigurasi kosong harus gagal dengan pesan eksplisit, bukan request ke URL invalid.
  if (!PAYMENT_API_URL) {
    throw new Error(
      'EXPO_PUBLIC_PAYMENT_API_URL belum dikonfigurasi untuk layanan pembayaran.'
    );
  }

  // Mengembalikan URL yang sudah dinormalisasi.
  return PAYMENT_API_URL;
}

/** FIREBASE AUTH: Mengambil ID token pengguna sebagai Bearer token backend. */
async function getAuthToken() {
  // Auth instance menyimpan user yang sedang login.
  const currentUser = auth.currentUser;

  // Backend tidak boleh dipanggil tanpa identitas pengguna.
  if (!currentUser) {
    throw new Error('Silakan login terlebih dahulu.');
  }

  // FIREBASE HIT: SDK dapat me-refresh token sebelum mengembalikannya.
  return currentUser.getIdToken();
}

/** BACKEND HIT: Mengirim request terautentikasi ke payment backend. */
async function paymentRequest(endpoint, options = {}) {
  // Mengambil token terbaru untuk setiap operasi sensitif.
  const token = await getAuthToken();

  // Menggabungkan opsi caller dengan header autentikasi wajib.
  const response = await fetch(`${getPaymentApiUrl()}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  // Response non-JSON dipetakan menjadi object kosong agar error handling tetap aman.
  const result = await response.json().catch(() => ({}));

  // Mengubah response HTTP gagal menjadi exception domain.
  if (!response.ok) {
    throw new Error(
      result.message || 'Layanan pembayaran sedang bermasalah.'
    );
  }

  // Mengembalikan payload backend yang sudah diparse.
  return result;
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
  // Endpoint health tidak membutuhkan payload.
  const response = await fetch(`${getPaymentApiUrl()}/health`);

  // Status non-2xx dianggap backend tidak siap.
  if (!response.ok) {
    throw new Error('Payment backend tidak dapat dihubungi.');
  }

  // Mengembalikan metadata health backend.
  return response.json();
}
