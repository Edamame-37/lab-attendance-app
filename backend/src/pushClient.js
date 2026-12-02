/**
 * @file backend/src/pushClient.js
 * @description Klien pengirim Remote Push Notification ke Expo Push API v2
 * (https://exp.host/--/api/v2/push/send) dengan pemecahan batch 100 pesan
 * serta pembersihan otomatis token perangkat yang sudah tidak terdaftar (DeviceNotRegistered).
 */

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const DEFAULT_CHANNEL_ID = 'praktikum';
const MAX_EXPO_BATCH_SIZE = 100;

/**
 * Memvalidasi apakah string merupakan Expo Push Token yang sah.
 *
 * @param {unknown} token
 * @returns {boolean}
 */
function isValidExpoPushToken(token) {
  if (typeof token !== 'string') return false;
  return /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token.trim());
}

/**
 * Memecah array menjadi potongan-potongan berukuran maksimal `chunkSize`.
 *
 * @template T
 * @param {T[]} items
 * @param {number} [chunkSize=100]
 * @returns {T[][]}
 */
function chunkArray(items = [], chunkSize = MAX_EXPO_BATCH_SIZE) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const size = Math.max(1, Number(chunkSize) || MAX_EXPO_BATCH_SIZE);
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Menyusun payload pesan Expo Push API dengan channel Android 'praktikum' dan prioritas tinggi
 * agar tetap muncul saat aplikasi berada di background maupun terminated.
 *
 * @param {Object} params
 * @param {string[]} params.tokens
 * @param {string} params.title
 * @param {string} params.body
 * @param {Record<string, unknown>} [params.data={}]
 * @returns {Array<Object>}
 */
function buildExpoPushMessages({ tokens = [], title, body, data = {} }) {
  const uniqueTokens = [...new Set(tokens.map((t) => String(t || '').trim()).filter(isValidExpoPushToken))];
  return uniqueTokens.map((to) => ({
    to,
    title,
    body,
    data,
    sound: 'default',
    priority: 'high',
    channelId: DEFAULT_CHANNEL_ID,
  }));
}

/**
 * Mengirim daftar pesan ke Expo Push API secara batch (maks 100 per request).
 * Mengembalikan jumlah terkirim dan daftar token yang gagal karena DeviceNotRegistered.
 *
 * @param {Array<Object>} messages
 * @returns {Promise<{ sentCount: number, invalidTokens: string[], tickets: Array<Object> }>}
 */
async function sendExpoPushMessages(messages = []) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { sentCount: 0, invalidTokens: [], tickets: [] };
  }

  const batches = chunkArray(messages, MAX_EXPO_BATCH_SIZE);
  const invalidTokens = [];
  const tickets = [];
  let sentCount = 0;

  for (const batch of batches) {
    const response = await fetch(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(batch),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result?.errors?.[0]?.message || `Expo Push API gagal (HTTP ${response.status}).`);
    }

    const batchTickets = Array.isArray(result.data) ? result.data : [];
    batchTickets.forEach((ticket, index) => {
      tickets.push(ticket);
      if (ticket?.status === 'ok') {
        sentCount += 1;
      } else if (ticket?.details?.error === 'DeviceNotRegistered' && batch[index]?.to) {
        invalidTokens.push(batch[index].to);
      }
    });
  }

  return { sentCount, invalidTokens, tickets };
}

/**
 * Membaca seluruh Expo Push Token dari subkoleksi `users/{uid}/push_tokens` untuk daftar UID,
 * mengirim remote push, lalu menghapus token usang (DeviceNotRegistered) secara otomatis.
 *
 * @param {FirebaseFirestore.Firestore} adminDb
 * @param {string[]} uids
 * @param {{ title: string, body: string, data?: Record<string, unknown> }} notification
 * @returns {Promise<{ targetUsers: number, targetTokens: number, sentCount: number, removedInvalid: number }>}
 */
async function sendPushToUsers(adminDb, uids = [], { title, body, data = {} }) {
  const uniqueUids = [...new Set(uids.map((u) => String(u || '').trim()).filter(Boolean))];
  if (uniqueUids.length === 0) {
    return { targetUsers: 0, targetTokens: 0, sentCount: 0, removedInvalid: 0 };
  }

  const tokenRefMap = new Map();
  const tokens = [];

  await Promise.all(
    uniqueUids.map(async (uid) => {
      const snap = await adminDb
        .collection('users')
        .doc(uid)
        .collection('push_tokens')
        .get();

      snap.forEach((docSnap) => {
        const token = docSnap.data()?.token;
        if (isValidExpoPushToken(token)) {
          tokens.push(token);
          tokenRefMap.set(token, docSnap.ref);
        }
      });
    })
  );

  const messages = buildExpoPushMessages({ tokens, title, body, data });
  if (messages.length === 0) {
    return { targetUsers: uniqueUids.length, targetTokens: 0, sentCount: 0, removedInvalid: 0 };
  }

  const { sentCount, invalidTokens } = await sendExpoPushMessages(messages);

  // Hapus token yang sudah tidak terdaftar agar pengiriman berikutnya tetap bersih
  if (invalidTokens.length > 0) {
    await Promise.all(
      invalidTokens.map((invalidToken) => {
        const ref = tokenRefMap.get(invalidToken);
        return ref ? ref.delete().catch(() => {}) : Promise.resolve();
      })
    );
  }

  return {
    targetUsers: uniqueUids.length,
    targetTokens: messages.length,
    sentCount,
    removedInvalid: invalidTokens.length,
  };
}

module.exports = {
  EXPO_PUSH_ENDPOINT,
  DEFAULT_CHANNEL_ID,
  isValidExpoPushToken,
  chunkArray,
  buildExpoPushMessages,
  sendExpoPushMessages,
  sendPushToUsers,
};
