/**
 * @file tests/pushNotificationRemote.test.js
 * @description Unit test untuk klien Expo Push API backend (backend/src/pushClient.js)
 * dan pembentuk ID dokumen token perangkat (src/services/notificationService.js).
 */

jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 6 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  addNotificationReceivedListener: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(),
  setBadgeCountAsync: jest.fn(),
}));

jest.mock('expo-device', () => ({ isDevice: true, modelName: 'Pixel' }));
jest.mock('expo-constants', () => ({ expoConfig: { extra: { eas: { projectId: 'test-id' } } } }));
jest.mock('../src/services/backendApi', () => ({
  backendRequest: jest.fn(),
}));

const {
  isValidExpoPushToken,
  chunkArray,
  buildExpoPushMessages,
  sendExpoPushMessages,
} = require('../backend/src/pushClient');
const {
  buildPushTokenDocId,
  buildUserPushTokenDocumentPath,
} = require('../src/services/notificationService');
const { backendRequest } = require('../src/services/backendApi');
const {
  buildDirectPushNotificationPayload,
  dispatchRemotePushNotification,
} = require('../src/services/remotePushDispatch');

describe('Remote Push Notification (Expo Push API & Token Helpers)', () => {
  test('memvalidasi format ExponentPushToken dan ExpoPushToken secara ketat', () => {
    expect(isValidExpoPushToken('ExponentPushToken[abc123XYZ]')).toBe(true);
    expect(isValidExpoPushToken('ExpoPushToken[def456]')).toBe(true);
    expect(isValidExpoPushToken('fcm-raw-token')).toBe(false);
    expect(isValidExpoPushToken('')).toBe(false);
    expect(isValidExpoPushToken(null)).toBe(false);
  });

  test('membentuk ID dokumen push_tokens yang deterministik dan aman untuk path Firestore', () => {
    const id = buildPushTokenDocId('ExponentPushToken[abc/123:xyz]');
    expect(id).toBe('ExponentPushToken_abc_123_xyz_');
    expect(id.includes('/')).toBe(false);
    expect(buildUserPushTokenDocumentPath('user-1', 'ExpoPushToken[token-1]')).toEqual([
      'users',
      'user-1',
      'push_tokens',
      'ExpoPushToken_token-1_',
    ]);
  });

  test('memecah daftar pesan ke dalam batch maksimal 100 item', () => {
    const items = Array.from({ length: 205 }, (_, i) => i);
    const chunks = chunkArray(items, 100);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(5);
  });

  test('menyusun payload Expo Push API dengan channelId praktikum, priority high, dan deduplikasi token', () => {
    const messages = buildExpoPushMessages({
      tokens: [
        'ExponentPushToken[token-1]',
        'ExponentPushToken[token-1]',
        'invalid-token',
        'ExpoPushToken[token-2]',
      ],
      title: 'Sesi Dibuka',
      body: 'Segera presensi',
      data: { type: 'session_opened', sessionId: 's-1' },
    });

    expect(messages).toHaveLength(2);
    expect(messages[0]).toEqual({
      to: 'ExponentPushToken[token-1]',
      title: 'Sesi Dibuka',
      body: 'Segera presensi',
      data: { type: 'session_opened', sessionId: 's-1' },
      sound: 'default',
      priority: 'high',
      channelId: 'praktikum',
    });
  });

  test('mendeteksi token mati (DeviceNotRegistered) saat mengirim ke Expo Push API', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          { status: 'ok', id: 'ticket-1' },
          { status: 'error', message: 'Not registered', details: { error: 'DeviceNotRegistered' } },
        ],
      }),
    });

    try {
      const messages = buildExpoPushMessages({
        tokens: ['ExponentPushToken[alive]', 'ExponentPushToken[dead]'],
        title: 'Uji',
        body: 'Pesan',
      });
      const result = await sendExpoPushMessages(messages);
      expect(result.sentCount).toBe(1);
      expect(result.invalidTokens).toEqual(['ExponentPushToken[dead]']);
    } finally {
      global.fetch = originalFetch;
    }
  });

  test('menyusun payload langsung Expo Push lengkap dengan deep-link route untuk setiap event asli', () => {
    const leaveApproved = buildDirectPushNotificationPayload({
      type: 'leave_decision',
      requestId: 's1_u1',
      decision: 'approved',
      sessionName: 'Praktikum Testing',
    });
    expect(leaveApproved.title).toContain('Disetujui');
    expect(leaveApproved.data).toMatchObject({
      type: 'leave_decision',
      requestId: 's1_u1',
      decision: 'approved',
      route: '/status-izin',
    });

    const sessionOpened = buildDirectPushNotificationPayload({
      type: 'session_opened',
      sessionId: 'sesi-d',
      namaPraktikum: 'Praktikum Testing',
      kelas: 'D',
      ruangLab: 'testing',
    });
    expect(sessionOpened.data).toMatchObject({
      type: 'session_opened',
      sessionId: 'sesi-d',
      route: '/presensi-lokasi',
    });

    const newLeave = buildDirectPushNotificationPayload({
      type: 'new_leave_request',
      requestId: 's1_u1',
      sessionId: 's1',
      studentName: 'Test Praktikan',
      sessionName: 'Praktikum Testing',
    });
    expect(newLeave.data).toMatchObject({
      type: 'new_leave_request',
      route: '/review-izin',
    });

    const fineCreated = buildDirectPushNotificationPayload({
      type: 'fine_created',
      fineId: 'f1',
      sessionName: 'Praktikum Testing',
      amount: 10000,
    });
    expect(fineCreated.data).toMatchObject({
      type: 'fine_created',
      route: '/tagihan-denda',
    });
  });

  test('client mengirim event melalui backend terautentikasi tanpa mengakses registry token', async () => {
    backendRequest.mockResolvedValueOnce({ ok: true, sentCount: 2 });
    const payload = { type: 'session_opened', sessionId: 'sesi-1' };

    await expect(dispatchRemotePushNotification(payload)).resolves.toEqual({
      ok: true,
      sentCount: 2,
    });
    expect(backendRequest).toHaveBeenCalledWith('/api/notifications/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  });
});
