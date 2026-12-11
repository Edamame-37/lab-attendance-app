/**
 * @file tests/weeklyAttendanceGenerator.test.js
 * @description Unit test untuk generator jadwal & presensi simulasi minggu WIB berjalan.
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const GENERATOR_URL = pathToFileURL(
  path.resolve('seeder/lib/weeklyAttendanceGenerator.mjs'),
).href;

/**
 * Mengeksekusi fungsi ESM generator pada runtime Node native agar selaras dengan pengujian seeder lain.
 */
function runGeneratorScript(scriptBody) {
  const output = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `import * as gen from ${JSON.stringify(GENERATOR_URL)};\n${scriptBody}`],
    { encoding: 'utf8' },
  );
  return JSON.parse(output);
}

describe('weekly attendance generator', () => {
  test('menghitung rentang minggu Senin–Minggu berdasarkan zona WIB', () => {
    const result = runGeneratorScript(`
      const fridayWib = gen.getWibWeekRange('2026-12-04T17:40:00+07:00');
      const sundayNightWib = gen.getWibWeekRange('2026-12-06T23:59:00+07:00');
      const mondayEarlyUtc = gen.getWibWeekRange('2026-11-29T17:00:00.000Z'); // 2026-11-30 00:00 WIB
      const schedule = gen.buildSessionScheduleForWeek(
        { hari: 'Kamis', jamMulai: '08:00', jamSelesai: '10:00' },
        fridayWib.startMs,
      );
      process.stdout.write(JSON.stringify({ fridayWib, sundayNightWib, mondayEarlyUtc, schedule }));
    `);

    expect(result.fridayWib).toMatchObject({
      startDate: '2026-11-30',
      endDate: '2026-12-06',
    });
    expect(result.sundayNightWib).toMatchObject({
      startDate: '2026-11-30',
      endDate: '2026-12-06',
    });
    expect(result.mondayEarlyUtc).toMatchObject({
      startDate: '2026-11-30',
      endDate: '2026-12-06',
    });
    expect(result.schedule).toEqual({
      date: '2026-12-03',
      startMs: new Date('2026-12-03T08:00:00+07:00').getTime(),
      endMs: new Date('2026-12-03T10:00:00+07:00').getTime(),
    });
  });

  test('menghasilkan variasi ON_TIME, LATE, dan ABSENT yang valid tanpa menyentuh sesi mendatang', () => {
    const plan = runGeneratorScript(`
      const labs = [
        {
          id: 'lab-b',
          name: 'Lab B',
          gracePeriodMinutes: 15,
          lateFineAmount: 10000,
          location: { latitude: -7.0519, longitude: 110.4408 },
        },
      ];
      const users = [
        {
          id: 'stu-1',
          nama: 'Praktikan Satu',
          nomorInduk: '24060124120001',
          kelas: 'A',
          roles: ['praktikan'],
          accountStatus: 'active',
        },
        {
          id: 'asprak-1',
          nama: 'Asprak',
          nomorInduk: '240601230001',
          roles: ['asisten'],
          accountStatus: 'active',
        },
      ];
      const sessions = [
        { id: 's-senin', namaPraktikum: 'Alpro', kelas: 'A', labId: 'lab-b', hari: 'Senin', jamMulai: '08:00', jamSelesai: '10:00', daftarPesertaIds: ['stu-1'] },
        { id: 's-selasa', namaPraktikum: 'Strukdat', kelas: 'A', labId: 'lab-b', hari: 'Selasa', jamMulai: '10:00', jamSelesai: '12:00', daftarPesertaIds: ['stu-1'] },
        { id: 's-rabu', namaPraktikum: 'Basdat', kelas: 'A', labId: 'lab-b', hari: 'Rabu', jamMulai: '13:00', jamSelesai: '15:00', daftarPesertaIds: ['stu-1'] },
        { id: 's-kamis', namaPraktikum: 'Jarkom', kelas: 'A', labId: 'lab-b', hari: 'Kamis', jamMulai: '08:00', jamSelesai: '10:00', daftarPesertaIds: ['stu-1'] },
        { id: 's-sabtu', namaPraktikum: 'SO', kelas: 'A', labId: 'lab-b', hari: 'Sabtu', jamMulai: '09:00', jamSelesai: '11:00', daftarPesertaIds: ['stu-1'] },
      ];
      const referenceDate = '2026-12-04T17:40:00+07:00';
      const first = gen.generateWeeklyAttendancePlan({ sessions, users, labs, referenceDate, seed: 'seed-uji' });
      const second = gen.generateWeeklyAttendancePlan({ sessions, users, labs, referenceDate, seed: 'seed-uji' });
      process.stdout.write(JSON.stringify({ first, second }));
    `);

    expect(plan.first).toEqual(plan.second);

    const { sessionUpdates, attendanceRecords, fineRecords, reports } = plan.first;

    // 4 sesi berakhir (Senin–Kamis) -> SELESAI, 1 sesi mendatang (Sabtu) -> DITUTUP
    expect(sessionUpdates).toHaveLength(5);
    const futureSession = sessionUpdates.find((item) => item.id === 's-sabtu');
    expect(futureSession.data.statusSesi).toBe('DITUTUP');
    expect(futureSession.data.autoClosedAt).toBeNull();
    sessionUpdates.forEach((item) => {
      expect(item.data).not.toHaveProperty('absenceReconciledAt');
    });

    // Sesi mendatang tidak diberi presensi palsu
    expect(attendanceRecords).toHaveLength(4);
    expect(attendanceRecords.some((item) => item.data.sessionId === 's-sabtu')).toBe(false);

    // Karena 4 sesi selesai >= 3, praktikan mendapat minimal satu ON_TIME, LATE, dan ABSENT
    const punctualitySet = new Set(attendanceRecords.map((item) => item.data.attendancePunctuality));
    expect(punctualitySet).toEqual(new Set(['ON_TIME', 'LATE', 'ABSENT']));

    // Validasi timestamp & struktur per status
    attendanceRecords.forEach((record) => {
      const sessionUpdate = sessionUpdates.find((item) => item.id === record.data.sessionId);
      const startMs = Date.parse(sessionUpdate.data.jadwalMulaiAt.__timestamp);
      const endMs = Date.parse(sessionUpdate.data.jadwalSelesaiAt.__timestamp);
      const graceDeadlineMs = startMs + 15 * 60_000;
      const recordedMs = Date.parse(record.data.timestamp.__timestamp);

      if (record.data.attendancePunctuality === 'ON_TIME') {
        expect(record.data.statusKehadiran).toBe('HADIR');
        expect(record.data.isLate).toBe(false);
        expect(record.data.lateMinutes).toBe(0);
        expect(record.data.recordedBy).toBe('student');
        expect(record.data.location).toEqual({ __geoPoint: { latitude: -7.0519, longitude: 110.4408 } });
        expect(recordedMs).toBeGreaterThanOrEqual(startMs);
        expect(recordedMs).toBeLessThanOrEqual(graceDeadlineMs);
      } else if (record.data.attendancePunctuality === 'LATE') {
        expect(record.data.statusKehadiran).toBe('HADIR');
        expect(record.data.isLate).toBe(true);
        expect(record.data.lateMinutes).toBeGreaterThan(0);
        expect(record.data.recordedBy).toBe('student');
        expect(recordedMs).toBeGreaterThan(graceDeadlineMs);
        expect(recordedMs).toBeLessThan(endMs);
      } else {
        expect(record.data.statusKehadiran).toBe('TIDAK_HADIR');
        expect(record.data.isLate).toBe(false);
        expect(record.data.lateMinutes).toBe(0);
        expect(record.data.recordedBy).toBe('system_auto_close');
        expect(record.data.waktuPresensi).toBe('Tidak Hadir');
        expect(record.data.location).toBeNull();
        expect(recordedMs).toBe(endMs);
      }
    });

    // Setiap status LATE menghasilkan tepat 1 denda pending
    const lateCount = attendanceRecords.filter((item) => item.data.attendancePunctuality === 'LATE').length;
    expect(fineRecords).toHaveLength(lateCount);
    fineRecords.forEach((fine) => {
      expect(fine.data.paymentStatus).toBe('pending');
      expect(fine.data.amount).toBe(10_000);
    });

    // Laporan hanya menghitung role praktikan aktif
    expect(reports).toHaveLength(1);
    expect(reports[0].assignedEndedCount).toBe(4);
    expect(reports[0].missedPracticums).toHaveLength(reports[0].absentCount);
  });

  test('tidak menimpa presensi existing, denda existing, dan izin approved', () => {
    const plan = runGeneratorScript(`
      const labs = [{ id: 'lab-b', name: 'Lab B', gracePeriodMinutes: 15, lateFineAmount: 10000 }];
      const users = [{ id: 'stu-1', nama: 'Praktikan Satu', nomorInduk: '2401', kelas: 'A', roles: ['praktikan'], accountStatus: 'active' }];
      const sessions = [
        { id: 's-1', namaPraktikum: 'Alpro', kelas: 'A', labId: 'lab-b', hari: 'Senin', jamMulai: '08:00', jamSelesai: '10:00', daftarPesertaIds: ['stu-1'] },
        { id: 's-2', namaPraktikum: 'Basdat', kelas: 'A', labId: 'lab-b', hari: 'Selasa', jamMulai: '08:00', jamSelesai: '10:00', daftarPesertaIds: ['stu-1'] },
      ];
      const result = gen.generateWeeklyAttendancePlan({
        sessions,
        users,
        labs,
        existingAttendanceIds: new Set(['s-1_stu-1']),
        approvedLeaveIds: new Set(['s-2_stu-1']),
        referenceDate: '2026-12-04T17:40:00+07:00',
      });
      process.stdout.write(JSON.stringify(result));
    `);

    expect(plan.attendanceRecords).toHaveLength(0);
    expect(plan.fineRecords).toHaveLength(0);
    expect(plan.reports[0]).toMatchObject({
      skippedExistingCount: 1,
      skippedApprovedLeaveCount: 1,
    });
  });
});
