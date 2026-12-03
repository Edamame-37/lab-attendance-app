/**
 * @file src/hooks/useActivityNotifications.js
 * @description Hook global untuk mengaktifkan notifikasi real-time sesuai kasus SRS-FT-13 & SRS-FT-14:
 * - Inisialisasi Android Notification Channel & permintaan izin runtime saat pengguna login.
 * - Praktikan: notifikasi saat sesi dibuka, jadwal berubah, dan keputusan izin (disetujui/ditolak).
 * - Asprak: notifikasi saat pengajuan izin baru masuk pada sesi/lab binaan.
 * - Navigasi deep-link aman sesuai peran aktif saat notifikasi diketuk pengguna.
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import {
  filterSessionsForAsprak,
  isSessionOpenForAttendance,
  subscribeToSessions,
} from '../services/firestoreService';
import { subscribeToLabs } from '../services/labService';
import {
  subscribeAllLeaveRequests,
  subscribeStudentLeaveRequests,
} from '../services/permissionService';
import {
  addNotificationReceivedListener,
  addNotificationResponseListener,
  addPushTokenChangeListener,
  getLastNotificationResponse,
  markNotificationEventDisplayed,
  notifyLeaveDecision,
  notifyNewLeaveRequest,
  notifyScheduleChanged,
  notifySessionOpened,
  syncUserPushToken,
  wasNotificationEventRecentlyDisplayed,
} from '../services/notificationService';

const cleanText = (value) => String(value ?? '').trim();

/**
 * Menentukan apakah sebuah sesi relevan untuk praktikan tertentu (SRS-FT-13):
 * memprioritaskan keterdaftaran eksplisit pada `daftarPesertaIds` / `daftarPeserta`
 * (mendukung pembagian 7 kelas acak lintas praktikum), dengan fallback kecocokan kelas
 * apabila daftar peserta belum didefinisikan.
 *
 * @param {Object|null|undefined} session - Dokumen sesi praktikum
 * @param {Object|null|undefined} studentProfile - Profil praktikan aktif
 * @returns {boolean}
 */
export const isSessionRelevantForStudent = (session, studentProfile) => {
  if (!session || !studentProfile) return false;

  const studentUid = cleanText(studentProfile.uid);
  const studentNim = cleanText(studentProfile.nomorInduk);
  const studentClass = cleanText(studentProfile.kelas).toLowerCase();
  const sessionClass = cleanText(session.kelas).toLowerCase();

  const hasExplicitIds =
    Array.isArray(session.daftarPesertaIds) && session.daftarPesertaIds.length > 0;
  const hasExplicitEntries =
    Array.isArray(session.daftarPeserta) && session.daftarPeserta.length > 0;

  if (hasExplicitIds || hasExplicitEntries) {
    const matchedById =
      hasExplicitIds && Boolean(studentUid && session.daftarPesertaIds.includes(studentUid));
    if (matchedById) return true;

    if (hasExplicitEntries) {
      return session.daftarPeserta.some((entry) => {
        if (typeof entry === 'string') {
          return (studentUid && entry === studentUid) || (studentNim && entry === studentNim);
        }
        const entryUid = cleanText(entry?.uid || entry?.studentId || entry?.id);
        const entryNim = cleanText(entry?.nim || entry?.nomorInduk);
        return Boolean(
          (studentUid && entryUid === studentUid) ||
          (studentNim && entryNim === studentNim)
        );
      });
    }
    return false;
  }

  // Fallback jika sesi tidak memiliki daftar peserta eksplisit: cocokkan kelas (case-insensitive)
  if (sessionClass) {
    return Boolean(studentClass && studentClass === sessionClass);
  }

  return false;
};

/**
 * Memeriksa apakah field jadwal penting pada sesi mengalami perubahan.
 *
 * @param {Object} previousSession
 * @param {Object} currentSession
 * @returns {boolean}
 */
const hasScheduleChanged = (previousSession, currentSession) => {
  if (!previousSession || !currentSession) return false;
  const scheduleFields = ['hari', 'jamMulai', 'jamSelesai', 'ruangLab', 'labId', 'topikMateri'];
  return scheduleFields.some(
    (field) => cleanText(previousSession[field]) !== cleanText(currentSession[field])
  );
};

/**
 * Mendeteksi daftar event notifikasi sesi (`session_opened` & `schedule_changed`)
 * dari diff snapshot sebelumnya ke snapshot terbaru untuk praktikan.
 *
 * @param {Map<string, Object>|null} previousSessionsMap
 * @param {Array<Object>} currentSessions
 * @param {Object|null|undefined} studentProfile
 * @returns {Array<{ type: 'session_opened'|'schedule_changed', session: Object }>}
 */
export const detectSessionNotificationEvents = (
  previousSessionsMap,
  currentSessions = [],
  studentProfile
) => {
  if (!previousSessionsMap || !Array.isArray(currentSessions) || !studentProfile) {
    return [];
  }

  const events = [];

  currentSessions.forEach((session) => {
    if (!session?.id || !isSessionRelevantForStudent(session, studentProfile)) {
      return;
    }

    const previousSession = previousSessionsMap.get(session.id);
    const wasOpen = isSessionOpenForAttendance(previousSession);
    const isNowOpen = isSessionOpenForAttendance(session);

    // 1. Sesi baru dibuka (transisi DITUTUP -> DIBUKA atau sesi baru langsung terbuka)
    if (!wasOpen && isNowOpen) {
      events.push({ type: 'session_opened', session });
      return;
    }

    // 2. Perubahan jadwal pada sesi yang sudah ada
    if (previousSession && hasScheduleChanged(previousSession, session)) {
      events.push({ type: 'schedule_changed', session });
    }
  });

  return events;
};

/**
 * Mendeteksi perubahan keputusan izin (`pending` -> `approved` | `rejected`) bagi praktikan pemiliknya.
 *
 * @param {Map<string, Object>|null} previousLeavesMap
 * @param {Array<Object>} currentLeaves
 * @returns {Array<Object>} Daftar pengajuan izin yang baru diputuskan
 */
export const detectLeaveDecisionEvents = (previousLeavesMap, currentLeaves = []) => {
  if (!previousLeavesMap || !Array.isArray(currentLeaves)) {
    return [];
  }

  return currentLeaves.filter((leave) => {
    if (!leave?.id) return false;
    const previousLeave = previousLeavesMap.get(leave.id);
    if (!previousLeave) return false;

    const prevStatus = cleanText(previousLeave.status).toLowerCase();
    const nextStatus = cleanText(leave.status).toLowerCase();
    return prevStatus === 'pending' && (nextStatus === 'approved' || nextStatus === 'rejected');
  });
};

/**
 * Mendeteksi pengajuan izin baru berstatus `pending` untuk Asprak pada sesi binaannya.
 *
 * @param {Map<string, Object>|null} previousLeavesMap
 * @param {Array<Object>} currentLeaves
 * @param {Set<string>|null} allowedSessionIds - Set ID sesi binaan Asprak (null = izinkan semua)
 * @returns {Array<Object>} Daftar pengajuan izin baru yang perlu ditinjau
 */
export const detectNewLeaveRequestEvents = (
  previousLeavesMap,
  currentLeaves = [],
  allowedSessionIds = null
) => {
  if (!previousLeavesMap || !Array.isArray(currentLeaves)) {
    return [];
  }

  return currentLeaves.filter((leave) => {
    if (!leave?.id) return false;
    if (previousLeavesMap.has(leave.id)) return false;
    if (cleanText(leave.status).toLowerCase() !== 'pending') return false;

    if (allowedSessionIds instanceof Set && allowedSessionIds.size > 0) {
      return Boolean(leave.sessionId && allowedSessionIds.has(leave.sessionId));
    }
    return true;
  });
};

/**
 * Memetakan payload data notifikasi ke route tujuan Expo Router sesuai peran aktif.
 * Menjaga agar tap notifikasi tidak mengarahkan ke route yang dilarang untuk peran aktif.
 *
 * @param {Object|null|undefined} data - Payload data notifikasi
 * @param {string|null|undefined} activeRole - Peran aktif ('praktikan' | 'asisten' | 'aslab')
 * @returns {string|{ pathname: string, params: Record<string, string> }|null}
 */
export const resolveNotificationRoute = (data, activeRole) => {
  const type = cleanText(data?.type);
  if (!type || !activeRole) return null;

  if (activeRole === 'praktikan') {
    if (type === 'session_opened') {
      return data?.sessionId
        ? { pathname: '/presensi-lokasi', params: { sessionId: String(data.sessionId) } }
        : '/presensi-lokasi';
    }
    if (type === 'schedule_changed') return '/(tabs)';
    if (type === 'leave_decision') return '/status-izin';
    if (type === 'fine_created' || type === 'payment_pending' || type === 'payment_failed') {
      return '/tagihan-denda';
    }
    if (type === 'payment_success') return '/riwayat-pembayaran';
  }

  if (activeRole === 'asisten') {
    if (type === 'new_leave_request') return '/review-izin';
    if (type === 'session_opened' || type === 'schedule_changed') return '/sesi';
  }

  if (activeRole === 'aslab') {
    if (
      type === 'session_opened' ||
      type === 'schedule_changed' ||
      type === 'fine_created' ||
      type === 'payment_success'
    ) {
      return '/dashboard-aslab';
    }
  }

  if (type === 'test_notification') {
    return '/(tabs)/profil';
  }

  return null;
};

/**
 * Hook global yang dipasang di RootNavigator (_layout.tsx) untuk:
 * 1. Menginisialisasi Android Notification Channel, izin, & sinkronisasi Expo Push Token.
 * 2. Mencegah notifikasi ganda saat remote push sudah tampil di foreground.
 * 3. Memantau event sesi, jadwal, dan izin secara real-time sesuai peran aktif.
 * 4. Menangani deep-link navigasi (foreground, background, dan cold-start terminated).
 */
export default function useActivityNotifications() {
  const router = useRouter();
  const { isAuthenticated, role, user, userProfile } = useAuth();

  const userUid = user?.uid || userProfile?.uid || '';
  const studentClass = cleanText(userProfile?.kelas);
  const studentNim = cleanText(userProfile?.nomorInduk);
  const rolesKey = Array.isArray(userProfile?.roles) ? userProfile.roles.join(',') : cleanText(userProfile?.role);

  const previousSessionsRef = useRef(null);
  const previousStudentLeavesRef = useRef(null);
  const previousAssistantLeavesRef = useRef(null);
  const assistantSessionsRef = useRef([]);
  const assistantLabsRef = useRef([]);
  const handledResponseIdsRef = useRef(new Set());

  // 1. Inisialisasi Android Notification Channel, izin runtime, dan sinkronisasi token privat pengguna
  useEffect(() => {
    if (!isAuthenticated || !userUid || Platform.OS === 'web') return;
    const roles = rolesKey ? rolesKey.split(',').filter(Boolean) : [];
    void syncUserPushToken(userUid, { kelas: studentClass, roles });
    const tokenSubscription = addPushTokenChangeListener(userUid);
    return () => tokenSubscription?.remove?.();
  }, [isAuthenticated, userUid, studentClass, rolesKey]);

  // 2. Listener notifikasi masuk di foreground (untuk deduplikasi agar tidak tampil ganda dengan onSnapshot)
  useEffect(() => {
    if (!isAuthenticated || Platform.OS === 'web') return;

    const receivedSub = addNotificationReceivedListener((notification) => {
      const data = notification?.request?.content?.data;
      if (data?.eventKey) {
        markNotificationEventDisplayed(data.eventKey);
      }
    });

    return () => {
      receivedSub?.remove?.();
    };
  }, [isAuthenticated]);

  // 3. Listener tap notifikasi (aktif, background, & cold-start dari kondisi terminated) untuk navigasi deep-link
  useEffect(() => {
    if (!isAuthenticated || !role || Platform.OS === 'web') return;

    let isMounted = true;
    const timers = [];

    const handleResponse = (response, delayMs = 150) => {
      const identifier = response?.notification?.request?.identifier;
      if (identifier && handledResponseIdsRef.current.has(identifier)) {
        return;
      }

      const data = response?.notification?.request?.content?.data;
      const targetRoute = resolveNotificationRoute(data, role);
      if (!targetRoute) return;

      if (identifier) {
        handledResponseIdsRef.current.add(identifier);
      }

      // Beri jeda singkat agar Protected Stack Expo Router selesai mount sebelum router.push
      const timerId = setTimeout(() => {
        if (isMounted) {
          router.push(targetRoute);
        }
      }, delayMs);
      timers.push(timerId);
    };

    void getLastNotificationResponse().then((lastResponse) => {
      if (isMounted && lastResponse) {
        handleResponse(lastResponse, 350);
      }
    });

    const subscription = addNotificationResponseListener((response) => {
      handleResponse(response, 150);
    });

    return () => {
      isMounted = false;
      timers.forEach((id) => clearTimeout(id));
      subscription?.remove?.();
    };
  }, [isAuthenticated, role, router]);

  // 4. Listener Praktikan: Sesi Dibuka, Jadwal Berubah, & Keputusan Izin (SRS-FT-13)
  useEffect(() => {
    if (!isAuthenticated || role !== 'praktikan' || !userUid) {
      previousSessionsRef.current = null;
      previousStudentLeavesRef.current = null;
      return;
    }

    const stableStudentProfile = {
      uid: userUid,
      kelas: studentClass,
      nomorInduk: studentNim,
    };

    const unsubscribeSessions = subscribeToSessions(
      (sessions) => {
        if (!Array.isArray(sessions)) return;

        const currentMap = new Map();
        sessions.forEach((item) => {
          if (item?.id) currentMap.set(item.id, item);
        });

        // Snapshot pertama hanya dipakai sebagai baseline agar tidak memicu notifikasi lama
        if (previousSessionsRef.current === null) {
          previousSessionsRef.current = currentMap;
          return;
        }

        const events = detectSessionNotificationEvents(
          previousSessionsRef.current,
          sessions,
          stableStudentProfile
        );

        events.forEach((event) => {
          if (event.type === 'session_opened') {
            const eventKey = `session_opened:${event.session.id}`;
            if (!wasNotificationEventRecentlyDisplayed(eventKey)) {
              markNotificationEventDisplayed(eventKey);
              void notifySessionOpened({
                session: event.session,
                recipientStudentIds: [userUid],
              });
            }
          } else if (event.type === 'schedule_changed') {
            const jadwal = [
              cleanText(event.session.hari),
              cleanText(event.session.jamMulai) && cleanText(event.session.jamSelesai)
                ? `${cleanText(event.session.jamMulai)} - ${cleanText(event.session.jamSelesai)}`
                : cleanText(event.session.jamMulai),
            ].filter(Boolean).join(', ');
            const eventKey = `schedule_changed:${event.session.id}:${jadwal}`;
            if (!wasNotificationEventRecentlyDisplayed(eventKey)) {
              markNotificationEventDisplayed(eventKey);
              void notifyScheduleChanged({
                session: event.session,
                recipientStudentIds: [userUid],
              });
            }
          }
        });

        previousSessionsRef.current = currentMap;
      },
      (error) => {
        console.warn('[useActivityNotifications] Gagal memantau sesi praktikan:', error?.message || error);
      },
      { role: 'praktikan', userId: userUid }
    );

    const unsubscribeLeaves = subscribeStudentLeaveRequests(
      userUid,
      (leaves) => {
        if (!Array.isArray(leaves)) return;

        const currentMap = new Map();
        leaves.forEach((item) => {
          if (item?.id) currentMap.set(item.id, item);
        });

        if (previousStudentLeavesRef.current === null) {
          previousStudentLeavesRef.current = currentMap;
          return;
        }

        const decidedLeaves = detectLeaveDecisionEvents(
          previousStudentLeavesRef.current,
          leaves
        );

        decidedLeaves.forEach((leave) => {
          const eventKey = `leave_decision:${leave.id}:${leave.status}`;
          if (!wasNotificationEventRecentlyDisplayed(eventKey)) {
            markNotificationEventDisplayed(eventKey);
            void notifyLeaveDecision({
              studentId: userUid,
              decision: leave.status,
              namaPraktikum: leave.sessionName || 'Praktikum',
            });
          }
        });

        previousStudentLeavesRef.current = currentMap;
      },
      (error) => {
        console.warn('[useActivityNotifications] Gagal memantau status izin:', error?.message || error);
      }
    );

    return () => {
      unsubscribeSessions?.();
      unsubscribeLeaves?.();
      previousSessionsRef.current = null;
      previousStudentLeavesRef.current = null;
    };
  }, [isAuthenticated, role, userUid, studentClass, studentNim]);

  // 5. Listener Asprak: Pengajuan Izin Baru Masuk pada Sesi/Lab Binaan (SRS-FT-13)
  useEffect(() => {
    if (!isAuthenticated || role !== 'asisten' || !userUid) {
      previousAssistantLeavesRef.current = null;
      assistantSessionsRef.current = [];
      assistantLabsRef.current = [];
      return;
    }

    const unsubscribeLabs = subscribeToLabs(
      (labs) => {
        assistantLabsRef.current = Array.isArray(labs) ? labs : [];
      },
      (error) => {
        console.warn('[useActivityNotifications] Gagal memantau lab Asprak:', error?.message || error);
      },
      { role: 'asisten', userId: userUid }
    );

    const unsubscribeSessions = subscribeToSessions(
      (sessions) => {
        assistantSessionsRef.current = Array.isArray(sessions) ? sessions : [];
      },
      (error) => {
        console.warn('[useActivityNotifications] Gagal memantau sesi Asprak:', error?.message || error);
      },
      { role: 'asisten', userId: userUid }
    );

    const unsubscribeAllLeaves = subscribeAllLeaveRequests(
      (leaves) => {
        if (!Array.isArray(leaves)) return;

        const currentMap = new Map();
        leaves.forEach((item) => {
          if (item?.id) currentMap.set(item.id, item);
        });

        if (previousAssistantLeavesRef.current === null) {
          previousAssistantLeavesRef.current = currentMap;
          return;
        }

        const managedSessions = filterSessionsForAsprak(
          assistantSessionsRef.current,
          assistantLabsRef.current,
          userUid
        );
        const allowedSessionIds = new Set(
          managedSessions.map((session) => session?.id).filter(Boolean)
        );

        const newRequests = detectNewLeaveRequestEvents(
          previousAssistantLeavesRef.current,
          leaves,
          allowedSessionIds
        );

        newRequests.forEach((request) => {
          const eventKey = `new_leave_request:${request.id}`;
          if (!wasNotificationEventRecentlyDisplayed(eventKey)) {
            markNotificationEventDisplayed(eventKey);
            void notifyNewLeaveRequest({
              studentName: request.studentName || 'Praktikan',
              sessionName: request.sessionName || 'Praktikum',
              requestId: request.id,
            });
          }
        });

        previousAssistantLeavesRef.current = currentMap;
      },
      (error) => {
        console.warn('[useActivityNotifications] Gagal memantau pengajuan izin Asprak:', error?.message || error);
      },
      { role: 'asisten', userId: userUid }
    );

    return () => {
      unsubscribeLabs?.();
      unsubscribeSessions?.();
      unsubscribeAllLeaves?.();
      previousAssistantLeavesRef.current = null;
      assistantSessionsRef.current = [];
      assistantLabsRef.current = [];
    };
  }, [isAuthenticated, role, userUid]);
}
