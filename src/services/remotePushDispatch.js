/**
 * @file src/services/remotePushDispatch.js
 * @description Pengirim Remote Push Notification (FCM v1 via Expo Push API) lintas perangkat
 * secara langsung tanpa bergantung server lokal localhost:4000.
 *
 * Membaca Expo Push Token penerima yang relevan dari koleksi Firestore `device_push_tokens`,
 * menyusun payload judul/isi/deep-link sesuai kasus SRS-FT-13 & SRS-FT-24, lalu mengirimnya
 * langsung ke `https://exp.host/--/api/v2/push/send`.
 */

import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { auth, db } from '../config/firebase';

export const EXPO_PUSH_API_URL = 'https://exp.host/--/api/v2/push/send';
export const DEVICE_PUSH_TOKENS_COLLECTION = 'device_push_tokens';

const cleanText = (value) => String(value ?? '').trim();

// Memastikan hanya token dengan format resmi Expo yang diteruskan ke API.
const isValidExpoPushToken = (token) =>
  typeof token === 'string' && /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token.trim());

const formatRupiah = (amount) =>
  `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;

/**
 * Menyusun judul, isi, dan payload deep-link notifikasi berdasarkan tipe event.
 * Diekspor sebagai fungsi murni agar mudah diuji pada unit test.
 *
 * @param {Object} payload - Input event dari service (session, leave, fine, payment)
 * @returns {{ title: string, body: string, data: Record<string, unknown> }|null}
 */
export const buildDirectPushNotificationPayload = (payload = {}) => {
  // Tipe event menentukan judul, body, dan deep-link tujuan.
  const type = cleanText(payload.type);
  if (!type) return null;

  if (type === 'session_opened') {
    const sessionId = cleanText(payload.sessionId);
    const namaPraktikum = cleanText(payload.namaPraktikum) || 'Praktikum';
    const kelas = cleanText(payload.kelas);
    const ruangLab = cleanText(payload.ruangLab) || 'Lab';
    return {
      title: 'Sesi Praktikum Dibuka 🔔',
      body: `${namaPraktikum}${kelas ? ` (${kelas})` : ''} di ${ruangLab} telah dibuka. Segera lakukan presensi!`,
      data: {
        type: 'session_opened',
        sessionId,
        route: '/presensi-lokasi',
        eventKey: `session_opened:${sessionId}`,
      },
    };
  }

  if (type === 'schedule_changed') {
    const sessionId = cleanText(payload.sessionId);
    const namaPraktikum = cleanText(payload.namaPraktikum) || 'Praktikum';
    const kelas = cleanText(payload.kelas);
    const hari = cleanText(payload.hari);
    const jamMulai = cleanText(payload.jamMulai);
    const jamSelesai = cleanText(payload.jamSelesai);
    const jadwal = [hari, jamMulai && jamSelesai ? `${jamMulai} - ${jamSelesai}` : jamMulai]
      .filter(Boolean)
      .join(', ');
    return {
      title: 'Perubahan Jadwal Praktikum 📅',
      body: `Jadwal ${namaPraktikum}${kelas ? ` (${kelas})` : ''} diperbarui${jadwal ? `: ${jadwal}` : ''}.`,
      data: {
        type: 'schedule_changed',
        sessionId,
        route: '/(tabs)',
        eventKey: `schedule_changed:${sessionId}:${jadwal}`,
      },
    };
  }

  if (type === 'leave_decision') {
    const requestId = cleanText(payload.requestId);
    const decision = cleanText(payload.decision).toLowerCase();
    const isApproved = decision === 'approved' || decision === 'disetujui';
    const sessionName = cleanText(payload.sessionName) || 'Praktikum';
    return {
      title: isApproved ? 'Pengajuan Izin Disetujui ✅' : 'Pengajuan Izin Ditolak ❌',
      body: `Pengajuan izin Anda untuk ${sessionName} telah ${isApproved ? 'DISETUJUI' : 'DITOLAK'} oleh asisten.`,
      data: {
        type: 'leave_decision',
        requestId,
        decision: isApproved ? 'approved' : 'rejected',
        route: '/status-izin',
        eventKey: `leave_decision:${requestId}:${isApproved ? 'approved' : 'rejected'}`,
      },
    };
  }

  if (type === 'new_leave_request') {
    const requestId = cleanText(payload.requestId);
    const sessionId = cleanText(payload.sessionId);
    const studentName = cleanText(payload.studentName) || 'Praktikan';
    const sessionName = cleanText(payload.sessionName) || 'Praktikum';
    return {
      title: 'Pengajuan Izin Baru 📝',
      body: `${studentName} mengajukan izin untuk ${sessionName}. Ketuk untuk meninjau.`,
      data: {
        type: 'new_leave_request',
        requestId,
        sessionId,
        route: '/review-izin',
        eventKey: `new_leave_request:${requestId}`,
      },
    };
  }

  if (type === 'fine_created') {
    const fineId = cleanText(payload.fineId);
    const sessionName = cleanText(payload.sessionName) || 'Praktikum';
    return {
      title: 'Tagihan Denda Baru',
      body: `Tagihan denda ${sessionName} sebesar ${formatRupiah(payload.amount)} telah diterbitkan.`,
      data: {
        type: 'fine_created',
        fineId,
        route: '/tagihan-denda',
        eventKey: `fine_created:${fineId}`,
      },
    };
  }

  if (type === 'payment_success' || type === 'payment_failed' || type === 'payment_pending') {
    const externalId = cleanText(payload.externalId);
    const sessionName = cleanText(payload.sessionName) || 'Praktikum';
    const amountStr = formatRupiah(payload.amount);
    const isSuccess = type === 'payment_success';
    const isPending = type === 'payment_pending';
    return {
      title: isSuccess
        ? 'Pembayaran Denda Berhasil'
        : isPending
          ? 'Pembayaran Menunggu Konfirmasi'
          : 'Pembayaran Denda Gagal',
      body: isSuccess
        ? `Pembayaran denda ${sessionName} sebesar ${amountStr} berhasil dikonfirmasi.`
        : isPending
          ? `Pembayaran denda ${sessionName} sebesar ${amountStr} masih menunggu konfirmasi.`
          : `Pembayaran denda ${sessionName} sebesar ${amountStr} gagal. Silakan coba kembali.`,
      data: {
        type,
        externalId,
        route: isSuccess ? '/riwayat-pembayaran' : '/tagihan-denda',
        eventKey: `${type}:${externalId}`,
      },
    };
  }

  return null;
};

/**
 * Mengambil seluruh Expo Push Token dari koleksi `device_push_tokens` sesuai kriteria penerima.
 */
const resolveTargetExpoTokens = async (payload, senderUid) => {
  const type = cleanText(payload.type);
  // FIREBASE REFERENCE: Registry global token perangkat penerima.
  const tokensRef = collection(db, DEVICE_PUSH_TOKENS_COLLECTION);

  // 1. Notifikasi khusus satu mahasiswa pemilik (keputusan izin, denda, pembayaran)
  if (
    type === 'leave_decision' ||
    type === 'fine_created' ||
    type === 'payment_success' ||
    type === 'payment_failed' ||
    type === 'payment_pending'
  ) {
    let targetUid = cleanText(payload.studentId);
    if (!targetUid && type === 'leave_decision' && payload.requestId) {
      // FIREBASE HIT: Membaca pemilik pengajuan izin sebagai target push.
      const leaveSnap = await getDoc(doc(db, 'leave_requests', payload.requestId));
      if (leaveSnap.exists()) targetUid = cleanText(leaveSnap.data()?.studentId);
    }
    if (!targetUid) return [];

    // FIREBASE HIT: Mengambil semua perangkat milik UID target.
    const snap = await getDocs(query(tokensRef, where('uid', '==', targetUid)));
    return [...new Set(snap.docs.map((d) => d.data()?.token).filter(isValidExpoPushToken))];
  }

  // 2. Notifikasi sesi dibuka / jadwal berubah -> praktikan dengan kelas yang cocok
  if (type === 'session_opened' || type === 'schedule_changed') {
    let sessionClass = cleanText(payload.kelas);
    if (!sessionClass && payload.sessionId) {
      const sessionSnap = await getDoc(doc(db, 'sessions', payload.sessionId));
      if (sessionSnap.exists()) sessionClass = cleanText(sessionSnap.data()?.kelas);
    }

    // FIREBASE HIT: Membaca registry untuk memilih penerima sesuai kelas/role.
    const snap = await getDocs(tokensRef);
    const targetTokens = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      if (!isValidExpoPushToken(data.token)) return;
      if (senderUid && data.uid === senderUid) return;
      const roles = Array.isArray(data.roles) ? data.roles : [];
      if (!roles.includes('praktikan')) return;
      if (sessionClass && cleanText(data.kelas).toLowerCase() !== sessionClass.toLowerCase()) {
        return;
      }
      targetTokens.push(data.token);
    });
    return [...new Set(targetTokens)];
  }

  // 3. Pengajuan izin baru -> Asprak pengelola lab / pemilik sesi (fallback semua Asprak aktif)
  if (type === 'new_leave_request') {
    const targetAssistantUids = new Set();
    if (payload.sessionId) {
      const sessionSnap = await getDoc(doc(db, 'sessions', payload.sessionId));
      if (sessionSnap.exists()) {
        const sessionData = sessionSnap.data() || {};
        if (sessionData.asistenId) targetAssistantUids.add(cleanText(sessionData.asistenId));
        if (sessionData.labId) {
          const labSnap = await getDoc(doc(db, 'labs', sessionData.labId));
          const asprakIds = labSnap.exists() ? labSnap.data()?.asprakIds : [];
          if (Array.isArray(asprakIds)) {
            asprakIds.forEach((id) => {
              if (cleanText(id)) targetAssistantUids.add(cleanText(id));
            });
          }
        }
      }
    }

    // FIREBASE HIT: Fallback membaca registry token ketika target eksplisit tidak tersedia.
    const snap = await getDocs(tokensRef);
    const matchedTokens = [];
    const fallbackAsistenTokens = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      if (!isValidExpoPushToken(data.token)) return;
      if (senderUid && data.uid === senderUid) return;
      const roles = Array.isArray(data.roles) ? data.roles : [];
      if (!roles.includes('asisten') && !roles.includes('aslab')) return;
      fallbackAsistenTokens.push(data.token);
      if (targetAssistantUids.has(cleanText(data.uid))) {
        matchedTokens.push(data.token);
      }
    });

    return [...new Set(matchedTokens.length > 0 ? matchedTokens : fallbackAsistenTokens)];
  }

  return [];
};

/**
 * Mengirim Remote Push Notification langsung ke Expo Push API (FCM v1) secara non-blocking
 * sehingga notifikasi langsung muncul di foreground, background, maupun terminated tanpa butuh server lokal.
 *
 * @param {Object} payload - Data event notifikasi
 * @returns {Promise<{ ok: boolean, sentCount?: number, message?: string }>}
 */
export const dispatchRemotePushNotification = async (payload) => {
  // Membentuk payload presentasi sebelum melakukan query penerima.
  try {
    const senderUid = auth.currentUser?.uid || '';
    if (!senderUid || !payload?.type) {
      return { ok: false, message: 'Pengguna belum login atau tipe event kosong.' };
    }

    // Lengkapi metadata sesi/izin dari Firestore bila belum disertakan pemanggil
    const enrichedPayload = { ...payload };
    if (
      (enrichedPayload.type === 'session_opened' || enrichedPayload.type === 'schedule_changed') &&
      enrichedPayload.sessionId &&
      !enrichedPayload.namaPraktikum
    ) {
      const sessionSnap = await getDoc(doc(db, 'sessions', enrichedPayload.sessionId));
      if (sessionSnap.exists()) {
        const s = sessionSnap.data() || {};
        enrichedPayload.namaPraktikum = s.namaPraktikum;
        enrichedPayload.kelas = enrichedPayload.kelas || s.kelas;
        enrichedPayload.ruangLab = enrichedPayload.ruangLab || s.ruangLab;
        enrichedPayload.hari = enrichedPayload.hari || s.hari;
        enrichedPayload.jamMulai = enrichedPayload.jamMulai || s.jamMulai;
        enrichedPayload.jamSelesai = enrichedPayload.jamSelesai || s.jamSelesai;
      }
    }

    if (
      enrichedPayload.type === 'leave_decision' &&
      enrichedPayload.requestId &&
      (!enrichedPayload.studentId || !enrichedPayload.sessionName)
    ) {
      const leaveSnap = await getDoc(doc(db, 'leave_requests', enrichedPayload.requestId));
      if (leaveSnap.exists()) {
        const l = leaveSnap.data() || {};
        enrichedPayload.studentId = enrichedPayload.studentId || l.studentId;
        enrichedPayload.sessionName = enrichedPayload.sessionName || l.sessionName;
        enrichedPayload.decision = enrichedPayload.decision || l.status;
      }
    }

    const notification = buildDirectPushNotificationPayload(enrichedPayload);
    if (!notification) {
      return { ok: false, message: 'Tipe notifikasi tidak dikenali.' };
    }

    const targetTokens = await resolveTargetExpoTokens(enrichedPayload, senderUid);
    if (targetTokens.length === 0) {
      return { ok: true, sentCount: 0, message: 'Belum ada perangkat penerima yang mendaftarkan push token.' };
    }

    const messages = targetTokens.map((to) => ({
      to,
      title: notification.title,
      body: notification.body,
      data: notification.data,
      sound: 'default',
      priority: 'high',
      channelId: 'praktikum',
    }));

    let sentCount = 0;
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      // EXTERNAL API HIT: Mengirim satu batch pesan ke Expo Push API.
      const response = await fetch(EXPO_PUSH_API_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });

      const result = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(result.data)) {
        sentCount += result.data.filter((ticket) => ticket?.status === 'ok').length;
      }
    }

    return { ok: true, sentCount };
  } catch (error) {
    console.warn('[remotePushDispatch] Pengiriman Expo Push gagal:', error?.message || error);
    return { ok: false, message: error?.message || 'Gagal mengirim remote push notification.' };
  }
};
