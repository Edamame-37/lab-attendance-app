const {
  AttendanceValidationError,
  calculateDistanceMeters,
  validateAttendanceRequest,
} = require('../backend/src/attendanceValidation');

const NOW = new Date('2026-12-03T08:20:00+07:00').getTime();
const profile = {
  nama: 'Praktikan Satu',
  nomorInduk: '2401',
  kelas: 'A',
  roles: ['praktikan'],
  accountStatus: 'active',
};
const session = {
  status: 'open',
  statusSesi: 'DIBUKA',
  kelas: 'A',
  daftarPesertaIds: ['student-1'],
  tanggalPraktikum: '2026-12-03',
  jamMulai: '08:00',
  jamSelesai: '10:00',
  gracePeriodMinutes: 15,
  lateFineAmount: 10_000,
};
const lab = {
  isActive: true,
  location: { latitude: -7.052, longitude: 110.435 },
  radiusMeters: 100,
};
const location = {
  latitude: -7.052,
  longitude: 110.435,
  accuracyMeters: 10,
  capturedAt: NOW - 1_000,
  mocked: false,
};

describe('authoritative attendance validation', () => {
  test('menghitung jarak dan keterlambatan dari waktu server', () => {
    expect(calculateDistanceMeters(lab.location, lab.location)).toBeCloseTo(0, 5);
    const result = validateAttendanceRequest({
      uid: 'student-1', profile, session, lab, location, nowMs: NOW,
    });
    expect(result).toMatchObject({ isLate: true, lateMinutes: 5, fineAmount: 10_000 });
  });

  test('menganggap batas grace period tepat sebagai ON_TIME', () => {
    const result = validateAttendanceRequest({
      uid: 'student-1', profile, session, lab, location: { ...location, capturedAt: NOW - 5 * 60_000 },
      nowMs: new Date('2026-12-03T08:15:00+07:00').getTime(),
    });
    expect(result.isLate).toBe(false);
    expect(result.lateMinutes).toBe(0);
  });

  test.each([Number.NaN, -1])('mengganti nominal denda tidak valid (%s) dengan default aman', (lateFineAmount) => {
    const result = validateAttendanceRequest({
      uid: 'student-1',
      profile,
      session: { ...session, lateFineAmount },
      lab,
      location,
      nowMs: NOW,
    });
    expect(result.fineAmount).toBe(10_000);
  });

  test.each([
    ['mock location', { location: { ...location, mocked: true } }, /simulasi/],
    ['lokasi kedaluwarsa', { location: { ...location, capturedAt: NOW - 61_000 } }, /kedaluwarsa/],
    ['akurasi buruk', { location: { ...location, accuracyMeters: 51 } }, /akurasi/i],
    ['bukan peserta', { session: { ...session, daftarPesertaIds: ['student-2'] } }, /tidak terdaftar/],
    ['sesi tertutup', { session: { ...session, status: 'closed', statusSesi: 'SELESAI' } }, /ditutup/],
  ])('menolak %s', (_label, override, expectedMessage) => {
    expect(() => validateAttendanceRequest({
      uid: 'student-1', profile, session, lab, location, nowMs: NOW, ...override,
    })).toThrow(expectedMessage);
  });

  test('menolak lokasi di luar radius', () => {
    expect(() => validateAttendanceRequest({
      uid: 'student-1', profile, session, lab,
      location: { ...location, latitude: -7.06, longitude: 110.44 },
      nowMs: NOW,
    })).toThrow(AttendanceValidationError);
  });
});
