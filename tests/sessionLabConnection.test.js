import {
  canAsprakManageLab,
  canAsprakModifySession,
  deduplicateOneSessionPerPracticum,
  filterSessionsForAsprak,
  filterSessionsForUser,
  isSessionAssigned,
  isSessionOpenForAttendance,
  isStudentEnrolledInSession,
  selectAbsentCandidatesForSession,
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

  // Verifikasi auto-close pasca jadwalSelesaiAt & seleksi kandidat TIDAK_HADIR
  test('treats open session as closed once jadwalSelesaiAt has passed', () => {
    const session = {
      status: 'open',
      statusSesi: 'DIBUKA',
      jadwalMulaiAt: new Date('2026-12-01T08:00:00+07:00').getTime(),
      jadwalSelesaiAt: new Date('2026-12-01T10:00:00+07:00').getTime(),
    };
    expect(isSessionOpenForAttendance(session, new Date('2026-12-01T09:30:00+07:00').getTime())).toBe(true);
    expect(isSessionOpenForAttendance(session, new Date('2026-12-01T10:00:01+07:00').getTime())).toBe(false);
  });

  test('selects only unregistered absent students while excluding HADIR and approved leave', () => {
    const session = {
      id: 'sesi-1',
      kelas: 'A',
      daftarPeserta: [
        { uid: 'mhs-hadir', nama: 'Hadir', nomorInduk: '101', kelas: 'A' },
        { uid: 'mhs-izin', nama: 'Izin', nomorInduk: '102', kelas: 'A' },
        { uid: 'mhs-alpa', nama: 'Alpa', nomorInduk: '103', kelas: 'A' },
      ],
    };
    const lab = {
      id: 'lab-rpl',
      studentMembers: [
        { uid: 'mhs-alpa-lab', nama: 'Alpa Lab', nomorInduk: '104', kelas: 'A' },
        { uid: 'mhs-kelas-b', nama: 'Beda Kelas', nomorInduk: '201', kelas: 'B' },
      ],
    };

    const candidates = selectAbsentCandidatesForSession({
      session,
      lab,
      existingAttendances: [{ studentId: 'mhs-hadir', statusKehadiran: 'HADIR' }],
      approvedLeaveStudentIds: ['mhs-izin'],
    });

    expect(candidates.map((c) => c.studentId)).toEqual(['mhs-alpa', 'mhs-alpa-lab']);
  });

  test('includes explicit daftarPesertaIds across classes while filtering lab-only members by class', () => {
    const session = {
      id: 'sesi-lintas-kelas',
      kelas: 'A',
      daftarPeserta: [
        { uid: 'mhs-explicit-cross', nama: 'Eksplisit Kelas B', nomorInduk: '201', kelas: 'B' },
      ],
      daftarPesertaIds: ['mhs-explicit-cross', 'mhs-explicit-lab'],
    };
    const lab = {
      id: 'lab-rpl',
      studentMembers: [
        { uid: 'mhs-explicit-lab', nama: 'Eksplisit Dari Lab', nomorInduk: '202', kelas: 'B' },
        { uid: 'mhs-lab-cross', nama: 'Lab Bukan Peserta', nomorInduk: '203', kelas: 'B' },
        { uid: 'mhs-lab-a', nama: 'Lab Kelas A', nomorInduk: '104', kelas: 'A' },
      ],
    };

    const candidates = selectAbsentCandidatesForSession({ session, lab });

    expect(candidates).toEqual([
      {
        studentId: 'mhs-explicit-cross',
        studentName: 'Eksplisit Kelas B',
        studentNim: '201',
        studentClass: 'B',
      },
      {
        studentId: 'mhs-explicit-lab',
        studentName: 'Eksplisit Dari Lab',
        studentNim: '202',
        studentClass: 'B',
      },
      {
        studentId: 'mhs-lab-a',
        studentName: 'Lab Kelas A',
        studentNim: '104',
        studentClass: 'A',
      },
    ]);
  });

  // Verifikasi validasi peserta lintas kelas acak via daftarPesertaIds dan fallback kelas
  test('validates student enrollment via daftarPesertaIds when present and falls back to kelas otherwise', () => {
    const enrolledSession = {
      kelas: 'C2',
      daftarPesertaIds: ['uid-mhs-1', 'uid-mhs-2'],
    };
    expect(isStudentEnrolledInSession(enrolledSession, 'uid-mhs-1', 'A')).toBe(true);
    expect(isStudentEnrolledInSession(enrolledSession, 'uid-mhs-9', 'C2')).toBe(false);

    const legacyClassSession = {
      kelas: 'A',
      daftarPesertaIds: [],
    };
    expect(isStudentEnrolledInSession(legacyClassSession, 'uid-mhs-9', 'A')).toBe(true);
    expect(isStudentEnrolledInSession(legacyClassSession, 'uid-mhs-9', 'B')).toBe(false);
  });

  // Verifikasi hanya jadwal yang terbagi yang tampil untuk Asprak, Praktikan, dan Aslab
  test('filters sessions strictly to assigned schedules per role', () => {
    const sessions = [
      { id: 's-p1', labId: 'lab-b', asistenId: 'asprak-1', daftarPesertaIds: ['mhs-1'] },
      { id: 's-p2', labId: 'lab-b', asistenId: 'asprak-2', daftarPesertaIds: ['mhs-2'] },
      { id: 's-empty', labId: 'lab-b', asistenId: '', daftarPesertaIds: [] },
    ];
    const labs = [{ id: 'lab-b', asprakIds: ['asprak-1', 'asprak-2'] }];

    expect(isSessionAssigned(sessions[0])).toBe(true);
    expect(isSessionAssigned(sessions[2])).toBe(false);

    // Asprak 1 hanya melihat s-p1 (tidak melihat s-p2 milik Asprak 2 atau s-empty)
    expect(filterSessionsForAsprak(sessions, labs, 'asprak-1').map((s) => s.id)).toEqual(['s-p1']);
    // Sesi bersama (asistenId kosong + peserta terassign) pada lab binaan tampil bagi seluruh Asprak di lab tersebut
    const withShared = [
      ...sessions,
      { id: 's-shared', labId: 'lab-b', asistenId: '', daftarPesertaIds: ['mhs-1', 'mhs-2'] },
    ];
    expect(filterSessionsForAsprak(withShared, labs, 'asprak-1').map((s) => s.id)).toEqual([
      's-p1',
      's-shared',
    ]);
    expect(filterSessionsForAsprak(withShared, labs, 'asprak-2').map((s) => s.id)).toEqual([
      's-p2',
      's-shared',
    ]);
    // Praktikan 1 hanya melihat s-p1
    expect(
      filterSessionsForUser(sessions, { role: 'praktikan', uid: 'mhs-1', userClass: 'A' }).map((s) => s.id)
    ).toEqual(['s-p1']);
    // Aslab hanya melihat sesi yang sudah terbagi (s-p1 dan s-p2, bukan s-empty)
    expect(filterSessionsForUser(sessions, { role: 'aslab', uid: 'aslab-1' }).map((s) => s.id)).toEqual([
      's-p1',
      's-p2',
    ]);
  });

  // Verifikasi maksimal hanya 1 kelas per jenis praktikum yang muncul untuk 1 user
  test('guarantees at most 1 class per practicum course per user and prefers open sessions', () => {
    const duplicateCourseSessions = [
      { id: 'basdat-b1', kodeMataKuliah: 'BASDAT', namaPraktikum: 'Basis Data', status: 'closed', statusSesi: 'DITUTUP', asistenId: 'a1', daftarPesertaIds: ['mhs-1'] },
      { id: 'basdat-c2', kodeMataKuliah: 'BASDAT', namaPraktikum: 'Basis Data', status: 'open', statusSesi: 'DIBUKA', asistenId: 'a1', daftarPesertaIds: ['mhs-1'] },
      { id: 'daspro-a1', kodeMataKuliah: 'DASPRO', namaPraktikum: 'Dasar Pemrograman', status: 'closed', statusSesi: 'DITUTUP', asistenId: 'a1', daftarPesertaIds: ['mhs-1'] },
    ];

    const deduped = deduplicateOneSessionPerPracticum(duplicateCourseSessions);
    expect(deduped.map((s) => s.id)).toEqual(['basdat-c2', 'daspro-a1']);

    const forPraktikan = filterSessionsForUser(duplicateCourseSessions, {
      role: 'praktikan',
      uid: 'mhs-1',
      userClass: 'A',
    });
    expect(forPraktikan.map((s) => s.id)).toEqual(['basdat-c2', 'daspro-a1']);
  });
});
