import {
  canAsprakManageLab,
  canAsprakModifySession,
  isSessionOpenForAttendance,
  validateSessionLabConnection,
} from '../src/services/firestoreService';

const activeLab = {
  id: 'lab-rpl',
  isActive: true,
  location: { latitude: -6.2, longitude: 106.8 },
};

describe('session and laboratory connection', () => {
  test('accepts an active configured laboratory linked by id', () => {
    expect(validateSessionLabConnection({ labId: 'lab-rpl' }, activeLab)).toBe(true);
  });

  test('rejects missing, mismatched, inactive, and unconfigured laboratories', () => {
    expect(() => validateSessionLabConnection({}, activeLab)).toThrow('Pilih laboratorium');
    expect(() => validateSessionLabConnection({ labId: 'other' }, activeLab)).toThrow('tidak ditemukan');
    expect(() => validateSessionLabConnection({ labId: 'lab-rpl' }, { ...activeLab, isActive: false })).toThrow('nonaktif');
    expect(() => validateSessionLabConnection({ labId: 'lab-rpl' }, { ...activeLab, location: null })).toThrow('koordinat');
  });

  // Verifikasi konsistensi validasi status sesi client dengan Firestore Security Rules
  test('accepts session open for attendance only when status is open and statusSesi is DIBUKA', () => {
    expect(isSessionOpenForAttendance({ status: 'open', statusSesi: 'DIBUKA' })).toBe(true);
    expect(isSessionOpenForAttendance({ status: 'closed', statusSesi: 'DIBUKA' })).toBe(false);
    expect(isSessionOpenForAttendance({ status: 'open', statusSesi: 'DITUTUP' })).toBe(false);
    expect(isSessionOpenForAttendance({ status: 'closed', statusSesi: 'DITUTUP' })).toBe(false);
    expect(isSessionOpenForAttendance({ status: 'closed', statusSesi: 'SELESAI' })).toBe(false);
    expect(isSessionOpenForAttendance(null)).toBe(false);
  });

  // Verifikasi hak kelola lab oleh Asprak selaras dengan canManageSessionLab di firestore.rules
  test('allows Asprak to manage active lab when asprakIds is empty or includes user UID', () => {
    expect(canAsprakManageLab({ ...activeLab, asprakIds: [] }, 'uid-asprak-1')).toBe(true);
    expect(canAsprakManageLab({ ...activeLab }, 'uid-asprak-1')).toBe(true);
    expect(canAsprakManageLab({ ...activeLab, asprakIds: ['uid-asprak-1'] }, 'uid-asprak-1')).toBe(true);
    expect(canAsprakManageLab({ ...activeLab, asprakIds: ['uid-asprak-lain'] }, 'uid-asprak-1')).toBe(false);
    expect(canAsprakManageLab({ ...activeLab, isActive: false, asprakIds: ['uid-asprak-1'] }, 'uid-asprak-1')).toBe(false);
    expect(canAsprakManageLab(null, 'uid-asprak-1')).toBe(false);
    expect(canAsprakManageLab({ ...activeLab, asprakIds: [] }, '')).toBe(false);
  });

  // Verifikasi hak modifikasi/penutupan sesi bagi pembuat sesi, co-assigned Asprak pada lab sama, dan Aslab
  test('allows session owner, co-assigned lab Asprak, and Aslab to modify sessions while blocking unassigned Asprak', () => {
    const sessionOwnedByAsprakA = { id: 's1', labId: 'lab-rpl', asistenId: 'uid-asprak-a' };
    const sharedLab = { ...activeLab, asprakIds: ['uid-asprak-a', 'uid-asprak-b'] };
    const unassignedLab = { ...activeLab, asprakIds: [] };

    expect(canAsprakModifySession(sessionOwnedByAsprakA, sharedLab, 'uid-asprak-a')).toBe(true);
    expect(canAsprakModifySession(sessionOwnedByAsprakA, sharedLab, 'uid-asprak-b')).toBe(true);
    expect(canAsprakModifySession(sessionOwnedByAsprakA, sharedLab, 'uid-asprak-c')).toBe(false);
    expect(canAsprakModifySession(sessionOwnedByAsprakA, unassignedLab, 'uid-asprak-b')).toBe(false);
    expect(canAsprakModifySession(sessionOwnedByAsprakA, unassignedLab, 'uid-aslab', true)).toBe(true);
  });
});
