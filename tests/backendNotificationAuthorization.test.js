const {
  canManageLab,
  canManageSession,
} = require('../backend/src/notificationAuthorization');

describe('Backend notification authorization', () => {
  const assignedLab = { asprakIds: ['asprak-1'] };
  const session = { asistenId: 'asprak-1', labId: 'lab-1' };

  test('Aslab dapat mengelola seluruh lab dan sesi', () => {
    expect(canManageLab({ uid: 'aslab-1', roles: ['aslab'], lab: null })).toBe(true);
    expect(canManageSession({ uid: 'aslab-1', roles: ['aslab'], session: null, lab: null })).toBe(true);
  });

  test('Asprak hanya dapat mengelola assignment miliknya', () => {
    expect(canManageLab({ uid: 'asprak-1', roles: ['asisten'], lab: assignedLab })).toBe(true);
    expect(canManageSession({ uid: 'asprak-1', roles: ['asisten'], session, lab: assignedLab })).toBe(true);
    expect(canManageSession({ uid: 'asprak-2', roles: ['asisten'], session, lab: assignedLab })).toBe(false);
  });

  test('Praktikan tidak memperoleh akses staf', () => {
    expect(canManageLab({ uid: 'student-1', roles: ['praktikan'], lab: assignedLab })).toBe(false);
    expect(canManageSession({ uid: 'student-1', roles: ['praktikan'], session, lab: assignedLab })).toBe(false);
  });
});
