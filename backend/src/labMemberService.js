const cleanText = (value) => String(value ?? '').trim();
const normalizeRoles = (profile = {}) => (
  Array.isArray(profile.roles) ? profile.roles : profile.role ? [profile.role] : []
);

function memberFromProfile(uid, profile) {
  return {
    uid,
    nama: cleanText(profile.nama),
    nomorInduk: cleanText(profile.nomorInduk),
    kelas: cleanText(profile.kelas),
    email: cleanText(profile.email),
  };
}

async function findUserSnapshot(adminDb, candidate) {
  const uid = cleanText(candidate?.uid);
  if (uid) {
    const snapshot = await adminDb.collection('users').doc(uid).get();
    return snapshot.exists ? snapshot : null;
  }
  const lookups = [
    ['email', cleanText(candidate?.email).toLowerCase()],
    ['nomorInduk', cleanText(candidate?.nomorInduk)],
  ].filter(([, value]) => value);
  for (const [field, value] of lookups) {
    const snapshot = await adminDb.collection('users').where(field, '==', value).limit(2).get();
    if (snapshot.size === 1) return snapshot.docs[0];
    if (snapshot.size > 1) throw new Error(`${field} ${value} tidak unik.`);
  }
  return null;
}

async function resolveMembers(adminDb, candidates, requiredRole) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new Error('Tidak ada anggota yang dapat diproses.');
  }
  if (candidates.length > 200) throw new Error('Maksimal 200 anggota per operasi.');
  const resolved = [];
  for (const candidate of candidates) {
    const snapshot = await findUserSnapshot(adminDb, candidate);
    if (!snapshot) {
      throw new Error(`Akun ${cleanText(candidate?.email || candidate?.nomorInduk || candidate?.uid)} tidak ditemukan.`);
    }
    const profile = snapshot.data();
    if (profile.accountStatus === 'suspended' || !normalizeRoles(profile).includes(requiredRole)) {
      throw new Error(`Akun ${profile.email || snapshot.id} tidak memiliki role ${requiredRole} aktif.`);
    }
    resolved.push(memberFromProfile(snapshot.id, profile));
  }
  return [...new Map(resolved.map((member) => [member.uid, member])).values()];
}

function mergeMembers(current = [], additions = []) {
  const members = new Map();
  current.forEach((member) => member?.uid && members.set(member.uid, member));
  additions.forEach((member) => members.set(member.uid, member));
  return [...members.values()];
}

async function assignMembersToLab({ adminDb, FieldValue, labId, candidates, memberType, actorUid }) {
  if (!['students', 'asprak'].includes(memberType)) {
    throw new Error('Tipe anggota tidak valid.');
  }
  const config = memberType === 'students'
    ? { role: 'praktikan', membersField: 'studentMembers', idsField: 'studentIds' }
    : { role: 'asisten', membersField: 'asprakMembers', idsField: 'asprakIds' };
  const resolved = await resolveMembers(adminDb, candidates, config.role);
  const labRef = adminDb.collection('labs').doc(labId);

  return adminDb.runTransaction(async (transaction) => {
    const labSnapshot = await transaction.get(labRef);
    if (!labSnapshot.exists) throw new Error('Laboratorium tujuan tidak ditemukan.');
    const userSnapshots = [];
    for (const member of resolved) {
      userSnapshots.push(await transaction.get(adminDb.collection('users').doc(member.uid)));
    }
    const merged = mergeMembers(labSnapshot.data()[config.membersField], resolved);
    transaction.update(labRef, {
      [config.membersField]: merged,
      [config.idsField]: merged.map((member) => member.uid),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actorUid,
    });
    userSnapshots.forEach((snapshot) => {
      const assignedLabIds = [...new Set([...(snapshot.data().assignedLabIds || []), labId])];
      transaction.update(snapshot.ref, { assignedLabIds, updatedAt: FieldValue.serverTimestamp() });
    });
    return { success: true, count: resolved.length, members: resolved };
  });
}

async function transferLabMember({ adminDb, FieldValue, fromLabId, toLabId, memberIdentifier, memberType, actorUid }) {
  if (!fromLabId || !toLabId || fromLabId === toLabId) throw new Error('Lab asal dan tujuan harus berbeda.');
  if (!['students', 'staff'].includes(memberType)) throw new Error('Tipe anggota tidak valid.');
  if (!cleanText(memberIdentifier)) throw new Error('Identitas anggota wajib diisi.');
  const sourceRef = adminDb.collection('labs').doc(fromLabId);
  const targetRef = adminDb.collection('labs').doc(toLabId);
  return adminDb.runTransaction(async (transaction) => {
    const [sourceSnapshot, targetSnapshot] = await Promise.all([
      transaction.get(sourceRef), transaction.get(targetRef),
    ]);
    if (!sourceSnapshot.exists || !targetSnapshot.exists) throw new Error('Laboratorium asal atau tujuan tidak ditemukan.');
    const source = sourceSnapshot.data();
    const target = targetSnapshot.data();
    const identifier = cleanText(memberIdentifier);
    let uid;
    let sourceUpdate;
    let targetUpdate;

    if (memberType === 'students') {
      const sourceMembers = [...(source.studentMembers || [])];
      const index = sourceMembers.findIndex((member) => member.uid === identifier || member.nomorInduk === identifier);
      if (index < 0) throw new Error('Praktikan tidak ditemukan pada laboratorium asal.');
      const [member] = sourceMembers.splice(index, 1);
      if (!member.uid) throw new Error('Praktikan belum terhubung ke akun pengguna.');
      uid = member.uid;
      const targetMembers = mergeMembers(target.studentMembers, [member]);
      sourceUpdate = { studentMembers: sourceMembers, studentIds: sourceMembers.map((item) => item.uid) };
      targetUpdate = { studentMembers: targetMembers, studentIds: targetMembers.map((item) => item.uid) };
    } else if (source.aslabId === identifier) {
      if (target.aslabId && target.aslabId !== identifier) throw new Error('Laboratorium tujuan sudah memiliki Aslab.');
      uid = identifier;
      sourceUpdate = { aslabId: '' };
      targetUpdate = { aslabId: identifier };
    } else {
      const sourceMembers = [...(source.asprakMembers || [])];
      const index = sourceMembers.findIndex((member) => member.uid === identifier || member.nomorInduk === identifier);
      if (index < 0) throw new Error('Asprak tidak ditemukan pada laboratorium asal.');
      const [member] = sourceMembers.splice(index, 1);
      if (!member.uid) throw new Error('Asprak belum terhubung ke akun pengguna.');
      uid = member.uid;
      const targetMembers = mergeMembers(target.asprakMembers, [member]);
      sourceUpdate = { asprakMembers: sourceMembers, asprakIds: sourceMembers.map((item) => item.uid) };
      targetUpdate = { asprakMembers: targetMembers, asprakIds: targetMembers.map((item) => item.uid) };
    }

    const userRef = adminDb.collection('users').doc(uid);
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) throw new Error('Akun anggota tidak ditemukan.');
    const assignedLabIds = (userSnapshot.data().assignedLabIds || []).filter((id) => id !== fromLabId);
    if (!assignedLabIds.includes(toLabId)) assignedLabIds.push(toLabId);
    const audit = { updatedAt: FieldValue.serverTimestamp(), updatedBy: actorUid };
    transaction.update(sourceRef, { ...sourceUpdate, ...audit });
    transaction.update(targetRef, { ...targetUpdate, ...audit });
    transaction.update(userRef, { assignedLabIds, updatedAt: FieldValue.serverTimestamp() });
    return { success: true, uid, memberType: source.aslabId === identifier ? 'aslab' : memberType };
  });
}

module.exports = { assignMembersToLab, resolveMembers, transferLabMember };
