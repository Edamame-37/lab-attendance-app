/**
 * Service notifikasi perangkat untuk permission, Android channel, local notification,
 * Expo Push Token, listener interaksi, dan registrasi token privat pada Firestore.
 */
import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { dispatchRemotePushNotification } from './remotePushDispatch';

export { dispatchRemotePushNotification };

/**
 * ID Notification Channel Android resmi sesuai konfigurasi plugin di app.json.
 */
export const PRACTICUM_NOTIFICATION_CHANNEL_ID = 'praktikum';

const PUSH_TOKEN_STORAGE_KEY = 'ppk.expoPushToken';
const RECENT_NOTIF_TTL_MS = 12_000;
const recentNotificationEvents = new Map();

let isAndroidChannelReady = false;

/**
 * Mendeteksi runtime Expo Go di Android (SDK 53+ menghapus dukungan remote push token di Expo Go).
 * Menggunakan `isRunningInExpoGo()` resmi dari `expo` dengan fallback `Constants.appOwnership`.
 *
 * @returns {boolean}
 */
export const isAndroidExpoGoRuntime = () => {
  if (Platform.OS !== 'android') return false;
  if (typeof isRunningInExpoGo === 'function' && isRunningInExpoGo()) {
    return true;
  }
  return Constants?.appOwnership === 'expo';
};

/**
 * Mencatat eventKey notifikasi yang baru saja tampil (mis. dari Remote Push foreground)
 * agar listener onSnapshot lokal tidak menampilkan notifikasi ganda.
 *
 * @param {string|null|undefined} eventKey
 */
export const markNotificationEventDisplayed = (eventKey) => {
  if (!eventKey) return;
  const now = Date.now();
  recentNotificationEvents.set(String(eventKey), now);
  // Bersihkan entri kedaluwarsa agar memori tetap kecil
  recentNotificationEvents.forEach((timestamp, key) => {
    if (now - timestamp > RECENT_NOTIF_TTL_MS) {
      recentNotificationEvents.delete(key);
    }
  });
};

/**
 * Memeriksa apakah eventKey notifikasi baru saja ditampilkan dalam 12 detik terakhir.
 *
 * @param {string|null|undefined} eventKey
 * @returns {boolean}
 */
export const wasNotificationEventRecentlyDisplayed = (eventKey) => {
  if (!eventKey) return false;
  const timestamp = recentNotificationEvents.get(String(eventKey));
  if (!timestamp) return false;
  if (Date.now() - timestamp > RECENT_NOTIF_TTL_MS) {
    recentNotificationEvents.delete(String(eventKey));
    return false;
  }
  return true;
};

// Mengatur tampilan notifikasi ketika aplikasi sedang terbuka (foreground).
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/**
 * Memastikan Android Notification Channel 'praktikum' telah terdaftar saat runtime.
 * Wajib pada Android 8+ agar notifikasi lokal maupun push tampil dengan prioritas tinggi.
 *
 * @returns {Promise<boolean>} true jika channel siap digunakan
 */
export const ensureNotificationChannel = async () => {
  if (Platform.OS !== 'android') return true;
  if (isAndroidChannelReady) return true;

  try {
    // Properti sound sengaja tidak diisi agar Android menggunakan suara notifikasi default sistem
    // (pada expo-notifications SDK 58, string seperti 'default' dianggap nama file custom sound).
    await Notifications.setNotificationChannelAsync(PRACTICUM_NOTIFICATION_CHANNEL_ID, {
      name: 'Praktikum',
      description: 'Pembukaan sesi, perubahan jadwal, keputusan izin, dan status denda praktikum.',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#0E6B47',
    });
    isAndroidChannelReady = true;
    return true;
  } catch (error) {
    console.warn('[notificationService] Gagal membuat channel Android:', error);
    return false;
  }
};

/**
 * Membaca status izin notifikasi OS saat ini tanpa memunculkan dialog sistem.
 *
 * @returns {Promise<{ status: 'granted'|'denied'|'undetermined'|'blocked'|'unsupported', granted: boolean, canAskAgain: boolean }>}
 */
export const getNotificationPermissionState = async () => {
  if (Platform.OS === 'web') {
    return { status: 'unsupported', granted: false, canAskAgain: false };
  }

  try {
    const permission = await Notifications.getPermissionsAsync();
    const granted = Boolean(permission.granted);
    const canAskAgain = permission.canAskAgain !== false;
    const status = granted ? 'granted' : !canAskAgain ? 'blocked' : permission.status || 'undetermined';
    return { status, granted, canAskAgain };
  } catch (error) {
    console.warn('[notificationService] Gagal membaca status izin notifikasi:', error);
    return { status: 'denied', granted: false, canAskAgain: true };
  }
};

/**
 * Memastikan channel Android dibuat dan meminta izin notifikasi OS (Android 13+ / iOS)
 * bila izin belum diberikan.
 *
 * @returns {Promise<{ granted: boolean, status: string, canAskAgain: boolean, message: string }>}
 */
export const ensureNotificationPermission = async () => {
  if (Platform.OS === 'web') {
    return {
      granted: false,
      status: 'unsupported',
      canAskAgain: false,
      message: 'Notifikasi perangkat hanya didukung pada aplikasi Android/iOS.',
    };
  }

  try {
    await ensureNotificationChannel();
    let permission = await Notifications.getPermissionsAsync();

    if (!permission.granted && permission.canAskAgain !== false) {
      permission = await Notifications.requestPermissionsAsync();
    }

    const granted = Boolean(permission.granted);
    const canAskAgain = permission.canAskAgain !== false;
    const status = granted ? 'granted' : !canAskAgain ? 'blocked' : permission.status || 'denied';

    return {
      granted,
      status,
      canAskAgain,
      message: granted
        ? 'Izin notifikasi aktif.'
        : !canAskAgain
          ? 'Izin notifikasi diblokir. Aktifkan melalui pengaturan aplikasi perangkat.'
          : 'Izin notifikasi belum diberikan.',
    };
  } catch (error) {
    console.warn('[notificationService] Gagal meminta izin notifikasi:', error);
    return {
      granted: false,
      status: 'denied',
      canAskAgain: true,
      message: 'Gagal meminta izin notifikasi perangkat.',
    };
  }
};

// Meminta izin dan mengambil Expo Push Token perangkat.
export const registerForPushNotifications = async () => {
  try {
    if (Platform.OS === 'web') {
      return {
        success: false,
        message: 'Push notification tidak didukung pada browser web.',
        token: null,
      };
    }

    await ensureNotificationChannel();
    const permissionResult = await ensureNotificationPermission();

    if (!permissionResult.granted) {
      return {
        success: false,
        message: permissionResult.message,
        token: null,
      };
    }

    if (isAndroidExpoGoRuntime()) {
      return {
        success: false,
        message:
          'Push token remote memerlukan development build (tidak didukung di Expo Go Android SDK 53+); notifikasi lokal tetap aktif.',
        token: null,
      };
    }

    if (!Device.isDevice) {
      return {
        success: false,
        message: 'Push token remote memerlukan perangkat fisik (notifikasi lokal tetap aktif).',
        token: null,
      };
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ||
      Constants.easConfig?.projectId ||
      'a937d8b0-1a28-45c4-8b57-25484df719d1';

    if (!projectId) {
      return {
        success: false,
        message: 'EAS Project ID belum dikonfigurasi.',
        token: null,
      };
    }

    const response = await Notifications.getExpoPushTokenAsync({
      projectId,
    });

    return {
      success: true,
      message: 'Push token berhasil diperoleh.',
      token: response.data,
    };
  } catch (error) {
    console.warn('[notificationService] Gagal mengambil Expo Push Token:', error?.message || error);
    return {
      success: false,
      message: 'Gagal mendaftarkan push notification token (notifikasi lokal tetap dapat digunakan).',
      token: null,
    };
  }
};

// Mengirim notifikasi lokal instan dengan channel Android 'praktikum' (Expo SDK 58).
export const sendLocalNotification = async ({
  title,
  body,
  data = {},
}) => {
  if (Platform.OS === 'web') {
    return false;
  }

  try {
    await ensureNotificationChannel();

    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      console.warn('[notificationService] Notifikasi dilewati karena izin OS belum diberikan:', title);
      return false;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data,
        sound: true,
      },
      // Pada Expo SDK 58 Android, ChannelAwareTriggerInput memastikan notifikasi memakai channel 'praktikum'
      trigger: Platform.OS === 'android'
        ? { channelId: PRACTICUM_NOTIFICATION_CHANNEL_ID }
        : null,
    });

    return true;
  } catch (error) {
    console.warn('[notificationService] Gagal menjadwalkan notifikasi lokal:', error);
    return false;
  }
};

// Mendengarkan notifikasi yang diterima aplikasi.
export const addNotificationReceivedListener = (callback) => {
  return Notifications.addNotificationReceivedListener(callback);
};

// Mendengarkan notifikasi yang diklik pengguna.
export const addNotificationResponseListener = (callback) => {
  return Notifications.addNotificationResponseReceivedListener(callback);
};

// Menghapus badge notifikasi.
export const clearNotificationBadge = async () => {
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch (error) {
    console.log('Gagal menghapus badge notifikasi:', error);
  }
};

/**
 * Mengirim notifikasi pembukaan sesi yang hanya ditargetkan kepada peserta kelas terkait (FT-13 & Sprint 3).
 */
export const notifySessionOpened = async ({ session, recipientStudentIds = [], currentUserId = null }) => {
  try {
    if (!session) return { success: false, message: 'Data sesi tidak ditemukan.' };

    const enrolledIds = Array.isArray(session.daftarPeserta)
      ? session.daftarPeserta.map((p) => p.nim || p.studentId || p.id).filter(Boolean)
      : [];

    const effectiveTargetIds = (recipientStudentIds.length > 0 ? recipientStudentIds : enrolledIds)
      .filter((id) => id !== currentUserId);

    const title = 'Sesi Praktikum Dibuka 🔔';
    const body = `${session.namaPraktikum || 'Praktikum'} (${session.kelas || ''}) di ${session.ruangLab || 'Lab'} telah dibuka. Segera lakukan presensi!`;

    await sendLocalNotification({
      title,
      body,
      data: {
        type: 'session_opened',
        sessionId: session.id,
        targetStudentIds: effectiveTargetIds,
      },
    });

    return {
      success: true,
      message: 'Notifikasi pembukaan sesi berhasil dikirim.',
      targetCount: effectiveTargetIds.length,
    };
  } catch (error) {
    console.error('Error notifySessionOpened:', error);
    return { success: false, message: error.message || 'Gagal mengirim notifikasi sesi.' };
  }
};

/**
 * Mengirim notifikasi perubahan jadwal praktikum ke peserta kelas yang relevan (FT-13).
 */
export const notifyScheduleChanged = async ({ session, recipientStudentIds = [], currentUserId = null }) => {
  try {
    if (!session) return { success: false, message: 'Data sesi tidak ditemukan.' };

    const enrolledIds = Array.isArray(session.daftarPeserta)
      ? session.daftarPeserta.map((p) => p.nim || p.studentId || p.id).filter(Boolean)
      : [];

    const effectiveTargetIds = (recipientStudentIds.length > 0 ? recipientStudentIds : enrolledIds)
      .filter((id) => id !== currentUserId);

    const title = 'Perubahan Jadwal Praktikum 📅';
    const body = `Jadwal ${session.namaPraktikum || 'Praktikum'} (${session.kelas || ''}) diperbarui: ${session.hari || ''}, ${session.jamMulai || ''} - ${session.jamSelesai || ''}.`;

    await sendLocalNotification({
      title,
      body,
      data: {
        type: 'schedule_changed',
        sessionId: session.id,
        targetStudentIds: effectiveTargetIds,
      },
    });

    return {
      success: true,
      message: 'Notifikasi perubahan jadwal berhasil dikirim.',
      targetCount: effectiveTargetIds.length,
    };
  } catch (error) {
    console.error('Error notifyScheduleChanged:', error);
    return { success: false, message: error.message || 'Gagal mengirim notifikasi jadwal.' };
  }
};

/**
 * Mengirim notifikasi keputusan izin hanya ke mahasiswa yang mengajukan (FT-13).
 */
export const notifyLeaveDecision = async ({ studentId, decision, namaPraktikum = 'Praktikum' }) => {
  try {
    if (!studentId) {
      return { success: false, message: 'Target studentId penerima izin wajib diisi.' };
    }

    const isApproved = decision === 'approved' || decision === 'DISETUJUI';
    const title = isApproved ? 'Pengajuan Izin Disetujui ✅' : 'Pengajuan Izin Ditolak ❌';
    const body = `Pengajuan izin Anda untuk ${namaPraktikum} telah ${isApproved ? 'DISETUJUI' : 'DITOLAK'} oleh asisten.`;

    await sendLocalNotification({
      title,
      body,
      data: {
        type: 'leave_decision',
        studentId,
        decision,
      },
    });

    return {
      success: true,
      message: `Notifikasi keputusan izin berhasil dikirim ke mahasiswa ${studentId}.`,
    };
  } catch (error) {
    console.error('Error notifyLeaveDecision:', error);
    return { success: false, message: error.message || 'Gagal mengirim notifikasi izin.' };
  }
};

/**
 * Notifikasi ketika tagihan denda baru dibuat.
 */
export const notifyFineCreated = async ({
  sessionName = 'Praktikum',
  amount = 0,
  fineId,
}) => {
  try {
    const formattedAmount = new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(Number(amount) || 0);

    await sendLocalNotification({
      title: 'Tagihan Denda Baru',
      body: `Tagihan denda ${sessionName} sebesar ${formattedAmount} telah diterbitkan.`,
      data: {
        type: 'fine_created',
        fineId,
      },
    });

    return {
      success: true,
      message: 'Notifikasi tagihan denda berhasil dikirim.',
    };
  } catch (error) {
    console.error('Error notifyFineCreated:', error);
    return {
      success: false,
      message: error.message || 'Gagal mengirim notifikasi tagihan.',
    };
  }
};

/**
 * Notifikasi ketika pembayaran denda berhasil.
 */
export const notifyPaymentSuccess = async ({
  sessionName = 'Praktikum',
  amount = 0,
  externalId,
}) => {
  try {
    const formattedAmount = new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(Number(amount) || 0);

    await sendLocalNotification({
      title: 'Pembayaran Denda Berhasil',
      body: `Pembayaran denda ${sessionName} sebesar ${formattedAmount} berhasil dikonfirmasi.`,
      data: {
        type: 'payment_success',
        externalId,
      },
    });

    return {
      success: true,
      message: 'Notifikasi pembayaran berhasil dikirim.',
    };
  } catch (error) {
    console.error('Error notifyPaymentSuccess:', error);
    return {
      success: false,
      message: error.message || 'Gagal mengirim notifikasi pembayaran.',
    };
  }
};

/**
 * Notifikasi ketika pembayaran tertunda atau gagal.
 */
export const notifyPaymentFailedOrPending = async ({
  sessionName = 'Praktikum',
  amount = 0,
  status = 'pending',
  externalId,
}) => {
  try {
    const formattedAmount = new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(Number(amount) || 0);

    const isPending = status === 'pending';

    await sendLocalNotification({
      title: isPending
        ? 'Pembayaran Menunggu Konfirmasi'
        : 'Pembayaran Denda Gagal',
      body: isPending
        ? `Pembayaran denda ${sessionName} sebesar ${formattedAmount} masih menunggu konfirmasi.`
        : `Pembayaran denda ${sessionName} sebesar ${formattedAmount} gagal. Silakan coba kembali.`,
      data: {
        type: isPending ? 'payment_pending' : 'payment_failed',
        externalId,
        status,
      },
    });

    return {
      success: true,
      message: 'Notifikasi status pembayaran berhasil dikirim.',
    };
  } catch (error) {
    console.error('Error notifyPaymentFailedOrPending:', error);
    return {
      success: false,
      message: error.message || 'Gagal mengirim notifikasi pembayaran.',
    };
  }
};

/**
 * Notifikasi bagi Asprak ketika praktikan mengirimkan pengajuan izin baru (SRS-FT-13).
 */
export const notifyNewLeaveRequest = async ({
  studentName = 'Praktikan',
  sessionName = 'Praktikum',
  requestId,
}) => {
  try {
    await sendLocalNotification({
      title: 'Pengajuan Izin Baru 📝',
      body: `${studentName} mengajukan izin untuk ${sessionName}. Ketuk untuk meninjau.`,
      data: {
        type: 'new_leave_request',
        requestId,
      },
    });

    return {
      success: true,
      message: 'Notifikasi pengajuan izin baru berhasil dikirim.',
    };
  } catch (error) {
    console.error('Error notifyNewLeaveRequest:', error);
    return {
      success: false,
      message: error.message || 'Gagal mengirim notifikasi pengajuan izin baru.',
    };
  }
};

/**
 * Mengirim notifikasi uji coba untuk memverifikasi izin dan channel notifikasi perangkat (SRS-FT-14).
 */
export const sendTestNotification = async () => {
  const permission = await ensureNotificationPermission();
  if (!permission.granted) {
    return {
      success: false,
      status: permission.status,
      message: permission.message,
    };
  }

  const sent = await sendLocalNotification({
    title: 'Notifikasi Praktikum Aktif 🔔',
    body: 'Perangkat ini siap menerima notifikasi sesi, jadwal, izin, dan pembayaran denda.',
    data: {
      type: 'test_notification',
    },
  });

  return {
    success: sent,
    status: permission.status,
    message: sent
      ? 'Notifikasi uji berhasil dikirim.'
      : 'Notifikasi uji gagal ditampilkan. Periksa pengaturan notifikasi perangkat.',
  };
};

/**
 * Membentuk ID dokumen deterministik yang aman untuk menyimpan Expo Push Token di Firestore.
 *
 * @param {string} token - Expo Push Token (mis. ExponentPushToken[xxxxx])
 * @returns {string} ID dokumen alfanumerik yang aman untuk path Firestore
 */
export const buildPushTokenDocId = (token) =>
  String(token || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);

export const buildUserPushTokenDocumentPath = (uid, token) => [
  'users',
  String(uid || '').trim(),
  'push_tokens',
  buildPushTokenDocId(token),
];

const saveUserPushToken = async (uid, token) => {
  if (!uid || !token || Platform.OS === 'web') return;
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const deviceName = String(Device.modelName || Device.deviceName || 'Mobile Device').slice(0, 80);
  const previousToken = await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  await setDoc(doc(db, ...buildUserPushTokenDocumentPath(uid, token)), {
    uid,
    token,
    platform,
    deviceName,
    updatedAt: serverTimestamp(),
  }, { merge: true });
  if (previousToken && previousToken !== token) {
    await deleteDoc(doc(db, ...buildUserPushTokenDocumentPath(uid, previousToken))).catch(() => {});
  }
  await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token);
};

export const addPushTokenChangeListener = (uid) => {
  if (
    !uid ||
    Platform.OS === 'web' ||
    isAndroidExpoGoRuntime() ||
    typeof Notifications.addPushTokenListener !== 'function'
  ) {
    return { remove: () => {} };
  }
  try {
    return Notifications.addPushTokenListener((token) => {
      void saveUserPushToken(uid, token?.data).catch((error) => {
        console.warn('[notificationService] Gagal menyinkronkan perubahan push token:', error);
      });
    });
  } catch (error) {
    console.warn(
      '[notificationService] Listener perubahan push token tidak tersedia pada runtime ini:',
      error?.message || error,
    );
    return { remove: () => {} };
  }
};

/**
 * Mendaftarkan Expo Push Token perangkat pada subkoleksi privat
 * `users/{uid}/push_tokens/{tokenId}` untuk digunakan backend Admin SDK.
 *
 * @param {string} uid - Firebase Auth UID pengguna yang sedang login
 * @param {{ kelas?: string|null, role?: string|null, roles?: string[] }|null} [profile=null] - Profil ringkas untuk routing kelas/peran
 * @returns {Promise<{ success: boolean, token: string|null, message: string }>}
 */
export const syncUserPushToken = async (uid, profile = null) => {
  // Web tidak memakai native Expo Push Token dan UID kosong tidak dapat diregistrasikan.
  if (!uid || Platform.OS === 'web') {
    return { success: false, token: null, message: 'Sinkronisasi push token hanya berlaku pada Android/iOS.' };
  }

  try {
    // DEVICE API: Meminta permission dan Expo Push Token perangkat.
    const registration = await registerForPushNotifications();
    if (!registration.success || !registration.token) {
      return registration;
    }

    const token = registration.token;
    await saveUserPushToken(uid, token);

    return {
      success: true,
      token,
      message: 'Expo Push Token berhasil disinkronkan ke Firestore.',
    };
  } catch (error) {
    console.warn('[notificationService] Gagal menyimpan push token ke Firestore:', error?.message || error);
    return {
      success: false,
      token: null,
      message: error?.message || 'Gagal menyimpan push token perangkat.',
    };
  }
};

/**
 * Menghapus Expo Push Token perangkat dari `users/{uid}/push_tokens`
 * saat pengguna logout agar perangkat tidak lagi menerima push milik akun yang sudah keluar.
 *
 * @param {string} uid - Firebase Auth UID pengguna
 * @returns {Promise<void>}
 */
export const removeUserPushToken = async (uid) => {
  // Tidak ada token native yang perlu dibersihkan pada web atau tanpa UID.
  if (!uid || Platform.OS === 'web') return;

  try {
    // DEVICE STORAGE: Membaca token yang terakhir diregistrasikan perangkat ini.
    const savedToken = await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
    if (!savedToken) return;

    await deleteDoc(doc(db, ...buildUserPushTokenDocumentPath(uid, savedToken)));
    await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
  } catch (error) {
    console.warn('[notificationService] Gagal menghapus push token saat logout:', error?.message || error);
  }
};

/**
 * Membaca Expo Push Token terakhir yang tersimpan di penyimpanan lokal perangkat.
 *
 * @returns {Promise<string|null>}
 */
export const getLastRegisteredPushToken = async () => {
  try {
    return await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  } catch (_error) {
    return null;
  }
};

/**
 * Mengambil respons notifikasi terakhir untuk menangani deep-link saat aplikasi
 * dibuka dari kondisi terminated (cold-start tap).
 */
export const getLastNotificationResponse = async () => {
  if (Platform.OS === 'web') return null;
  try {
    return await Notifications.getLastNotificationResponseAsync();
  } catch (_error) {
    return null;
  }
};
