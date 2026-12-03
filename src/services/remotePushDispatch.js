/**
 * Remote push dispatch selalu melewati backend terautentikasi. Client tidak
 * pernah membaca token perangkat pengguna lain atau memanggil Expo Push API.
 */
import { backendRequest } from './backendApi';

const cleanText = (value) => String(value ?? '').trim();
const formatRupiah = (amount) => `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;

/**
 * Membentuk presentasi notifikasi untuk preview dan unit test. Backend tetap
 * menjadi sumber otoritatif untuk penerima, judul, isi, dan deep link push.
 */
export const buildDirectPushNotificationPayload = (payload = {}) => {
  const type = cleanText(payload.type);
  if (!type) return null;

  if (type === 'session_opened') {
    const sessionId = cleanText(payload.sessionId);
    const name = cleanText(payload.namaPraktikum) || 'Praktikum';
    const className = cleanText(payload.kelas);
    const lab = cleanText(payload.ruangLab) || 'Lab';
    return {
      title: 'Sesi Praktikum Dibuka 🔔',
      body: `${name}${className ? ` (${className})` : ''} di ${lab} telah dibuka. Segera lakukan presensi!`,
      data: {
        type,
        sessionId,
        route: '/presensi-lokasi',
        eventKey: `${type}:${sessionId}`,
      },
    };
  }

  if (type === 'schedule_changed') {
    const sessionId = cleanText(payload.sessionId);
    const name = cleanText(payload.namaPraktikum) || 'Praktikum';
    const className = cleanText(payload.kelas);
    const schedule = [
      cleanText(payload.hari),
      [cleanText(payload.jamMulai), cleanText(payload.jamSelesai)].filter(Boolean).join(' - '),
    ].filter(Boolean).join(', ');
    return {
      title: 'Perubahan Jadwal Praktikum 📅',
      body: `Jadwal ${name}${className ? ` (${className})` : ''} diperbarui${schedule ? `: ${schedule}` : ''}.`,
      data: {
        type,
        sessionId,
        route: '/(tabs)',
        eventKey: `${type}:${sessionId}:${schedule}`,
      },
    };
  }

  if (type === 'leave_decision') {
    const requestId = cleanText(payload.requestId);
    const approved = ['approved', 'disetujui'].includes(cleanText(payload.decision).toLowerCase());
    return {
      title: approved ? 'Pengajuan Izin Disetujui ✅' : 'Pengajuan Izin Ditolak ❌',
      body: `Pengajuan izin Anda untuk ${cleanText(payload.sessionName) || 'Praktikum'} telah ${approved ? 'DISETUJUI' : 'DITOLAK'} oleh asisten.`,
      data: {
        type,
        requestId,
        decision: approved ? 'approved' : 'rejected',
        route: '/status-izin',
        eventKey: `${type}:${requestId}:${approved ? 'approved' : 'rejected'}`,
      },
    };
  }

  if (type === 'new_leave_request') {
    const requestId = cleanText(payload.requestId);
    return {
      title: 'Pengajuan Izin Baru 📝',
      body: `${cleanText(payload.studentName) || 'Praktikan'} mengajukan izin untuk ${cleanText(payload.sessionName) || 'Praktikum'}. Ketuk untuk meninjau.`,
      data: {
        type,
        requestId,
        sessionId: cleanText(payload.sessionId),
        route: '/review-izin',
        eventKey: `${type}:${requestId}`,
      },
    };
  }

  if (type === 'fine_created') {
    const fineId = cleanText(payload.fineId);
    return {
      title: 'Tagihan Denda Baru',
      body: `Tagihan denda ${cleanText(payload.sessionName) || 'Praktikum'} sebesar ${formatRupiah(payload.amount)} telah diterbitkan.`,
      data: {
        type,
        fineId,
        route: '/tagihan-denda',
        eventKey: `${type}:${fineId}`,
      },
    };
  }

  if (['payment_success', 'payment_failed', 'payment_pending'].includes(type)) {
    const externalId = cleanText(payload.externalId);
    const success = type === 'payment_success';
    const pending = type === 'payment_pending';
    return {
      title: success
        ? 'Pembayaran Denda Berhasil'
        : pending
          ? 'Pembayaran Menunggu Konfirmasi'
          : 'Pembayaran Denda Gagal',
      body: `Pembayaran denda ${cleanText(payload.sessionName) || 'Praktikum'} sebesar ${formatRupiah(payload.amount)} ${success ? 'berhasil dikonfirmasi.' : pending ? 'masih menunggu konfirmasi.' : 'gagal. Silakan coba kembali.'}`,
      data: {
        type,
        externalId,
        route: success ? '/riwayat-pembayaran' : '/tagihan-denda',
        eventKey: `${type}:${externalId}`,
      },
    };
  }

  return null;
};

export const dispatchRemotePushNotification = async (payload = {}) => {
  if (!payload.type) {
    return { ok: false, message: 'Tipe notifikasi wajib diisi.' };
  }

  try {
    return await backendRequest('/api/notifications/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (error) {
    console.warn('[remotePushDispatch] Pengiriman push melalui backend gagal:', error?.message || error);
    return {
      ok: false,
      message: error?.message || 'Gagal mengirim remote push notification.',
    };
  }
};
