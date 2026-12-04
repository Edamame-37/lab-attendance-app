/**
 * @file tests/notificationService.test.js
 * @description Unit test untuk seluruh kasus deteksi event notifikasi (SRS-FT-13, SRS-FT-14, SRS-FT-24)
 * dan pemetaan deep-link route berdasarkan peran aktif.
 */

// Mock dependensi native agar pengujian logika murni berjalan stabil di lingkungan Jest
jest.mock('expo-router', () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
}));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  addNotificationReceivedListener: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
  setBadgeCountAsync: jest.fn(),
}));

jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('expo-constants', () => ({ expoConfig: { extra: { eas: { projectId: 'test-id' } } } }));

import {
  detectLeaveDecisionEvents,
  detectNewLeaveRequestEvents,
  detectSessionNotificationEvents,
  isSessionRelevantForStudent,
  resolveNotificationRoute,
} from '../src/hooks/useActivityNotifications';

describe('SRS-FT-13: Deteksi Event Notifikasi Sesi & Jadwal untuk Praktikan', () => {
  const praktikanKelasD = {
    uid: 'uid-d-1',
    nomorInduk: '24060124140099',
    kelas: 'D',
  };

  test('memvalidasi relevansi sesi berdasarkan kelas dan isolasi antar kelas', () => {
    expect(isSessionRelevantForStudent({ id: 's1', kelas: 'D' }, praktikanKelasD)).toBe(true);
    expect(isSessionRelevantForStudent({ id: 's2', kelas: 'd' }, praktikanKelasD)).toBe(true);
    expect(isSessionRelevantForStudent({ id: 's3', kelas: 'A' }, praktikanKelasD)).toBe(false);
    expect(
      isSessionRelevantForStudent({ id: 's4', kelas: '', daftarPeserta: ['uid-d-1'] }, praktikanKelasD)
    ).toBe(true);
    // Mendukung pembagian 7 kelas acak via daftarPesertaIds meski nama kelas sesi berbeda dari kelas profil
    expect(
      isSessionRelevantForStudent(
        { id: 's5', kelas: 'C2', daftarPesertaIds: ['uid-d-1'] },
        praktikanKelasD
      )
    ).toBe(true);
    expect(
      isSessionRelevantForStudent(
        { id: 's6', kelas: 'D', daftarPesertaIds: ['uid-lain'] },
        praktikanKelasD
      )
    ).toBe(false);
  });

  test('memicu session_opened saat sesi kelas cocok berubah dari DITUTUP ke DIBUKA', () => {
    const previousMap = new Map([
      ['s-d', { id: 's-d', kelas: 'D', status: 'closed', statusSesi: 'DITUTUP', hari: 'Selasa', jamMulai: '16:40', jamSelesai: '18:00', ruangLab: 'testing' }],
      ['s-a', { id: 's-a', kelas: 'A', status: 'closed', statusSesi: 'DITUTUP', hari: 'Senin', jamMulai: '08:00', jamSelesai: '10:00', ruangLab: 'Lab A' }],
    ]);

    const currentSessions = [
      { id: 's-d', kelas: 'D', status: 'open', statusSesi: 'DIBUKA', hari: 'Selasa', jamMulai: '16:40', jamSelesai: '18:00', ruangLab: 'testing' },
      { id: 's-a', kelas: 'A', status: 'open', statusSesi: 'DIBUKA', hari: 'Senin', jamMulai: '08:00', jamSelesai: '10:00', ruangLab: 'Lab A' },
    ];

    const events = detectSessionNotificationEvents(previousMap, currentSessions, praktikanKelasD);
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('session_opened');
    expect(events[0].session.id).toBe('s-d');
  });

  test('memicu schedule_changed saat jam atau ruang lab sesi kelas cocok berubah', () => {
    const previousMap = new Map([
      ['s-d', { id: 's-d', kelas: 'D', status: 'closed', statusSesi: 'DITUTUP', hari: 'Selasa', jamMulai: '16:40', jamSelesai: '18:00', ruangLab: 'testing' }],
    ]);

    const currentSessions = [
      { id: 's-d', kelas: 'D', status: 'closed', statusSesi: 'DITUTUP', hari: 'Rabu', jamMulai: '13:00', jamSelesai: '15:00', ruangLab: 'testing' },
    ];

    const events = detectSessionNotificationEvents(previousMap, currentSessions, praktikanKelasD);
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('schedule_changed');
  });

  test('tidak memicu notifikasi saat baseline snapshot pertama masih null', () => {
    const events = detectSessionNotificationEvents(
      null,
      [{ id: 's-d', kelas: 'D', status: 'open', statusSesi: 'DIBUKA' }],
      praktikanKelasD
    );
    expect(events).toEqual([]);
  });
});

describe('SRS-FT-13: Deteksi Event Notifikasi Pengajuan & Keputusan Izin', () => {
  test('memicu notifikasi keputusan izin hanya saat berubah dari pending ke approved/rejected', () => {
    const previousLeaves = new Map([
      ['req-1', { id: 'req-1', status: 'pending', sessionName: 'Praktikum Testing' }],
      ['req-2', { id: 'req-2', status: 'approved', sessionName: 'Praktikum Lama' }],
    ]);

    const currentLeaves = [
      { id: 'req-1', status: 'approved', sessionName: 'Praktikum Testing' },
      { id: 'req-2', status: 'approved', sessionName: 'Praktikum Lama' },
      { id: 'req-3', status: 'pending', sessionName: 'Praktikum Baru' },
    ];

    const decided = detectLeaveDecisionEvents(previousLeaves, currentLeaves);
    expect(decided).toHaveLength(1);
    expect(decided[0].id).toBe('req-1');
  });

  test('memicu notifikasi pengajuan izin baru bagi Asprak hanya pada sesi binaan yang relevan', () => {
    const previousLeaves = new Map([
      ['req-old', { id: 'req-old', sessionId: 's-1', status: 'pending' }],
    ]);

    const currentLeaves = [
      { id: 'req-old', sessionId: 's-1', status: 'pending' },
      { id: 'req-new-allowed', sessionId: 's-1', status: 'pending', studentName: 'Test Praktikan' },
      { id: 'req-new-other-lab', sessionId: 's-other', status: 'pending', studentName: 'Lainnya' },
    ];

    const allowedSessionIds = new Set(['s-1']);
    const newRequests = detectNewLeaveRequestEvents(previousLeaves, currentLeaves, allowedSessionIds);
    expect(newRequests).toHaveLength(1);
    expect(newRequests[0].id).toBe('req-new-allowed');
  });
});

describe('SRS-FT-13 & SRS-FT-24: Pemetaan Deep-Link Notifikasi per Peran', () => {
  test('mengarahkan praktikan ke layar yang tepat untuk setiap tipe notifikasi', () => {
    expect(resolveNotificationRoute({ type: 'session_opened', sessionId: 'sesi-1' }, 'praktikan')).toEqual({
      pathname: '/presensi-lokasi',
      params: { sessionId: 'sesi-1' },
    });
    expect(resolveNotificationRoute({ type: 'schedule_changed' }, 'praktikan')).toBe('/(tabs)');
    expect(resolveNotificationRoute({ type: 'leave_decision' }, 'praktikan')).toBe('/status-izin');
    expect(resolveNotificationRoute({ type: 'fine_created' }, 'praktikan')).toBe('/tagihan-denda');
    expect(resolveNotificationRoute({ type: 'payment_success' }, 'praktikan')).toBe('/riwayat-pembayaran');
    expect(resolveNotificationRoute({ type: 'payment_failed' }, 'praktikan')).toBe('/tagihan-denda');
  });

  test('mengarahkan asisten dan aslab ke layar yang tepat serta menolak route lintas peran', () => {
    expect(resolveNotificationRoute({ type: 'new_leave_request' }, 'asisten')).toBe('/review-izin');
    expect(resolveNotificationRoute({ type: 'session_opened' }, 'asisten')).toBe('/sesi');
    expect(resolveNotificationRoute({ type: 'fine_created' }, 'asisten')).toBeNull();
    expect(resolveNotificationRoute({ type: 'new_leave_request' }, 'praktikan')).toBeNull();
    expect(resolveNotificationRoute({ type: 'session_opened' }, 'aslab')).toBe('/dashboard-aslab');
    expect(resolveNotificationRoute({ type: 'payment_success' }, 'aslab')).toBe('/dashboard-aslab');
    expect(resolveNotificationRoute({ type: 'test_notification' }, 'aslab')).toBe('/(tabs)/profil');
  });
});
