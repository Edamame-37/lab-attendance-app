/**
 * @file tests/seederFixtures.test.js
 * @description Unit test validasi seluruh fixture pada `seeder/lib/seedFixtures.mjs`
 * dan serialisasi REST pada `seeder/lib/firestoreClient.mjs` terhadap kontrak `firestore.rules`.
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Mengeksekusi helper ESM di folder `seeder/lib/` melalui runtime Node native
 * agar tidak membutuhkan konfigurasi transform `.mjs` tambahan di Jest.
 */
const loadSeederSnapshot = () => {
  const fixturesUrl = pathToFileURL(path.resolve('seeder/lib/seedFixtures.mjs')).href;
  const clientUrl = pathToFileURL(path.resolve('seeder/lib/firestoreClient.mjs')).href;

  const script = `
    import * as fixtures from ${JSON.stringify(fixturesUrl)};
    import * as client from ${JSON.stringify(clientUrl)};
    const payload = {
      users: fixtures.buildUserRecords(),
      labs: fixtures.buildLabRecords(),
      sessions: fixtures.buildSessionRecords(),
      attendances: fixtures.buildAttendanceRecords(),
      leaves: fixtures.buildLeaveRequestRecords(),
      fines: fixtures.buildFineRecords(),
      transactions: fixtures.buildPaymentTransactionRecords(),
      pushTokens: fixtures.buildPushTokenRecords(),
      serializedGeo: client.toFirestoreValue(client.geoPoint(-7.05, 110.44)),
      serializedTs: client.toFirestoreValue(client.timestamp('2026-12-01T08:00:00.000Z')),
      parsedFlags: client.parseCliFlags(['node', 'script', '--dry-run', '--overwrite', '--with-auth']),
    };
    process.stdout.write(JSON.stringify(payload));
  `;

  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SEED_DEFAULT_PASSWORD: 'test-only-seed-password',
    },
  });
  return JSON.parse(output);
};

describe('Firestore Seeder Fixtures & Schema Compliance', () => {
  const snapshot = loadSeederSnapshot();

  test('users fixture memenuhi validUserData pada firestore.rules', () => {
    expect(snapshot.users.length).toBeGreaterThanOrEqual(3);

    snapshot.users.forEach(({ id, path: docPath, data }) => {
      expect(docPath).toBe(`users/${id}`);
      expect(data.uid).toBe(id);
      expect(['praktikan', 'asisten', 'aslab']).toContain(data.role);
      expect(data.roles).toContain(data.role);
      expect(data.accountStatus).toBe('active');
      if (data.roles.includes('praktikan')) {
        expect(data.kelas.length).toBeGreaterThan(0);
      }
    });
  });

  test('labs fixture memiliki GeoPoint valid, radius positif, grace period, denda, dan jadwal multi-pertemuan per minggu', () => {
    expect(snapshot.labs.length).toBeGreaterThanOrEqual(2);

    snapshot.labs.forEach(({ id, path: docPath, data }) => {
      expect(docPath).toBe(`labs/${id}`);
      expect(data.location.__geoPoint.latitude).toBeGreaterThanOrEqual(-90);
      expect(data.location.__geoPoint.latitude).toBeLessThanOrEqual(90);
      expect(data.location.__geoPoint.longitude).toBeGreaterThanOrEqual(-180);
      expect(data.location.__geoPoint.longitude).toBeLessThanOrEqual(180);
      expect(data.radiusMeters).toBeGreaterThan(0);
      expect(data.gracePeriodMinutes).toBeGreaterThanOrEqual(0);
      expect(data.lateFineAmount).toBeGreaterThanOrEqual(0);
      expect(data.pertemuanPerMinggu).toBeGreaterThanOrEqual(2);
      expect(data.totalPertemuan).toBeGreaterThanOrEqual(data.pertemuanPerMinggu);
      expect(Array.isArray(data.jadwalMingguan)).toBe(true);
      expect(data.jadwalMingguan.length).toBe(data.pertemuanPerMinggu);
      expect(data.isActive).toBe(true);
    });
  });

  test('sessions fixture memiliki multi-pertemuan per lab, jadwalMulaiAt < jadwalSelesaiAt, dan status konsisten', () => {
    expect(snapshot.sessions.map((s) => s.data.statusSesi)).toEqual(
      expect.arrayContaining(['DIBUKA', 'DITUTUP', 'SELESAI'])
    );

    // Setiap praktikum/lab harus memuat lebih dari 1 pertemuan (bukan hanya 1 sesi)
    snapshot.labs.forEach(({ id: labId }) => {
      const labSessions = snapshot.sessions.filter((s) => s.data.labId === labId);
      expect(labSessions.length).toBeGreaterThanOrEqual(2);
    });

    snapshot.sessions.forEach(({ data }) => {
      const validPair =
        (data.status === 'open' && data.statusSesi === 'DIBUKA') ||
        (data.status === 'closed' && ['DITUTUP', 'SELESAI'].includes(data.statusSesi));
      expect(validPair).toBe(true);
      expect(data.pertemuanKe).toBeGreaterThanOrEqual(1);
      expect(data.mingguKe).toBeGreaterThanOrEqual(1);
      expect(data.pertemuanPerMinggu).toBeGreaterThanOrEqual(2);
      expect(data.totalPertemuan).toBeGreaterThanOrEqual(data.pertemuanPerMinggu);
      expect(data.tanggalPraktikum).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const startMs = Date.parse(data.jadwalMulaiAt.__timestamp);
      const endMs = Date.parse(data.jadwalSelesaiAt.__timestamp);
      expect(endMs).toBeGreaterThan(startMs);
    });
  });

  test('attendances, leave_requests, dan fines memakai ID deterministik serta mencakup ON_TIME, LATE, dan TIDAK_HADIR', () => {
    expect(snapshot.attendances.map((a) => a.data.attendancePunctuality)).toEqual(
      expect.arrayContaining(['ON_TIME', 'LATE', 'ABSENT'])
    );
    expect(snapshot.attendances.map((a) => a.data.statusKehadiran)).toEqual(
      expect.arrayContaining(['HADIR', 'TIDAK_HADIR'])
    );

    snapshot.attendances.forEach(({ id, data }) => {
      expect(id).toBe(`${data.sessionId}_${data.studentId}`);
      expect(data.id).toBe(id);

      if (data.statusKehadiran === 'TIDAK_HADIR') {
        expect(data.attendancePunctuality).toBe('ABSENT');
        expect(data.isLate).toBe(false);
        expect(data.lateMinutes).toBe(0);
        expect(data.location).toBeNull();
        expect(data.recordedBy).toBe('system_auto_close');
      } else {
        expect(data.statusKehadiran).toBe('HADIR');
        expect(data.locationAccuracyMeters).toBeLessThanOrEqual(50);
        if (data.isLate) {
          expect(data.lateMinutes).toBeGreaterThan(0);
          expect(data.attendancePunctuality).toBe('LATE');
        } else {
          expect(data.lateMinutes).toBe(0);
          expect(data.attendancePunctuality).toBe('ON_TIME');
        }
      }
    });

    expect(snapshot.leaves.map((l) => l.data.status)).toEqual(
      expect.arrayContaining(['pending', 'approved', 'rejected'])
    );
    snapshot.leaves.forEach(({ id, data }) => {
      expect(id).toBe(`${data.sessionId}_${data.studentId}`);
      expect(data.reason.length).toBeGreaterThanOrEqual(10);
    });

    expect(snapshot.fines.map((f) => f.data.paymentStatus)).toEqual(
      expect.arrayContaining(['pending', 'success', 'failed'])
    );
    snapshot.fines.forEach(({ id, data }) => {
      expect(id).toBe(`${data.sessionId}_${data.studentId}`);
      expect(data.amount).toBeGreaterThan(0);
    });
  });

  test('payment_transactions dan push_tokens memenuhi kontrak format aplikasi & Rules', () => {
    expect(snapshot.transactions.map((t) => t.data.status)).toEqual(
      expect.arrayContaining(['pending', 'success', 'failed'])
    );
    snapshot.transactions.forEach(({ id, path: docPath, data }) => {
      expect(docPath).toBe(`payment_transactions/${id}`);
      expect(data.externalId).toBe(id);
      expect(data.amount).toBeGreaterThan(0);
    });

    expect(snapshot.pushTokens.some((r) => r.path.startsWith('users/'))).toBe(true);
    expect(snapshot.pushTokens.some((r) => r.path.startsWith('device_push_tokens/'))).toBe(true);
    snapshot.pushTokens.forEach(({ data }) => {
      expect(data.token).toMatch(/^ExponentPushToken\[.+\]$/);
      expect(['android', 'ios']).toContain(data.platform);
    });
  });

  test('helper firestoreClient mengonversi GeoPoint, Timestamp, dan flag CLI dengan akurat', () => {
    expect(snapshot.serializedGeo).toEqual({
      geoPointValue: { latitude: -7.05, longitude: 110.44 },
    });
    expect(snapshot.serializedTs).toEqual({
      timestampValue: '2026-12-01T08:00:00.000Z',
    });
    expect(snapshot.parsedFlags).toEqual({
      dryRun: true,
      overwrite: true,
      cleanup: false,
      withAuth: true,
    });
  });
});
