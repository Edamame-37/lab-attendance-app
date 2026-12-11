/**
 * Service domain laboratorium untuk CRUD, jadwal, assignment anggota, dan transfer.
 * Semua operasi multi-dokumen menggunakan batch atau transaction agar data konsisten.
 */
import {
  GeoPoint,
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { backendRequest } from './backendApi';
import { validateCoordinates } from './locationService';

// Koleksi utama dan batas maksimum write Firestore per batch.
export const LABS_COLLECTION = 'labs';
const MAX_BATCH_WRITES = 500;

// Helper normalisasi string digunakan pada seluruh input form/import.
const cleanText = (value) => String(value ?? '').trim();
const cleanIdentifier = (value) => cleanText(value).toLowerCase();

/** Memparse field angka serta menerapkan nilai fallback dan batas domain. */
const parseNumericField = (value, {
  fieldLabel,
  fallback,
  minimum,
  strictlyPositive = false,
}) => {
  // Mendukung format desimal Indonesia yang menggunakan koma.
  const rawValue = cleanText(value).replace(',', '.');
  const numberValue = rawValue === '' ? fallback : Number(rawValue);
  // Menentukan aturan minimum inklusif atau eksklusif.
  const isBelowMinimum = strictlyPositive
    ? numberValue <= minimum
    : numberValue < minimum;

  // Menolak NaN, Infinity, dan nilai di bawah batas.
  if (!Number.isFinite(numberValue) || isBelowMinimum) {
    const requirement = strictlyPositive
      ? `lebih dari ${minimum}`
      : `minimal ${minimum}`;
    throw new Error(`${fieldLabel} harus berupa angka ${requirement}.`);
  }

  return numberValue;
};

/** Menormalisasi satu anggota lab ke schema penyimpanan yang konsisten. */
export const normalizeLabMember = (member, { requireClass = false } = {}) => {
  const uid = cleanText(member?.uid);
  const nama = cleanText(member?.nama);
  const nomorInduk = cleanText(member?.nomorInduk);
  const kelas = cleanText(member?.kelas);
  const email = cleanText(member?.email).toLowerCase();

  // Nama dan nomor induk menjadi identitas minimum anggota.
  if (!nama || !nomorInduk) {
    throw new Error('Nama dan nomor induk anggota wajib diisi.');
  }
  // Praktikan wajib memiliki kelas; Asprak tidak diwajibkan.
  if (requireClass && !kelas) {
    throw new Error(`Kelas praktikan ${nama} wajib diisi.`);
  }

  return {
    ...(uid ? { uid } : {}),
    nama,
    nomorInduk,
    ...(kelas ? { kelas } : {}),
    ...(email ? { email } : {}),
  };
};

/** Membandingkan anggota berdasarkan UID atau nomor induk yang dinormalisasi. */
const membersMatch = (firstMember, secondMember) => {
  const firstUid = cleanIdentifier(firstMember?.uid);
  const secondUid = cleanIdentifier(secondMember?.uid);
  const firstNumber = cleanIdentifier(firstMember?.nomorInduk);
  const secondNumber = cleanIdentifier(secondMember?.nomorInduk);

  return Boolean(
    (firstUid && secondUid && firstUid === secondUid) ||
    (firstNumber && secondNumber && firstNumber === secondNumber)
  );
};

/** Menggabungkan anggota lama dan baru tanpa membuat duplikasi identitas. */
export const mergeLabMembers = (
  existingMembers = [],
  incomingMembers = [],
  options = {},
) => {
  // Menormalisasi data lama agar hasil akhir selalu mengikuti schema terbaru.
  const mergedMembers = existingMembers.map((member) => normalizeLabMember(member, options));

  // Setiap anggota baru memperbarui record lama atau ditambahkan sebagai record baru.
  for (const rawMember of incomingMembers) {
    const member = normalizeLabMember(rawMember, options);
    const existingIndex = mergedMembers.findIndex((current) => membersMatch(current, member));

    if (existingIndex >= 0) {
      mergedMembers[existingIndex] = {
        ...mergedMembers[existingIndex],
        ...member,
      };
    } else {
      mergedMembers.push(member);
    }
  }

  return mergedMembers;
};

/** Mengambil UID unik untuk field denormalisasi *Ids pada dokumen lab. */
const getMemberIds = (members) => [
  ...new Set(members.map((member) => cleanText(member.uid)).filter(Boolean)),
];

const DEFAULT_WEEKLY_DAYS = ['Senin', 'Rabu', 'Selasa', 'Kamis', 'Jumat', 'Sabtu'];

/**
 * Menormalisasi daftar slot jadwal mingguan agar jumlah elemennya selalu selaras
 * dengan `pertemuanPerMinggu` yang dikonfigurasi pada laboratorium/praktikum.
 *
 * @param {Array<Object>} rawSchedule
 * @param {number} pertemuanPerMinggu
 * @returns {Array<{ pertemuanSlot: number, hari: string, jamMulai: string, jamSelesai: string }>}
 */
export const normalizeWeeklySchedule = (rawSchedule, pertemuanPerMinggu = 2) => {
  const safeCount = Math.max(1, Math.min(7, Math.round(Number(pertemuanPerMinggu) || 2)));
  const incoming = Array.isArray(rawSchedule) ? rawSchedule : [];

  return Array.from({ length: safeCount }, (_, index) => {
    const slot = incoming[index] || {};
    return {
      pertemuanSlot: index + 1,
      hari: cleanText(slot.hari) || DEFAULT_WEEKLY_DAYS[index % DEFAULT_WEEKLY_DAYS.length],
      jamMulai: cleanText(slot.jamMulai) || (index % 2 === 0 ? '08:00' : '13:00'),
      jamSelesai: cleanText(slot.jamSelesai) || (index % 2 === 0 ? '10:00' : '15:00'),
    };
  });
};

/** Memetakan DocumentSnapshot lab menjadi object yang siap digunakan UI. */
const mapLabData = (id, data) => {
  const pertemuanPerMinggu =
    Number.isFinite(Number(data.pertemuanPerMinggu)) && Number(data.pertemuanPerMinggu) >= 1
      ? Math.round(Number(data.pertemuanPerMinggu))
      : 2;
  const totalPertemuan =
    Number.isFinite(Number(data.totalPertemuan)) && Number(data.totalPertemuan) >= pertemuanPerMinggu
      ? Math.round(Number(data.totalPertemuan))
      : Math.max(12, pertemuanPerMinggu);

  return {
    id,
    ...data,
    courseCode: cleanText(data.courseCode),
    courseName: cleanText(data.courseName),
    address: cleanText(data.address),
    latitude: data.location?.latitude ?? null,
    longitude: data.location?.longitude ?? null,
    radiusMeters: Number.isFinite(Number(data.radiusMeters)) ? Number(data.radiusMeters) : 50,
    gracePeriodMinutes: Number.isFinite(Number(data.gracePeriodMinutes))
      ? Number(data.gracePeriodMinutes)
      : 15,
    lateFineAmount: Number.isFinite(Number(data.lateFineAmount))
      ? Number(data.lateFineAmount)
      : 10_000,
    pertemuanPerMinggu,
    totalPertemuan,
    jadwalMingguan: normalizeWeeklySchedule(data.jadwalMingguan, pertemuanPerMinggu),
    aslabId: cleanText(data.aslabId),
    asprakIds: Array.isArray(data.asprakIds) ? data.asprakIds.filter((idValue) => typeof idValue === 'string' && idValue.trim()) : [],
    asprakMembers: Array.isArray(data.asprakMembers) ? data.asprakMembers : [],
    studentIds: Array.isArray(data.studentIds) ? data.studentIds.filter((idValue) => typeof idValue === 'string' && idValue.trim()) : [],
    studentMembers: Array.isArray(data.studentMembers) ? data.studentMembers : [],
    isActive: data.isActive !== false,
  };
};

const mapLabDocument = (documentSnapshot) => mapLabData(
  documentSnapshot.id,
  documentSnapshot.data(),
);

/** Memvalidasi dan menormalisasi input create/update laboratorium. */
export const validateLabInput = (labInput) => {
  const name = cleanText(labInput?.name);
  const code = cleanText(labInput?.code).toUpperCase();
  const courseCode = cleanText(labInput?.courseCode).toUpperCase();
  const courseName = cleanText(labInput?.courseName);
  const address = cleanText(labInput?.address);
  const coordinates = validateCoordinates(labInput?.latitude, labInput?.longitude);
  const radiusMeters = parseNumericField(labInput?.radiusMeters, {
    fieldLabel: 'Radius laboratorium',
    fallback: 50,
    minimum: 0,
    strictlyPositive: true,
  });
  const gracePeriodMinutes = parseNumericField(labInput?.gracePeriodMinutes, {
    fieldLabel: 'Grace period',
    fallback: 15,
    minimum: 0,
  });
  const lateFineAmount = parseNumericField(labInput?.lateFineAmount, {
    fieldLabel: 'Nominal denda',
    fallback: 10_000,
    minimum: 0,
  });
  const pertemuanPerMinggu = Math.round(
    parseNumericField(labInput?.pertemuanPerMinggu, {
      fieldLabel: 'Pertemuan per minggu',
      fallback: 2,
      minimum: 1,
    })
  );
  if (pertemuanPerMinggu > 7) {
    throw new Error('Pertemuan per minggu maksimal 7 kali.');
  }
  const totalPertemuan = Math.round(
    parseNumericField(labInput?.totalPertemuan, {
      fieldLabel: 'Total pertemuan',
      fallback: Math.max(12, pertemuanPerMinggu),
      minimum: pertemuanPerMinggu,
    })
  );
  const jadwalMingguan = normalizeWeeklySchedule(labInput?.jadwalMingguan, pertemuanPerMinggu);

  if (!name || !code) {
    throw new Error('Nama dan kode laboratorium wajib diisi.');
  }

  return {
    name,
    code,
    courseCode,
    courseName,
    address,
    location: new GeoPoint(coordinates.latitude, coordinates.longitude),
    radiusMeters,
    gracePeriodMinutes,
    lateFineAmount,
    pertemuanPerMinggu,
    totalPertemuan,
    jadwalMingguan,
  };
};

/** Memastikan operasi write memiliki UID pelaku untuk audit updatedBy. */
const requireUserId = (userId) => {
  const cleanUserId = cleanText(userId);
  if (!cleanUserId) throw new Error('Sesi Aslab tidak tersedia. Silakan masuk kembali.');
  return cleanUserId;
};

/** FIREBASE HIT: Membaca daftar laboratorium. */
export const getLabs = async ({ activeOnly = false } = {}) => {
  // FIREBASE HIT: Mengambil snapshot koleksi labs.
  const snapshot = await getDocs(collection(db, LABS_COLLECTION));
  return snapshot.docs
    .map(mapLabDocument)
    .filter((lab) => !activeOnly || lab.isActive)
    .sort((firstLab, secondLab) => firstLab.name.localeCompare(secondLab.name));
};

/** FIREBASE HIT: Membaca satu laboratorium berdasarkan document ID. */
export const getLabById = async (labId) => {
  if (!labId) return null;
  const snapshot = await getDoc(doc(db, LABS_COLLECTION, labId));
  return snapshot.exists() ? mapLabDocument(snapshot) : null;
};

/** FIREBASE HIT: Subscription realtime koleksi laboratorium. */
export const subscribeToLabs = (
  onUpdate,
  onError,
  { activeOnly = false, role = '', userId = '' } = {}
) => {
  let labsQuery;

  if (role === 'aslab') {
    labsQuery = collection(db, LABS_COLLECTION);
  } else if (role === 'asisten' && userId) {
    labsQuery = query(
      collection(db, LABS_COLLECTION),
      where('asprakIds', 'array-contains', userId)
    );
  } else if (role === 'praktikan' && userId) {
    labsQuery = query(
      collection(db, LABS_COLLECTION),
      where('studentIds', 'array-contains', userId)
    );
  } else {
    onUpdate([]);
    return () => {};
  }

  return onSnapshot(
  labsQuery,
  (snapshot) => {
    const labs = snapshot.docs
      .map(mapLabDocument)
      .filter((lab) => !activeOnly || lab.isActive)
      .sort((firstLab, secondLab) => firstLab.name.localeCompare(secondLab.name));
    onUpdate(labs);
  },
  onError,
  );
};

/** FIREBASE HIT: Membuat dokumen laboratorium baru. */
export const createLab = async (labInput, userId) => {
  const cleanUserId = requireUserId(userId);
  const validatedLab = validateLabInput(labInput);
  const reference = await addDoc(collection(db, LABS_COLLECTION), {
    ...validatedLab,
    aslabId: cleanText(labInput?.aslabId) || cleanUserId,
    asprakIds: [],
    asprakMembers: [],
    studentIds: [],
    studentMembers: [],
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedBy: cleanUserId,
  });
  return reference.id;
};

/** FIREBASE HIT: Memperbarui konfigurasi laboratorium. */
export const updateLab = async (labId, labInput, userId) => {
  if (!labId) throw new Error('ID laboratorium wajib diisi.');
  const cleanUserId = requireUserId(userId);
  const validatedLab = validateLabInput(labInput);
  await updateDoc(doc(db, LABS_COLLECTION, labId), {
    ...validatedLab,
    updatedAt: serverTimestamp(),
    updatedBy: cleanUserId,
  });
};

/** FIREBASE HIT: Mengaktifkan/nonaktifkan lab setelah mengecek sesi aktif. */
export const setLabActiveState = async (labId, isActive, userId) => {
  if (!labId) throw new Error('ID laboratorium wajib diisi.');
  const cleanUserId = requireUserId(userId);

  if (!isActive) {
    const activeSessionQuery = query(
      collection(db, 'sessions'),
      where('labId', '==', labId),
      where('status', '==', 'open'),
    );
    const activeSessions = await getDocs(activeSessionQuery);
    if (!activeSessions.empty) {
      throw new Error('Laboratorium tidak dapat dinonaktifkan karena masih digunakan oleh sesi yang sedang dibuka.');
    }
  }

  await updateDoc(doc(db, LABS_COLLECTION, labId), {
    isActive,
    updatedAt: serverTimestamp(),
    updatedBy: cleanUserId,
  });
};

/** FIREBASE HIT: Membuat banyak lab per mata kuliah menggunakan write batch. */
export const bulkCreateLabsByCourse = async ({
  courseCode,
  courseName,
  labs,
  userId,
}) => {
  const cleanUserId = requireUserId(userId);
  const cleanCourseCode = cleanText(courseCode).toUpperCase();
  const cleanCourseName = cleanText(courseName);

  if (!cleanCourseCode || !cleanCourseName) {
    throw new Error('Kode dan nama mata kuliah wajib diisi.');
  }
  if (!Array.isArray(labs) || labs.length === 0) {
    throw new Error('Tidak ada data laboratorium yang dapat disimpan.');
  }
  if (labs.length > MAX_BATCH_WRITES) {
    throw new Error(`Maksimal ${MAX_BATCH_WRITES} laboratorium dapat disimpan dalam satu batch.`);
  }

  const normalizedLabs = labs.map((lab) => validateLabInput({
    ...lab,
    courseCode: cleanCourseCode,
    courseName: cleanCourseName,
  }));
  const codes = normalizedLabs.map((lab) => lab.code);
  if (new Set(codes).size !== codes.length) {
    throw new Error('Kode laboratorium dalam satu batch tidak boleh duplikat.');
  }

  const batch = writeBatch(db);
  const ids = normalizedLabs.map((lab) => {
    const reference = doc(collection(db, LABS_COLLECTION));
    batch.set(reference, {
      ...lab,
      aslabId: cleanUserId,
      asprakIds: [],
      asprakMembers: [],
      studentIds: [],
      studentMembers: [],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: cleanUserId,
    });
    return reference.id;
  });

  await batch.commit();
  return { success: true, count: ids.length, ids };
};

/** FIREBASE HIT: Menggabungkan daftar anggota ke satu lab secara atomik. */
const bulkAssignMembersToLab = async ({
  labId,
  members,
  userId,
  memberField,
  idField,
  requireClass,
}) => {
  if (!labId) throw new Error('Laboratorium tujuan wajib dipilih.');
  if (!Array.isArray(members) || members.length === 0) {
    throw new Error('Tidak ada anggota yang dapat disimpan.');
  }
  const cleanUserId = requireUserId(userId);
  const labReference = doc(db, LABS_COLLECTION, labId);

  // FIREBASE HIT: Transaction mencegah lost update saat dua assignment bersamaan.
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(labReference);
    if (!snapshot.exists()) throw new Error('Laboratorium tujuan tidak ditemukan.');

    const labData = snapshot.data();
    const mergedMembers = mergeLabMembers(
      Array.isArray(labData[memberField]) ? labData[memberField] : [],
      members,
      { requireClass },
    );
    transaction.update(labReference, {
      [memberField]: mergedMembers,
      [idField]: getMemberIds(mergedMembers),
      updatedAt: serverTimestamp(),
      updatedBy: cleanUserId,
    });

    return { success: true, count: mergedMembers.length };
  });
};

/**
 * PEMBAGIAN MANUAL PRAKTIKAN: Menambahkan banyak praktikan dan menjaga
 * `labs.studentMembers`/`labs.studentIds` sinkron.
 * Operasi ini tidak mengubah `sessions.daftarPesertaIds` atau `users.assignedLabIds`.
 */
export const bulkAssignStudentsToLabDirectLegacy = ({ students, ...params }) => bulkAssignMembersToLab({
  ...params,
  members: students,
  memberField: 'studentMembers',
  idField: 'studentIds',
  requireClass: true,
});

/**
 * PEMBAGIAN MANUAL ASPRAK: Menambahkan banyak Asprak dan menjaga
 * `labs.asprakMembers`/`labs.asprakIds` sinkron.
 * Operasi ini tidak menetapkan `sessions.asistenId` atau `users.assignedLabIds`.
 */
export const bulkAssignAspraksToLabDirectLegacy = ({ aspraks, ...params }) => bulkAssignMembersToLab({
  ...params,
  members: aspraks,
  memberField: 'asprakMembers',
  idField: 'asprakIds',
  requireClass: false,
});

/** Mencari anggota berdasarkan UID atau nomor induk. */
const findMemberIndex = (members, identifier) => {
  const cleanTarget = cleanIdentifier(identifier);
  return members.findIndex((member) => (
    cleanIdentifier(member.uid) === cleanTarget ||
    cleanIdentifier(member.nomorInduk) === cleanTarget
  ));
};

/** Memvalidasi parameter umum transfer antar-lab. */
const validateTransferInput = ({ fromLabId, toLabId, identifier, userId }) => {
  if (!fromLabId || !toLabId) throw new Error('Laboratorium asal dan tujuan wajib dipilih.');
  if (fromLabId === toLabId) throw new Error('Laboratorium tujuan harus berbeda dari laboratorium asal.');
  if (!cleanText(identifier)) throw new Error('Anggota yang akan dipindahkan wajib dipilih.');
  return requireUserId(userId);
};

/**
 * PEMBAGIAN MANUAL PRAKTIKAN: Memindahkan membership praktikan antar-lab dalam satu transaction.
 * Jadwal sesi dan assignedLabIds user tidak diubah oleh operasi transfer ini.
 */
export const transferStudentBetweenLabsDirectLegacy = async ({
  fromLabId,
  toLabId,
  studentIdentifier,
  userId,
}) => {
  const cleanUserId = validateTransferInput({
    fromLabId,
    toLabId,
    identifier: studentIdentifier,
    userId,
  });
  const sourceReference = doc(db, LABS_COLLECTION, fromLabId);
  const targetReference = doc(db, LABS_COLLECTION, toLabId);

  // FIREBASE HIT: Source dan target dibaca/diubah atomik.
  return runTransaction(db, async (transaction) => {
    const [sourceSnapshot, targetSnapshot] = await Promise.all([
      transaction.get(sourceReference),
      transaction.get(targetReference),
    ]);
    if (!sourceSnapshot.exists() || !targetSnapshot.exists()) {
      throw new Error('Laboratorium asal atau tujuan tidak ditemukan.');
    }

    const sourceMembers = Array.isArray(sourceSnapshot.data().studentMembers)
      ? sourceSnapshot.data().studentMembers
      : [];
    const memberIndex = findMemberIndex(sourceMembers, studentIdentifier);
    if (memberIndex < 0) throw new Error('Praktikan tidak ditemukan pada laboratorium asal.');

    const [movedMember] = sourceMembers.splice(memberIndex, 1);
    const targetMembers = mergeLabMembers(
      Array.isArray(targetSnapshot.data().studentMembers)
        ? targetSnapshot.data().studentMembers
        : [],
      [movedMember],
      { requireClass: true },
    );
    const auditFields = { updatedAt: serverTimestamp(), updatedBy: cleanUserId };

    transaction.update(sourceReference, {
      studentMembers: sourceMembers,
      studentIds: getMemberIds(sourceMembers),
      ...auditFields,
    });
    transaction.update(targetReference, {
      studentMembers: targetMembers,
      studentIds: getMemberIds(targetMembers),
      ...auditFields,
    });

    return { success: true, member: movedMember };
  });
};

/**
 * PEMBAGIAN MANUAL ASPRAK: Memindahkan membership Asprak/Aslab antar-lab secara atomik.
 * Ownership sesi yang sudah ada tidak dipindahkan otomatis.
 */
export const transferAsprakBetweenLabsDirectLegacy = async ({
  fromLabId,
  toLabId,
  asprakIdentifier,
  userId,
}) => {
  const cleanUserId = validateTransferInput({
    fromLabId,
    toLabId,
    identifier: asprakIdentifier,
    userId,
  });
  const sourceReference = doc(db, LABS_COLLECTION, fromLabId);
  const targetReference = doc(db, LABS_COLLECTION, toLabId);

  // FIREBASE HIT: Menjaga source dan target konsisten bila proses gagal di tengah.
  return runTransaction(db, async (transaction) => {
    const [sourceSnapshot, targetSnapshot] = await Promise.all([
      transaction.get(sourceReference),
      transaction.get(targetReference),
    ]);
    if (!sourceSnapshot.exists() || !targetSnapshot.exists()) {
      throw new Error('Laboratorium asal atau tujuan tidak ditemukan.');
    }

    const sourceData = sourceSnapshot.data();
    const targetData = targetSnapshot.data();
    const auditFields = { updatedAt: serverTimestamp(), updatedBy: cleanUserId };

    if (cleanIdentifier(sourceData.aslabId) === cleanIdentifier(asprakIdentifier)) {
      if (targetData.aslabId && cleanIdentifier(targetData.aslabId) !== cleanIdentifier(asprakIdentifier)) {
        throw new Error('Laboratorium tujuan sudah memiliki Aslab penanggung jawab.');
      }
      transaction.update(sourceReference, { aslabId: '', ...auditFields });
      transaction.update(targetReference, { aslabId: cleanText(sourceData.aslabId), ...auditFields });
      return { success: true, memberType: 'aslab', uid: cleanText(sourceData.aslabId) };
    }

    const sourceMembers = Array.isArray(sourceData.asprakMembers)
      ? [...sourceData.asprakMembers]
      : [];
    const memberIndex = findMemberIndex(sourceMembers, asprakIdentifier);
    if (memberIndex < 0) throw new Error('Asprak tidak ditemukan pada laboratorium asal.');

    const [movedMember] = sourceMembers.splice(memberIndex, 1);
    const targetMembers = mergeLabMembers(
      Array.isArray(targetData.asprakMembers) ? targetData.asprakMembers : [],
      [movedMember],
    );

    transaction.update(sourceReference, {
      asprakMembers: sourceMembers,
      asprakIds: getMemberIds(sourceMembers),
      ...auditFields,
    });
    transaction.update(targetReference, {
      asprakMembers: targetMembers,
      asprakIds: getMemberIds(targetMembers),
      ...auditFields,
    });

    return { success: true, memberType: 'asprak', member: movedMember };
  });
};

export const bulkAssignStudentsToLab = async ({ labId, students }) => backendRequest(
  `/api/labs/${encodeURIComponent(labId)}/members/assign`,
  {
    method: 'POST',
    body: JSON.stringify({ memberType: 'students', members: students }),
  },
);

export const bulkAssignAspraksToLab = async ({ labId, aspraks }) => backendRequest(
  `/api/labs/${encodeURIComponent(labId)}/members/assign`,
  {
    method: 'POST',
    body: JSON.stringify({ memberType: 'asprak', members: aspraks }),
  },
);

export const transferStudentBetweenLabs = async ({
  fromLabId,
  toLabId,
  studentIdentifier,
}) => backendRequest('/api/labs/members/transfer', {
  method: 'POST',
  body: JSON.stringify({
    fromLabId,
    toLabId,
    memberIdentifier: studentIdentifier,
    memberType: 'students',
  }),
});

export const transferAsprakBetweenLabs = async ({
  fromLabId,
  toLabId,
  asprakIdentifier,
}) => backendRequest('/api/labs/members/transfer', {
  method: 'POST',
  body: JSON.stringify({
    fromLabId,
    toLabId,
    memberIdentifier: asprakIdentifier,
    memberType: 'staff',
  }),
});
