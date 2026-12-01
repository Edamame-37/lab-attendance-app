/**
 * @file src/services/remotePushDispatch.js
 * @description Helper ringan (tanpa dependensi native Expo) untuk mengirim permintaan
 * Remote Push Notification ke backend Express (`POST /api/notifications/dispatch`)
 * menggunakan Firebase ID Token secara best-effort (non-blocking).
 */

import { auth } from '../config/firebase';

const PUSH_API_BASE_URL =
  process.env.EXPO_PUBLIC_PAYMENT_API_URL || 'http://localhost:4000';

/**
 * Memicu pengiriman Remote Push Notification (FCM/Expo Push) lewat backend terautentikasi.
 * Kegagalan koneksi backend tidak pernah menggagalkan operasi Firestore utama.
 *
 * @param {Object} payload - Data event ({ type, sessionId, requestId, fineId, decision })
 * @returns {Promise<{ ok: boolean, message?: string }>}
 */
export const dispatchRemotePushNotification = async (payload) => {
  try {
    const currentUser = auth.currentUser;
    if (!currentUser || !payload?.type) {
      return { ok: false, message: 'Pengguna belum login atau tipe event kosong.' };
    }

    const idToken = await currentUser.getIdToken();
    const response = await fetch(`${PUSH_API_BASE_URL}/api/notifications/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      return { ok: false, message: errData.message || `HTTP ${response.status}` };
    }

    return { ok: true };
  } catch (error) {
    console.warn('[remotePushDispatch] Remote push dispatch dilewati:', error?.message || error);
    return { ok: false, message: error?.message || 'Backend push tidak dapat dijangkau.' };
  }
};
