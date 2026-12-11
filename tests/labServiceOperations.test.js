const mockBatch = {
  set: jest.fn(),
  commit: jest.fn(async () => undefined),
};
const mockWriteBatch = jest.fn(() => mockBatch);
const mockBackendRequest = jest.fn(async () => ({ success: true }));

jest.mock('../src/config/firebase', () => ({ db: { name: 'mock-db' } }));
jest.mock('../src/services/backendApi', () => ({
  backendRequest: (...args) => mockBackendRequest(...args),
}));

jest.mock('firebase/firestore', () => ({
  GeoPoint: class MockGeoPoint {
    constructor(latitude, longitude) {
      this.latitude = latitude;
      this.longitude = longitude;
    }
  },
  addDoc: jest.fn(),
  collection: jest.fn((_db, name) => ({ id: name, path: name })),
  doc: jest.fn((first, collectionName, documentId) => {
    if (collectionName === undefined) {
      return { id: 'auto-lab-1', path: `${first.path}/auto-lab-1` };
    }
    return { id: documentId, path: `${collectionName}/${documentId}` };
  }),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(),
  query: jest.fn(),
  serverTimestamp: jest.fn(() => ({ __serverTimestamp: true })),
  updateDoc: jest.fn(),
  where: jest.fn(),
  writeBatch: (...args) => mockWriteBatch(...args),
}));

import {
  bulkAssignAspraksToLab,
  bulkAssignStudentsToLab,
  bulkCreateLabsByCourse,
  transferAsprakBetweenLabs,
  transferStudentBetweenLabs,
} from '../src/services/labService';

describe('labService Firestore operations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBatch.commit.mockResolvedValue(undefined);
  });

  test('creates all course labs in one committed batch with Sprint 4 defaults', async () => {
    const result = await bulkCreateLabsByCourse({
      courseCode: 'ppk-2026',
      courseName: 'Pengembangan Perangkat Bergerak',
      userId: 'aslab-1',
      labs: [{
        code: 'RPL-01',
        name: 'Lab RPL 1',
        address: 'Gedung E',
        latitude: -7.05,
        longitude: 110.44,
        radiusMeters: 50,
        gracePeriodMinutes: 15,
        lateFineAmount: 10000,
      }],
    });

    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    expect(mockBatch.set).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'auto-lab-1' }),
      expect.objectContaining({
        courseCode: 'PPK-2026',
        aslabId: 'aslab-1',
        asprakIds: [],
        studentIds: [],
      }),
    );
    expect(mockBatch.commit).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ success: true, count: 1 });
  });

  test('routes student and Asprak assignment through the authenticated backend', async () => {
    await bulkAssignStudentsToLab({
      labId: 'lab-a',
      students: [{ uid: 'student-1' }],
    });
    await bulkAssignAspraksToLab({
      labId: 'lab-a',
      aspraks: [{ uid: 'asprak-1' }],
    });
    expect(mockBackendRequest).toHaveBeenNthCalledWith(
      1,
      '/api/labs/lab-a/members/assign',
      expect.objectContaining({ body: JSON.stringify({ memberType: 'students', members: [{ uid: 'student-1' }] }) }),
    );
    expect(mockBackendRequest).toHaveBeenNthCalledWith(
      2,
      '/api/labs/lab-a/members/assign',
      expect.objectContaining({ body: JSON.stringify({ memberType: 'asprak', members: [{ uid: 'asprak-1' }] }) }),
    );
  });

  test('routes student and staff transfers through the authenticated backend', async () => {
    await transferStudentBetweenLabs({
      fromLabId: 'source',
      toLabId: 'target',
      studentIdentifier: 'student-1',
    });
    await transferAsprakBetweenLabs({
      fromLabId: 'source',
      toLabId: 'target',
      asprakIdentifier: 'asprak-1',
    });
    expect(mockBackendRequest).toHaveBeenNthCalledWith(1, '/api/labs/members/transfer', expect.objectContaining({
      body: JSON.stringify({ fromLabId: 'source', toLabId: 'target', memberIdentifier: 'student-1', memberType: 'students' }),
    }));
    expect(mockBackendRequest).toHaveBeenNthCalledWith(2, '/api/labs/members/transfer', expect.objectContaining({
      body: JSON.stringify({ fromLabId: 'source', toLabId: 'target', memberIdentifier: 'asprak-1', memberType: 'staff' }),
    }));
  });
});
