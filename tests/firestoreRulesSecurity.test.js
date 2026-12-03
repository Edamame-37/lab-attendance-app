/** @jest-environment node */

const fs = require('node:fs');
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing');
const {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} = require('firebase/firestore');

const describeWithEmulator = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;

describeWithEmulator('Firestore security boundaries', () => {
  let testEnvironment;

  beforeAll(async () => {
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
    // Jest Expo menyediakan fetch mock yang tidak cocok untuk auto-discovery hub.
    // Host Firestore sudah eksplisit sehingga discovery tidak diperlukan.
    delete process.env.FIREBASE_EMULATOR_HUB;
    testEnvironment = await initializeTestEnvironment({
      projectId: 'ppk-mobile-praktikum',
      firestore: {
        host,
        port: Number(port),
        rules: fs.readFileSync('firestore.rules', 'utf8'),
      },
    });
  });

  beforeEach(async () => {
    await testEnvironment.clearFirestore();
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      const database = context.firestore();
      await Promise.all([
        setDoc(doc(database, 'users', 'student-1'), {
          role: 'praktikan', roles: ['praktikan'], accountStatus: 'active',
        }),
        setDoc(doc(database, 'users', 'student-2'), {
          role: 'praktikan', roles: ['praktikan'], accountStatus: 'active',
        }),
        setDoc(doc(database, 'users', 'asprak-1'), {
          role: 'asisten', roles: ['asisten'], accountStatus: 'active',
        }),
        setDoc(doc(database, 'users', 'asprak-2'), {
          role: 'asisten', roles: ['asisten'], accountStatus: 'active',
        }),
        setDoc(doc(database, 'users', 'aslab-1'), {
          role: 'aslab', roles: ['aslab'], accountStatus: 'active',
        }),
        setDoc(doc(database, 'labs', 'lab-1'), {
          asprakIds: ['asprak-1'], studentIds: ['student-1'],
        }),
        setDoc(doc(database, 'users', 'student-1', 'push_tokens', 'token-1'), {
          uid: 'student-1', token: 'ExpoPushToken[token-1]', platform: 'android',
        }),
        setDoc(doc(database, 'sessions', 'session-1'), {
          labId: 'lab-1', asistenId: 'asprak-1', daftarPesertaIds: ['student-1'],
        }),
        setDoc(doc(database, 'leave_requests', 'leave-1'), {
          labId: 'lab-1', studentId: 'student-1', createdAt: new Date(),
        }),
        setDoc(doc(database, 'attendances', 'session-1_student-1'), {
          labId: 'lab-1', sessionId: 'session-1', studentId: 'student-1',
        }),
      ]);
    });
  });

  afterAll(async () => {
    await testEnvironment?.cleanup();
  });

  test('praktikan hanya dapat membaca lab tempat dirinya terdaftar', async () => {
    const assignedDb = testEnvironment.authenticatedContext('student-1').firestore();
    const otherDb = testEnvironment.authenticatedContext('student-2').firestore();
    await assertSucceeds(getDoc(doc(assignedDb, 'labs', 'lab-1')));
    await assertFails(getDoc(doc(otherDb, 'labs', 'lab-1')));
  });

  test('push token tidak dapat dibaca pengguna lain', async () => {
    const ownerDb = testEnvironment.authenticatedContext('student-1').firestore();
    const otherDb = testEnvironment.authenticatedContext('student-2').firestore();
    const tokenPath = 'users/student-1/push_tokens/token-1';
    await assertSucceeds(getDoc(doc(ownerDb, tokenPath)));
    await assertFails(getDoc(doc(otherDb, tokenPath)));
  });

  test('query role-aware hanya membuka data assignment terkait', async () => {
    const asprakDb = testEnvironment.authenticatedContext('asprak-1').firestore();
    const otherAsprakDb = testEnvironment.authenticatedContext('asprak-2').firestore();
    const studentDb = testEnvironment.authenticatedContext('student-1').firestore();

    await assertSucceeds(getDocs(query(
      collection(asprakDb, 'labs'),
      where('asprakIds', 'array-contains', 'asprak-1')
    )));
    await assertSucceeds(getDocs(query(
      collection(asprakDb, 'sessions'),
      where('labId', 'in', ['lab-1'])
    )));
    await assertSucceeds(getDocs(query(
      collection(asprakDb, 'leave_requests'),
      where('labId', 'in', ['lab-1'])
    )));
    await assertSucceeds(getDocs(query(
      collection(studentDb, 'sessions'),
      where('daftarPesertaIds', 'array-contains', 'student-1')
    )));
    await assertFails(getDoc(doc(otherAsprakDb, 'labs', 'lab-1')));
  });

  test('client tidak dapat menulis attendance HADIR atau fine secara langsung', async () => {
    const studentDb = testEnvironment.authenticatedContext('student-1').firestore();
    await assertFails(setDoc(doc(studentDb, 'attendances', 'session-1_student-1'), {
      id: 'session-1_student-1', sessionId: 'session-1', studentId: 'student-1',
      statusKehadiran: 'HADIR',
    }));
    await assertFails(setDoc(doc(studentDb, 'fines', 'session-1_student-1'), {
      id: 'session-1_student-1', attendanceId: 'session-1_student-1',
      sessionId: 'session-1', studentId: 'student-1', amount: 10000,
    }));
  });

  test('client Aslab tidak dapat mengubah membership lab secara langsung', async () => {
    const aslabDb = testEnvironment.authenticatedContext('aslab-1').firestore();
    await assertFails(updateDoc(doc(aslabDb, 'labs', 'lab-1'), {
      studentIds: ['student-1', 'student-2'],
    }));
  });
});
