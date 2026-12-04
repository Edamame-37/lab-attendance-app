const EARTH_RADIUS_METERS = 6_371_000;
const MAX_LOCATION_AGE_MS = 60_000;
const MAX_LOCATION_ACCURACY_METERS = 50;

class AttendanceValidationError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'AttendanceValidationError';
    this.statusCode = statusCode;
  }
}

function toMillis(value) {
  if (value == null) return null;
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === 'function') return value.toMillis();
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function validateCoordinates(latitudeValue, longitudeValue) {
  const latitude = Number(latitudeValue);
  const longitude = Number(longitudeValue);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new AttendanceValidationError(400, 'Koordinat lokasi tidak valid.');
  }
  return { latitude, longitude };
}

function calculateDistanceMeters(origin, destination) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const lat1 = toRadians(origin.latitude);
  const lat2 = toRadians(destination.latitude);
  const deltaLat = lat2 - lat1;
  const deltaLon = toRadians(destination.longitude - origin.longitude);
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
}

function buildWibTimestamp(dateValue, timeValue) {
  if (!dateValue || !timeValue) return null;
  const date = String(dateValue).trim();
  const time = String(timeValue).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(time)) {
    return null;
  }
  const normalizedTime = time.length === 5 ? `${time}:00` : time;
  const result = new Date(`${date}T${normalizedTime}+07:00`).getTime();
  return Number.isNaN(result) ? null : result;
}

function getScheduleBounds(session) {
  const startMs =
    toMillis(session.jadwalMulaiAt) ??
    buildWibTimestamp(session.tanggalPraktikum, session.jamMulai) ??
    toMillis(session.waktuBuka);
  let endMs =
    toMillis(session.jadwalSelesaiAt) ??
    buildWibTimestamp(session.tanggalPraktikum, session.jamSelesai);
  if (startMs != null && endMs != null && endMs < startMs) endMs += 86_400_000;
  return { startMs, endMs };
}

function isStudentEnrolled(session, profile, uid) {
  if (Array.isArray(session.daftarPesertaIds) && session.daftarPesertaIds.length > 0) {
    return session.daftarPesertaIds.includes(uid);
  }
  return Boolean(
    String(profile.kelas || '').trim() &&
    String(profile.kelas || '').trim().toLowerCase() === String(session.kelas || '').trim().toLowerCase(),
  );
}

function validateAttendanceRequest({ uid, profile, session, lab, location, nowMs = Date.now() }) {
  const roles = Array.isArray(profile?.roles) ? profile.roles : [profile?.role].filter(Boolean);
  if (profile?.accountStatus === 'suspended' || !roles.includes('praktikan')) {
    throw new AttendanceValidationError(403, 'Akun tidak memiliki akses praktikan aktif.');
  }
  if (session?.status !== 'open' || session?.statusSesi !== 'DIBUKA') {
    throw new AttendanceValidationError(409, 'Sesi praktikum belum dibuka atau sudah ditutup.');
  }
  if (!isStudentEnrolled(session, profile, uid)) {
    throw new AttendanceValidationError(403, 'Akun tidak terdaftar sebagai peserta sesi ini.');
  }
  if (!lab || lab.isActive === false || !lab.location) {
    throw new AttendanceValidationError(409, 'Konfigurasi laboratorium tidak tersedia atau tidak aktif.');
  }

  const { startMs, endMs } = getScheduleBounds(session);
  if (endMs != null && nowMs > endMs) {
    throw new AttendanceValidationError(409, 'Jadwal sesi praktikum telah berakhir.');
  }

  const coordinates = validateCoordinates(location?.latitude, location?.longitude);
  const accuracyMeters = Number(location?.accuracyMeters);
  const capturedAt = Number(location?.capturedAt);
  if (!Number.isFinite(accuracyMeters) || accuracyMeters < 0 || accuracyMeters > MAX_LOCATION_ACCURACY_METERS) {
    throw new AttendanceValidationError(400, `Akurasi lokasi wajib maksimal ${MAX_LOCATION_ACCURACY_METERS} meter.`);
  }
  if (!Number.isFinite(capturedAt) || nowMs - capturedAt > MAX_LOCATION_AGE_MS || capturedAt > nowMs + 5_000) {
    throw new AttendanceValidationError(400, 'Lokasi perangkat sudah kedaluwarsa.');
  }
  if (location?.mocked === true) {
    throw new AttendanceValidationError(400, 'Lokasi simulasi tidak dapat digunakan untuk presensi.');
  }

  const labCoordinates = validateCoordinates(lab.location.latitude, lab.location.longitude);
  const distanceMeters = calculateDistanceMeters(coordinates, labCoordinates);
  const radiusMeters = Number(lab.radiusMeters);
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0 || distanceMeters > radiusMeters) {
    throw new AttendanceValidationError(
      400,
      `Perangkat berada di luar radius laboratorium (${Math.round(distanceMeters)} m).`,
    );
  }

  const gracePeriodMinutes = Math.max(0, Number(session.gracePeriodMinutes ?? lab.gracePeriodMinutes ?? 15) || 0);
  const graceDeadlineMs = (startMs ?? nowMs) + gracePeriodMinutes * 60_000;
  const isLate = nowMs > graceDeadlineMs;
  const lateMinutes = isLate ? Math.max(1, Math.ceil((nowMs - graceDeadlineMs) / 60_000)) : 0;

  const configuredFineAmount = Number(session.lateFineAmount ?? lab.lateFineAmount ?? 10_000);
  const fineAmount = Number.isFinite(configuredFineAmount) && configuredFineAmount >= 0
    ? configuredFineAmount
    : 10_000;

  return {
    coordinates,
    accuracyMeters,
    capturedAt,
    distanceMeters,
    gracePeriodMinutes,
    isLate,
    lateMinutes,
    fineAmount,
  };
}

module.exports = {
  AttendanceValidationError,
  calculateDistanceMeters,
  getScheduleBounds,
  validateAttendanceRequest,
  validateCoordinates,
};
