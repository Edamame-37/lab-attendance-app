const {
  assignMembersToLab,
  resolveMembers,
  transferLabMember,
} = require('../backend/src/labMemberService');

const snapshot = (id, data) => ({ id, exists: true, data: () => data });

describe('authoritative lab member resolution', () => {
  test('resolves existing active users and uses canonical profile data', async () => {
    const adminDb = {
      collection: () => ({
        doc: (uid) => ({ get: async () => snapshot(uid, {
          nama: 'Nama Canonical', nomorInduk: '2401', email: 'student@example.com',
          kelas: 'A', roles: ['praktikan'], accountStatus: 'active',
        }) }),
      }),
    };
    await expect(resolveMembers(adminDb, [{ uid: 'student-1', nama: 'Palsu' }], 'praktikan'))
      .resolves.toEqual([expect.objectContaining({ uid: 'student-1', nama: 'Nama Canonical' })]);
  });

  test('rejects missing or unauthorized accounts', async () => {
    const missingDb = { collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) }) };
    await expect(resolveMembers(missingDb, [{ uid: 'missing' }], 'praktikan')).rejects.toThrow('tidak ditemukan');

    const wrongRoleDb = {
      collection: () => ({
        doc: (uid) => ({ get: async () => snapshot(uid, { roles: ['asisten'], accountStatus: 'active' }) }),
      }),
    };
    await expect(resolveMembers(wrongRoleDb, [{ uid: 'assistant-1' }], 'praktikan')).rejects.toThrow('role praktikan');
  });

  test('rejects unsupported assignment and transfer member types before database access', async () => {
    await expect(assignMembersToLab({ memberType: 'unknown' })).rejects.toThrow('Tipe anggota');
    await expect(transferLabMember({
      fromLabId: 'lab-1',
      toLabId: 'lab-2',
      memberIdentifier: 'user-1',
      memberType: 'unknown',
    })).rejects.toThrow('Tipe anggota');
  });
});
