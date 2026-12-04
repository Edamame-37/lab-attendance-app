const mockSetDoc = jest.fn(async () => undefined);
const mockUpdateDoc = jest.fn(async () => undefined);

jest.mock('../src/config/firebase', () => ({ db: { name: 'mock-db' } }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((_db, name) => ({ path: name })),
  doc: jest.fn((_db, collectionName, id) => ({ path: `${collectionName}/${id}` })),
  onSnapshot: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  serverTimestamp: jest.fn(() => ({ __serverTimestamp: true })),
  setDoc: (...args) => mockSetDoc(...args),
  updateDoc: (...args) => mockUpdateDoc(...args),
  where: jest.fn(),
}));

import {
  buildClassId,
  createClass,
  normalizeClassCode,
  updateClass,
  validateClassInput,
} from '../src/services/classService';

describe('classService', () => {
  beforeEach(() => jest.clearAllMocks());

  test('normalizes class codes into deterministic document IDs', () => {
    expect(normalizeClassCode(' ti-3a ')).toBe('TI-3A');
    expect(buildClassId(' TI 3A ')).toBe('ti-3a');
    expect(validateClassInput({ code: 'ti-3a', name: 'Teknik Informatika 3A' }))
      .toEqual({ id: 'ti-3a', code: 'TI-3A', name: 'Teknik Informatika 3A' });
  });

  test('creates canonical active class documents', async () => {
    await expect(createClass({ code: 'ti-3a', name: 'TI 3A', actorUid: 'aslab-1' }))
      .resolves.toEqual({ success: true, id: 'ti-3a' });
    expect(mockSetDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'classes/ti-3a' }),
      expect.objectContaining({ code: 'TI-3A', name: 'TI 3A', isActive: true, updatedBy: 'aslab-1' }),
    );
  });

  test('prevents changing code-backed class identity', async () => {
    await expect(updateClass({ classId: 'ti-3a', code: 'TI-3B', name: 'TI 3B', actorUid: 'aslab-1' }))
      .rejects.toThrow('tidak dapat diubah');
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });
});
