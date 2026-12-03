import { runTransaction } from 'firebase/firestore';
import {
  sortLeaveRequestsByCreatedAt,
  submitLeaveRequest,
} from '../src/services/permissionService';

jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  doc: jest.fn(() => ({ id: 'sesi-1_uid-1' })),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  onSnapshot: jest.fn(),
  serverTimestamp: jest.fn(() => 'MOCK_TS'),
  runTransaction: jest.fn(),
}));

jest.mock('../src/config/firebase', () => ({
  db: {},
  auth: { currentUser: null },
}));

describe('permissionService leave request sorting', () => {
  test('mengurutkan pengajuan terbaru lebih dahulu', () => {
    const requests = [
      { id: 'older', createdAt: { toMillis: () => 1_000 } },
      { id: 'newest', createdAt: { toMillis: () => 3_000 } },
      { id: 'middle', createdAt: { seconds: 2 } },
    ];

    expect(sortLeaveRequestsByCreatedAt(requests).map((item) => item.id)).toEqual([
      'newest',
      'middle',
      'older',
    ]);
  });

  test('menempatkan pengajuan tanpa timestamp di urutan terakhir', () => {
    const requests = [
      { id: 'missing' },
      { id: 'dated', createdAt: '2026-11-24T08:00:00.000Z' },
    ];

    expect(sortLeaveRequestsByCreatedAt(requests).map((item) => item.id)).toEqual([
      'dated',
      'missing',
    ]);
  });

  test('tidak memutasi urutan array sumber', () => {
    const requests = [
      { id: 'older', createdAt: { seconds: 1 } },
      { id: 'newer', createdAt: { seconds: 2 } },
    ];

    sortLeaveRequestsByCreatedAt(requests);

    expect(requests.map((item) => item.id)).toEqual(['older', 'newer']);
  });
});

describe('permissionService duplicate leave request handling', () => {
  test('mengembalikan status alreadySubmitted tanpa throw dan tanpa console.error jika izin sudah ada', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    runTransaction.mockImplementation(async (_db, callback) => callback({
      get: jest.fn().mockResolvedValue({
        exists: () => true,
        data: () => ({ status: 'pending' }),
      }),
      set: jest.fn(),
    }));

    try {
      const result = await submitLeaveRequest({
        studentId: 'uid-1',
        studentName: 'Test Praktikan',
        studentNim: '9999999999',
        sessionId: 'sesi-1',
        sessionName: 'Praktikum Testing',
        labId: 'lab-1',
        reason: 'Sedang sakit dan perlu istirahat di rumah.',
      });

      expect(result).toEqual({
        success: false,
        alreadySubmitted: true,
        id: 'sesi-1_uid-1',
        existingStatus: 'pending',
        message: 'Kamu sudah pernah mengajukan izin untuk sesi ini.',
      });
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
