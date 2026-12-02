/**
 * @file scripts/broadcast-dummy-notifications.mjs
 * @description Script pengujian broadcast seluruh 8 jenis notifikasi praktikan (SRS-FT-13 & SRS-FT-24)
 * melalui aplikasi yang terhubung ke Metro dev server pada port 8081.
 *
 * Penggunaan:
 * - Broadcast dummy: node scripts/broadcast-dummy-notifications.mjs
 * - Bersihkan dummy: node scripts/broadcast-dummy-notifications.mjs --cleanup
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

const PROJECT_ID = 'ppk-mobile-praktikum';
const METRO_URL = 'http://localhost:8081/status';
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const DELAY_MS = 2500;
const DUMMY_PREFIX = 'dummy-notif-';

const isValidExpoPushToken = (token) =>
  typeof token === 'string' && /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token.trim());

/**
 * Mengambil seluruh Expo Push Token terdaftar dari `device_push_tokens` dan `users/{uid}/push_tokens`.
 */
const fetchPraktikanPushTokens = async (token, praktikanList) => {
  const tokenMap = new Map();
  const addToken = (uid, expoToken) => {
    if (!uid || !isValidExpoPushToken(expoToken)) return;
    const list = tokenMap.get(uid) || [];
    if (!list.includes(expoToken)) {
      list.push(expoToken);
      tokenMap.set(uid, list);
    }
  };

  // 1. Baca dari koleksi utama device_push_tokens
  const registryRes = await firestoreFetch(token, '/device_push_tokens?pageSize=200', {
    ignoreNotFound: true,
  });
  const registryDocs = Array.isArray(registryRes?.documents) ? registryRes.documents : [];
  for (const docSnap of registryDocs) {
    addToken(docSnap.fields?.uid?.stringValue, docSnap.fields?.token?.stringValue);
  }

  // 2. Gabungkan dari subkoleksi users/{uid}/push_tokens sebagai fallback
  for (const student of praktikanList) {
    const res = await firestoreFetch(token, `/users/${encodeURIComponent(student.uid)}/push_tokens?pageSize=50`, {
      ignoreNotFound: true,
    });
    const docs = Array.isArray(res?.documents) ? res.documents : [];
    for (const docSnap of docs) {
      addToken(student.uid, docSnap.fields?.token?.stringValue);
    }
  }
  return tokenMap;
};

/**
 * Mengirim Remote Push Notification langsung ke Expo Push API agar notifikasi masuk
 * meskipun aplikasi berada di background atau terminated (FCM v1).
 */
const sendRemotePushBatch = async (messages) => {
  if (!Array.isArray(messages) || messages.length === 0) return 0;
  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(chunk),
    });
    const result = await response.json().catch(() => ({}));
    if (response.ok && Array.isArray(result.data)) {
      sent += result.data.filter((ticket) => ticket?.status === 'ok').length;
    } else {
      console.warn('[WARN] Expo Push API response:', result?.errors || response.status);
    }
  }
  return sent;
};

const buildMessagesForStudents = (tokenMap, students, buildPayload) => {
  const messages = [];
  for (const student of students) {
    const tokens = tokenMap.get(student.uid) || [];
    if (tokens.length === 0) continue;
    const payload = buildPayload(student);
    for (const to of tokens) {
      messages.push({
        to,
        sound: 'default',
        priority: 'high',
        channelId: 'praktikum',
        ...payload,
      });
    }
  }
  return messages;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nowIso = () => new Date().toISOString();

/**
 * Mengonversi nilai JavaScript menjadi format Firestore REST Value.
 */
const toFirestoreValue = (value) => {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === 'object') {
    if (value.__timestamp) return { timestampValue: value.__timestamp };
    const fields = {};
    for (const [k, v] of Object.entries(value)) {
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
};

const toFirestoreFields = (obj) => {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    fields[k] = toFirestoreValue(v);
  }
  return fields;
};

/**
 * Memastikan Metro dev server aktif pada port 8081 sebelum broadcast dijalankan.
 */
const verifyMetroPort8081 = async () => {
  const response = await fetch(METRO_URL);
  const body = (await response.text()).trim();
  if (!response.ok || body !== 'packager-status:running') {
    throw new Error(`Metro pada port 8081 tidak aktif (status: ${body || response.status}).`);
  }
  console.log(`[OK] Metro port 8081 aktif (${body})`);
};

/**
 * Mengambil OAuth access token dari konfigurasi Firebase CLI (refresh otomatis jika kedaluwarsa).
 */
const getFirebaseAccessToken = () => {
  const configPath = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  const readConfig = () => JSON.parse(fs.readFileSync(configPath, 'utf8'));

  let config = readConfig();
  const expiresAt = Number(config?.tokens?.expires_at || 0);
  if (!config?.tokens?.access_token || Date.now() >= expiresAt - 60_000) {
    execSync('npx firebase-tools projects:list --json', { stdio: 'ignore' });
    const debugLogPath = path.resolve('firebase-debug.log');
    if (fs.existsSync(debugLogPath)) {
      fs.unlinkSync(debugLogPath);
    }
    config = readConfig();
  }

  const token = config?.tokens?.access_token;
  if (!token) {
    throw new Error('Firebase CLI access token tidak ditemukan. Jalankan npx firebase-tools login.');
  }
  return token;
};

/**
 * Wrapper panggilan REST Cloud Firestore dengan Bearer token.
 */
const firestoreFetch = async (token, relativePath, options = {}) => {
  const url = `${FIRESTORE_BASE}${relativePath}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (response.status === 404 && options.ignoreNotFound) {
    return null;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Firestore ${options.method || 'GET'} ${relativePath} gagal (${response.status}): ${JSON.stringify(data)}`);
  }
  return data;
};

/**
 * Menulis atau memperbarui dokumen Firestore via PATCH dengan updateMask opsional.
 */
const upsertDoc = async (token, collectionName, docId, fieldsObj, maskKeys = null) => {
  const maskQuery = Array.isArray(maskKeys) && maskKeys.length > 0
    ? `?${maskKeys.map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`).join('&')}`
    : '';
  return firestoreFetch(token, `/${collectionName}/${encodeURIComponent(docId)}${maskQuery}`, {
    method: 'PATCH',
    body: JSON.stringify({ fields: toFirestoreFields(fieldsObj) }),
  });
};

/**
 * Menghapus dokumen Firestore jika ada.
 */
const deleteDocIfExists = async (token, collectionName, docId) => {
  await firestoreFetch(token, `/${collectionName}/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
    ignoreNotFound: true,
  });
};

/**
 * Mengambil seluruh akun praktikan aktif dari koleksi users.
 */
const fetchActivePraktikan = async (token) => {
  const result = await firestoreFetch(token, '/users?pageSize=200');
  const docs = Array.isArray(result?.documents) ? result.documents : [];

  return docs
    .map((docSnap) => {
      const uid = docSnap.name.split('/').pop();
      const f = docSnap.fields || {};
      const role = f.role?.stringValue || '';
      const roles = (f.roles?.arrayValue?.values || []).map((v) => v.stringValue).filter(Boolean);
      const effectiveRoles = roles.length > 0 ? roles : role ? [role] : [];
      return {
        uid,
        email: f.email?.stringValue || '',
        nama: f.nama?.stringValue || 'Praktikan',
        nomorInduk: f.nomorInduk?.stringValue || '-',
        kelas: (f.kelas?.stringValue || '').trim(),
        accountStatus: f.accountStatus?.stringValue || 'active',
        roles: effectiveRoles,
      };
    })
    .filter((user) => user.accountStatus === 'active' && user.roles.includes('praktikan') && user.kelas);
};

/**
 * Membersihkan seluruh dokumen ber-prefix dummy-notif-* pada sessions, leave_requests, dan fines.
 */
const cleanupDummyDocs = async (token) => {
  let deletedCount = 0;
  for (const col of ['sessions', 'leave_requests', 'fines']) {
    const result = await firestoreFetch(token, `/${col}?pageSize=200`);
    const docs = Array.isArray(result?.documents) ? result.documents : [];
    const dummyIds = docs
      .map((d) => d.name.split('/').pop())
      .filter((id) => id.startsWith(DUMMY_PREFIX));

    for (const id of dummyIds) {
      await deleteDocIfExists(token, col, id);
      deletedCount += 1;
    }
  }
  return deletedCount;
};

const run = async () => {
  const isCleanupOnly = process.argv.includes('--cleanup');
  const token = getFirebaseAccessToken();

  if (isCleanupOnly) {
    const removed = await cleanupDummyDocs(token);
    console.log(`[CLEANUP] Selesai menghapus ${removed} dokumen dummy-notif-*.`);
    return;
  }

  await verifyMetroPort8081();

  const praktikanList = await fetchActivePraktikan(token);
  if (praktikanList.length === 0) {
    throw new Error('Tidak ditemukan akun praktikan aktif di Firestore.');
  }

  const uniqueClasses = [...new Set(praktikanList.map((p) => p.kelas))];
  const pushTokenMap = await fetchPraktikanPushTokens(token, praktikanList);
  const totalRegisteredTokens = [...pushTokenMap.values()].reduce((sum, list) => sum + list.length, 0);
  console.log(`[INFO] Target praktikan aktif (${praktikanList.length} akun): ${praktikanList.map((p) => `${p.email} (Kelas ${p.kelas})`).join(', ')}`);
  console.log(`[INFO] Expo Push Token terdaftar untuk background/terminated: ${totalRegisteredTokens} perangkat`);

  // Hapus sisa dummy lama agar seluruh transisi status pasti memicu listener onSnapshot baru
  const previousRemoved = await cleanupDummyDocs(token);
  if (previousRemoved > 0) {
    console.log(`[INFO] Membersihkan ${previousRemoved} dokumen dummy lama...`);
    await sleep(1500);
  }

  const ts0 = { __timestamp: nowIso() };
  const sessionIdsByClass = new Map();

  // TAHAP 0: Seed baseline (sesi DITUTUP & pengajuan izin pending)
  console.log('\n[0/8] Menyiapkan baseline dummy (sesi DITUTUP & izin pending)...');
  for (const kelas of uniqueClasses) {
    const sessionId = `${DUMMY_PREFIX}kelas-${kelas.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    sessionIdsByClass.set(kelas, sessionId);
    const pesertaUids = praktikanList.filter((p) => p.kelas === kelas).map((p) => p.uid);

    await upsertDoc(token, 'sessions', sessionId, {
      kodeMataKuliah: 'NOTIF-TEST',
      namaPraktikum: `[DUMMY] Praktikum Broadcast Kelas ${kelas}`,
      topikMateri: 'Uji Notifikasi Real-Time',
      kelas,
      labId: 'testing',
      ruangLab: 'testing',
      hari: 'Selasa',
      jamMulai: '19:00',
      jamSelesai: '20:30',
      namaAsisten: 'Test Asprak',
      asistenId: 'ttvjGeGJYaTd3vSK0m2fEwFCLrg2',
      status: 'closed',
      statusSesi: 'DITUTUP',
      catatanPembuka: '',
      waktuBuka: null,
      waktuTutup: null,
      daftarPeserta: pesertaUids,
      gracePeriodMinutes: 15,
      lateFineAmount: 10000,
      createdAt: ts0,
      updatedAt: ts0,
    });
  }

  for (const student of praktikanList) {
    const sessionId = sessionIdsByClass.get(student.kelas);
    for (const kind of ['approve', 'reject']) {
      const leaveId = `${DUMMY_PREFIX}${kind}_${student.uid}`;
      await upsertDoc(token, 'leave_requests', leaveId, {
        studentId: student.uid,
        studentName: student.nama,
        studentNim: student.nomorInduk,
        sessionId,
        sessionName: `[DUMMY] Izin ${kind === 'approve' ? 'Disetujui' : 'Ditolak'} (${student.kelas})`,
        reason: 'Simulasi pengujian notifikasi keputusan pengajuan izin praktikum.',
        aiCategory: 'netral',
        aiStatus: 'predicted',
        aiExperimental: true,
        aiScoreType: 'decision_margin',
        status: 'pending',
        reviewedBy: null,
        reviewedByUid: null,
        reviewedAt: null,
        createdAt: ts0,
      });
    }
  }
  await sleep(DELAY_MS);

  // BROADCAST 1: Sesi Praktikum Dibuka (session_opened)
  console.log('[1/8] Broadcast: Sesi Praktikum Dibuka (session_opened)...');
  const ts1 = { __timestamp: nowIso() };
  for (const sessionId of sessionIdsByClass.values()) {
    await upsertDoc(
      token,
      'sessions',
      sessionId,
      {
        status: 'open',
        statusSesi: 'DIBUKA',
        waktuBuka: ts1,
        catatanPembuka: 'Sesi uji broadcast notifikasi telah dibuka.',
        updatedAt: ts1,
      },
      ['status', 'statusSesi', 'waktuBuka', 'catatanPembuka', 'updatedAt']
    );
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => {
      const sessionId = sessionIdsByClass.get(student.kelas);
      return {
        title: 'Sesi Praktikum Dibuka 🔔',
        body: `[DUMMY] Praktikum Broadcast Kelas ${student.kelas} di testing telah dibuka. Segera lakukan presensi!`,
        data: {
          type: 'session_opened',
          sessionId,
          route: '/presensi-lokasi',
          eventKey: `session_opened:${sessionId}`,
        },
      };
    })
  );
  await sleep(DELAY_MS);

  // BROADCAST 2: Perubahan Jadwal Praktikum (schedule_changed)
  console.log('[2/8] Broadcast: Perubahan Jadwal Praktikum (schedule_changed)...');
  const ts2 = { __timestamp: nowIso() };
  for (const sessionId of sessionIdsByClass.values()) {
    await upsertDoc(
      token,
      'sessions',
      sessionId,
      {
        hari: 'Rabu',
        jamMulai: '19:30',
        jamSelesai: '21:00',
        topikMateri: '[DUMMY] Perubahan Jadwal Praktikum',
        updatedAt: ts2,
      },
      ['hari', 'jamMulai', 'jamSelesai', 'topikMateri', 'updatedAt']
    );
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => {
      const sessionId = sessionIdsByClass.get(student.kelas);
      return {
        title: 'Perubahan Jadwal Praktikum 📅',
        body: `Jadwal [DUMMY] Praktikum Broadcast Kelas ${student.kelas} diperbarui: Rabu, 19:30 - 21:00.`,
        data: {
          type: 'schedule_changed',
          sessionId,
          route: '/(tabs)',
          eventKey: `schedule_changed:${sessionId}:Rabu, 19:30 - 21:00`,
        },
      };
    })
  );
  await sleep(DELAY_MS);

  // BROADCAST 3: Pengajuan Izin Disetujui (leave_decision: approved)
  console.log('[3/8] Broadcast: Pengajuan Izin Disetujui (leave_decision: approved)...');
  const ts3 = { __timestamp: nowIso() };
  for (const student of praktikanList) {
    const leaveId = `${DUMMY_PREFIX}approve_${student.uid}`;
    await upsertDoc(
      token,
      'leave_requests',
      leaveId,
      {
        status: 'approved',
        reviewedBy: 'Test Asprak',
        reviewedByUid: 'ttvjGeGJYaTd3vSK0m2fEwFCLrg2',
        reviewedAt: ts3,
      },
      ['status', 'reviewedBy', 'reviewedByUid', 'reviewedAt']
    );
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => {
      const requestId = `${DUMMY_PREFIX}approve_${student.uid}`;
      return {
        title: 'Pengajuan Izin Disetujui ✅',
        body: `Pengajuan izin Anda untuk [DUMMY] Izin Disetujui (${student.kelas}) telah DISETUJUI oleh asisten.`,
        data: {
          type: 'leave_decision',
          requestId,
          decision: 'approved',
          studentId: student.uid,
          route: '/status-izin',
          eventKey: `leave_decision:${requestId}:approved`,
        },
      };
    })
  );
  await sleep(DELAY_MS);

  // BROADCAST 4: Pengajuan Izin Ditolak (leave_decision: rejected)
  console.log('[4/8] Broadcast: Pengajuan Izin Ditolak (leave_decision: rejected)...');
  const ts4 = { __timestamp: nowIso() };
  for (const student of praktikanList) {
    const leaveId = `${DUMMY_PREFIX}reject_${student.uid}`;
    await upsertDoc(
      token,
      'leave_requests',
      leaveId,
      {
        status: 'rejected',
        reviewedBy: 'Test Asprak',
        reviewedByUid: 'ttvjGeGJYaTd3vSK0m2fEwFCLrg2',
        reviewedAt: ts4,
      },
      ['status', 'reviewedBy', 'reviewedByUid', 'reviewedAt']
    );
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => {
      const requestId = `${DUMMY_PREFIX}reject_${student.uid}`;
      return {
        title: 'Pengajuan Izin Ditolak ❌',
        body: `Pengajuan izin Anda untuk [DUMMY] Izin Ditolak (${student.kelas}) telah DITOLAK oleh asisten.`,
        data: {
          type: 'leave_decision',
          requestId,
          decision: 'rejected',
          studentId: student.uid,
          route: '/status-izin',
          eventKey: `leave_decision:${requestId}:rejected`,
        },
      };
    })
  );
  await sleep(DELAY_MS);

  // BROADCAST 5: Tagihan Denda Baru (fine_created)
  console.log('[5/8] Broadcast: Tagihan Denda Baru (fine_created)...');
  const ts5 = { __timestamp: nowIso() };
  for (const student of praktikanList) {
    const sessionId = sessionIdsByClass.get(student.kelas);
    for (const kind of ['fine-ok', 'fine-fail']) {
      const fineId = `${DUMMY_PREFIX}${kind}_${student.uid}`;
      await upsertDoc(token, 'fines', fineId, {
        id: fineId,
        attendanceId: fineId,
        sessionId,
        sessionName: `[DUMMY] Denda ${kind === 'fine-ok' ? 'Lunas' : 'Gagal/Pending'} (${student.kelas})`,
        labId: 'testing',
        labName: 'testing',
        studentId: student.uid,
        studentName: student.nama,
        studentNim: student.nomorInduk,
        studentClass: student.kelas,
        lateMinutes: 10,
        gracePeriodMinutes: 15,
        amount: 10000,
        paymentStatus: 'pending',
        latestOrderId: `DUMMY-ORDER-${kind.toUpperCase()}`,
        latestInvoiceId: null,
        latestInvoiceUrl: null,
        paidAt: null,
        createdAt: ts5,
        updatedAt: ts5,
      });
    }
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => {
      const fineId = `${DUMMY_PREFIX}fine-ok_${student.uid}`;
      return {
        title: 'Tagihan Denda Baru',
        body: `Tagihan denda [DUMMY] Denda (${student.kelas}) sebesar Rp 10.000 telah diterbitkan.`,
        data: {
          type: 'fine_created',
          fineId,
          route: '/tagihan-denda',
          eventKey: `fine_created:${fineId}`,
        },
      };
    })
  );
  await sleep(DELAY_MS);

  // BROADCAST 6: Pembayaran Denda Berhasil (payment_success)
  console.log('[6/8] Broadcast: Pembayaran Denda Berhasil (payment_success)...');
  const ts6 = { __timestamp: nowIso() };
  for (const student of praktikanList) {
    const fineId = `${DUMMY_PREFIX}fine-ok_${student.uid}`;
    await upsertDoc(
      token,
      'fines',
      fineId,
      {
        paymentStatus: 'success',
        paidAt: ts6,
        updatedAt: ts6,
      },
      ['paymentStatus', 'paidAt', 'updatedAt']
    );
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => ({
      title: 'Pembayaran Denda Berhasil',
      body: `Pembayaran denda [DUMMY] Denda Lunas (${student.kelas}) sebesar Rp 10.000 berhasil dikonfirmasi.`,
      data: {
        type: 'payment_success',
        externalId: 'DUMMY-ORDER-FINE-OK',
        route: '/riwayat-pembayaran',
        eventKey: 'payment_success:DUMMY-ORDER-FINE-OK',
      },
    }))
  );
  await sleep(DELAY_MS);

  // BROADCAST 7: Pembayaran Denda Gagal (payment_failed)
  console.log('[7/8] Broadcast: Pembayaran Denda Gagal (payment_failed)...');
  const ts7 = { __timestamp: nowIso() };
  for (const student of praktikanList) {
    const fineId = `${DUMMY_PREFIX}fine-fail_${student.uid}`;
    await upsertDoc(
      token,
      'fines',
      fineId,
      {
        paymentStatus: 'failed',
        updatedAt: ts7,
      },
      ['paymentStatus', 'updatedAt']
    );
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => ({
      title: 'Pembayaran Denda Gagal',
      body: `Pembayaran denda [DUMMY] Denda Gagal/Pending (${student.kelas}) sebesar Rp 10.000 gagal. Silakan coba kembali.`,
      data: {
        type: 'payment_failed',
        status: 'failed',
        externalId: 'DUMMY-ORDER-FINE-FAIL',
        route: '/tagihan-denda',
        eventKey: 'payment_failed:DUMMY-ORDER-FINE-FAIL',
      },
    }))
  );
  await sleep(DELAY_MS);

  // BROADCAST 8: Pembayaran Menunggu Konfirmasi (payment_pending)
  console.log('[8/8] Broadcast: Pembayaran Menunggu Konfirmasi (payment_pending)...');
  const ts8 = { __timestamp: nowIso() };
  for (const student of praktikanList) {
    const fineId = `${DUMMY_PREFIX}fine-fail_${student.uid}`;
    await upsertDoc(
      token,
      'fines',
      fineId,
      {
        paymentStatus: 'pending',
        updatedAt: ts8,
      },
      ['paymentStatus', 'updatedAt']
    );
  }
  await sendRemotePushBatch(
    buildMessagesForStudents(pushTokenMap, praktikanList, (student) => ({
      title: 'Pembayaran Menunggu Konfirmasi',
      body: `Pembayaran denda [DUMMY] Denda Gagal/Pending (${student.kelas}) sebesar Rp 10.000 masih menunggu konfirmasi.`,
      data: {
        type: 'payment_pending',
        status: 'pending',
        externalId: 'DUMMY-ORDER-FINE-FAIL',
        route: '/tagihan-denda',
        eventKey: 'payment_pending:DUMMY-ORDER-FINE-FAIL',
      },
    }))
  );

  console.log('\n[SELESAI] Seluruh 8 jenis notifikasi praktikan berhasil di-broadcast!');
  console.log('Jalankan "node scripts/broadcast-dummy-notifications.mjs --cleanup" untuk menghapus data dummy setelah selesai menguji.');
};

run().catch((error) => {
  console.error('[ERROR]', error.message || error);
  process.exit(1);
});
