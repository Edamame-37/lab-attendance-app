/**
 * @file seeder/lib/weeklyAttendanceGenerator.mjs
 * @description Generator deterministik untuk menjadwalkan sesi pada minggu WIB berjalan (Senin–Minggu)
 * dan membangkitkan variasi simulasi presensi (`ON_TIME`, `LATE`, `ABSENT`) serta denda `LATE`
 * hanya untuk sesi yang jadwalnya sudah berakhir.
 */

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const DAY_OFFSET_BY_NAME = {
  Senin: 0,
  Selasa: 1,
  Rabu: 2,
  Kamis: 3,
  Jumat: 4,
  Sabtu: 5,
  Minggu: 6,
};

const timestamp = (value) => ({ __timestamp: new Date(value).toISOString() });
const geoPoint = (value) => ({
  __geoPoint: {
    latitude: Number(value?.latitude),
    longitude: Number(value?.longitude),
  },
});

/**
 * Memformat waktu menjadi tanggal kalender WIB (YYYY-MM-DD).
 *
 * @param {Date|number|string} value
 * @returns {string}
 */
export const formatWibDate = (value) => {
  const shifted = new Date(new Date(value).getTime() + WIB_OFFSET_MS);
  return [
    shifted.getUTCFullYear(),
    String(shifted.getUTCMonth() + 1).padStart(2, '0'),
    String(shifted.getUTCDate()).padStart(2, '0'),
  ].join('-');
};

/**
 * Memformat waktu menjadi jam lokal WIB (`HH:mm:ss WIB`).
 *
 * @param {Date|number|string} value
 * @returns {string}
 */
export const formatWibTime = (value) => {
  const shifted = new Date(new Date(value).getTime() + WIB_OFFSET_MS);
  return `${String(shifted.getUTCHours()).padStart(2, '0')}:${String(
    shifted.getUTCMinutes(),
  ).padStart(2, '0')}:${String(shifted.getUTCSeconds()).padStart(2, '0')} WIB`;
};

/**
 * Menghitung rentang minggu Senin–Minggu berdasarkan zona waktu WIB untuk tanggal referensi.
 *
 * @param {Date|number|string} [referenceDate=new Date()]
 * @returns {{ startMs: number, endMs: number, startDate: string, endDate: string }}
 */
export const getWibWeekRange = (referenceDate = new Date()) => {
  const referenceMs = new Date(referenceDate).getTime();
  const shifted = new Date(referenceMs + WIB_OFFSET_MS);
  const daysSinceMonday = (shifted.getUTCDay() + 6) % 7;
  const wibMidnightAsUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() - daysSinceMonday,
  );
  const startMs = wibMidnightAsUtc - WIB_OFFSET_MS;
  return {
    startMs,
    endMs: startMs + 7 * DAY_MS,
    startDate: formatWibDate(startMs),
    endDate: formatWibDate(startMs + 6 * DAY_MS),
  };
};

const parseTimeMinutes = (value) => {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
};

/**
 * Memetakan `hari`, `jamMulai`, dan `jamSelesai` sesi menjadi tanggal dan timestamp minggu WIB berjalan.
 *
 * @param {Object} session
 * @param {number} weekStartMs
 * @returns {{ date: string, startMs: number, endMs: number }|null}
 */
export const buildSessionScheduleForWeek = (session, weekStartMs) => {
  const dayOffset = DAY_OFFSET_BY_NAME[String(session?.hari || '').trim()];
  const startMinutes = parseTimeMinutes(session?.jamMulai);
  const endMinutes = parseTimeMinutes(session?.jamSelesai);
  if (dayOffset == null || startMinutes == null || endMinutes == null) return null;

  const dateStartMs = weekStartMs + dayOffset * DAY_MS;
  const startMs = dateStartMs + startMinutes * 60_000;
  let endMs = dateStartMs + endMinutes * 60_000;
  if (endMs <= startMs) endMs += DAY_MS;

  return {
    date: formatWibDate(startMs),
    startMs,
    endMs,
  };
};

const hashSeed = (value) => {
  let hash = 2166136261;
  for (const character of String(value)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const createRandom = (seed) => {
  let state = hashSeed(seed);
  return () => {
    state += 0x6d2b79f5;
    let result = state;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffled = (values, random) => {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
};

const randomOutcome = (random) => {
  const value = random();
  if (value < 0.5) return 'ON_TIME';
  if (value < 0.75) return 'LATE';
  return 'ABSENT';
};

// Pastikan praktikan dengan >= 3 sesi selesai menerima variasi lengkap ON_TIME, LATE, dan ABSENT.
const buildOutcomeSequence = (count, random) => {
  const outcomes = count >= 3 ? shuffled(['ON_TIME', 'LATE', 'ABSENT'], random) : [];
  while (outcomes.length < count) outcomes.push(randomOutcome(random));
  return outcomes;
};

const randomInteger = (minimum, maximum, random) => {
  if (maximum <= minimum) return minimum;
  return minimum + Math.floor(random() * (maximum - minimum + 1));
};

const getUserRoles = (user) =>
  Array.isArray(user?.roles) ? user.roles : [user?.role].filter(Boolean);

const isActivePraktikan = (user) =>
  user?.accountStatus !== 'suspended' && getUserRoles(user).includes('praktikan');

const resolveLabLocation = (lab) => {
  const latitude = Number(lab?.location?.latitude);
  const longitude = Number(lab?.location?.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { latitude, longitude }
    : null;
};

const buildAttendanceRecord = ({ session, schedule, user, lab, outcome, random }) => {
  const attendanceId = `${session.id}_${user.id}`;
  const gracePeriodMinutes = Math.max(
    0,
    Number(session.gracePeriodMinutes ?? lab?.gracePeriodMinutes ?? 15) || 0,
  );
  const graceDeadlineMs = schedule.startMs + gracePeriodMinutes * 60_000;
  let finalOutcome = outcome;
  let attendanceMs = schedule.endMs;

  if (finalOutcome === 'ON_TIME') {
    const latestOnTimeMs = Math.min(graceDeadlineMs, schedule.endMs - 60_000);
    attendanceMs = randomInteger(schedule.startMs, latestOnTimeMs, random);
  } else if (finalOutcome === 'LATE') {
    const earliestLateMs = graceDeadlineMs + 60_000;
    if (earliestLateMs >= schedule.endMs) {
      finalOutcome = 'ON_TIME';
      attendanceMs = Math.min(graceDeadlineMs, schedule.endMs - 60_000);
    } else {
      attendanceMs = randomInteger(earliestLateMs, schedule.endMs - 60_000, random);
    }
  }

  const isAbsent = finalOutcome === 'ABSENT';
  const isLate = finalOutcome === 'LATE';
  const lateMinutes = isLate
    ? Math.max(1, Math.ceil((attendanceMs - graceDeadlineMs) / 60_000))
    : 0;
  const location = resolveLabLocation(lab);

  return {
    id: attendanceId,
    path: `attendances/${attendanceId}`,
    data: {
      id: attendanceId,
      sessionId: session.id,
      namaPraktikum: session.namaPraktikum || 'Praktikum',
      topikMateri: session.topikMateri || '',
      studentId: user.id,
      studentName: user.nama || 'Praktikan',
      studentNim: user.nomorInduk || '-',
      studentClass: user.kelas || session.kelas || '-',
      statusKehadiran: isAbsent ? 'TIDAK_HADIR' : 'HADIR',
      isLate,
      lateMinutes,
      attendancePunctuality: finalOutcome,
      recordedBy: isAbsent ? 'system_auto_close' : 'student',
      catatan: isAbsent
        ? 'Dicatat otomatis karena tidak melakukan presensi hingga jadwal sesi berakhir.'
        : isLate
          ? `Data simulasi: presensi terlambat ${lateMinutes} menit.`
          : 'Data simulasi: presensi tepat waktu.',
      timestamp: timestamp(attendanceMs),
      waktuPresensi: isAbsent ? 'Tidak Hadir' : formatWibTime(attendanceMs),
      tanggal: schedule.date,
      labId: session.labId || '',
      location: isAbsent || !location ? null : geoPoint(location),
      locationAccuracyMeters: isAbsent ? null : 5,
      distanceMeters: isAbsent ? null : 0,
      locationCapturedAt: isAbsent ? null : timestamp(attendanceMs),
    },
  };
};

const buildFineRecord = ({ attendanceRecord, session, lab }) => {
  const { data } = attendanceRecord;
  if (data.attendancePunctuality !== 'LATE') return null;
  const amount = Number(session.lateFineAmount ?? lab?.lateFineAmount ?? 10_000);
  return {
    id: data.id,
    path: `fines/${data.id}`,
    data: {
      id: data.id,
      attendanceId: data.id,
      sessionId: session.id,
      sessionName: data.namaPraktikum,
      labId: session.labId || '',
      labName: session.ruangLab || lab?.name || '',
      studentId: data.studentId,
      studentName: data.studentName,
      studentNim: data.studentNim,
      studentClass: data.studentClass,
      lateMinutes: data.lateMinutes,
      gracePeriodMinutes: Number(session.gracePeriodMinutes ?? lab?.gracePeriodMinutes ?? 15),
      amount: Number.isFinite(amount) && amount >= 0 ? amount : 10_000,
      paymentStatus: 'pending',
      latestOrderId: null,
      latestInvoiceId: null,
      latestInvoiceUrl: null,
      paidAt: null,
      createdAt: data.timestamp,
      updatedAt: data.timestamp,
    },
  };
};

/**
 * Menghasilkan rencana pembaruan jadwal sesi minggu berjalan, dokumen presensi baru,
 * dokumen denda keterlambatan, dan ringkasan per praktikan tanpa menulis ke Firestore.
 *
 * @param {Object} [options={}]
 * @returns {Object}
 */
export const generateWeeklyAttendancePlan = ({
  sessions = [],
  users = [],
  labs = [],
  existingAttendanceIds = new Set(),
  existingFineIds = new Set(),
  approvedLeaveIds = new Set(),
  referenceDate = new Date(),
  seed = 'weekly-attendance',
} = {}) => {
  const nowMs = new Date(referenceDate).getTime();
  const week = getWibWeekRange(referenceDate);
  const labById = new Map(labs.map((lab) => [lab.id, lab]));
  const sessionSchedules = new Map();
  const sessionUpdates = [];

  sessions.forEach((session) => {
    const schedule = buildSessionScheduleForWeek(session, week.startMs);
    if (!schedule) return;
    sessionSchedules.set(session.id, schedule);
    const ended = schedule.endMs <= nowMs;
    // Hanya perbarui field yang termasuk dalam allowlist validSessionData di firestore.rules.
    sessionUpdates.push({
      id: session.id,
      path: `sessions/${session.id}`,
      data: {
        tanggalPraktikum: schedule.date,
        jadwalMulaiAt: timestamp(schedule.startMs),
        jadwalSelesaiAt: timestamp(schedule.endMs),
        status: 'closed',
        statusSesi: ended ? 'SELESAI' : 'DITUTUP',
        waktuBuka: ended ? timestamp(schedule.startMs) : null,
        waktuTutup: ended ? timestamp(schedule.endMs) : null,
        autoClosedAt: ended ? timestamp(schedule.endMs) : null,
        updatedAt: timestamp(nowMs),
      },
    });
  });

  const activePraktikans = users.filter(isActivePraktikan);
  const attendanceRecords = [];
  const fineRecords = [];
  const reports = [];

  activePraktikans.forEach((user) => {
    const assignedEndedSessions = sessions
      .filter((session) => {
        const schedule = sessionSchedules.get(session.id);
        return (
          schedule?.endMs <= nowMs &&
          Array.isArray(session.daftarPesertaIds) &&
          session.daftarPesertaIds.includes(user.id)
        );
      })
      .sort((left, right) =>
        sessionSchedules.get(left.id).startMs - sessionSchedules.get(right.id).startMs,
      );

    const eligibleSessions = assignedEndedSessions.filter((session) => {
      const attendanceId = `${session.id}_${user.id}`;
      return !existingAttendanceIds.has(attendanceId) && !approvedLeaveIds.has(attendanceId);
    });

    const random = createRandom(`${seed}:${user.id}`);
    const outcomes = buildOutcomeSequence(eligibleSessions.length, random);
    const report = {
      studentId: user.id,
      studentName: user.nama || 'Praktikan',
      studentClass: user.kelas || '-',
      assignedEndedCount: assignedEndedSessions.length,
      onTimeCount: 0,
      lateCount: 0,
      absentCount: 0,
      missedPracticums: [],
      skippedExistingCount: 0,
      skippedApprovedLeaveCount: 0,
    };

    let outcomeIndex = 0;
    assignedEndedSessions.forEach((session) => {
      const attendanceId = `${session.id}_${user.id}`;
      if (existingAttendanceIds.has(attendanceId)) {
        report.skippedExistingCount += 1;
        return;
      }
      if (approvedLeaveIds.has(attendanceId)) {
        report.skippedApprovedLeaveCount += 1;
        return;
      }

      const lab = labById.get(session.labId);
      const schedule = sessionSchedules.get(session.id);
      const attendanceRecord = buildAttendanceRecord({
        session,
        schedule,
        user,
        lab,
        outcome: outcomes[outcomeIndex],
        random,
      });
      outcomeIndex += 1;
      attendanceRecords.push(attendanceRecord);

      if (attendanceRecord.data.attendancePunctuality === 'ABSENT') {
        report.absentCount += 1;
        const scheduleLabel = `${session.hari || ''} ${session.jamMulai || ''}-${session.jamSelesai || ''}`.trim();
        report.missedPracticums.push(
          scheduleLabel
            ? `${session.namaPraktikum || session.id} (${schedule.date}, ${scheduleLabel})`
            : session.namaPraktikum || session.id,
        );
      } else if (attendanceRecord.data.attendancePunctuality === 'LATE') {
        report.lateCount += 1;
        const fineRecord = buildFineRecord({ attendanceRecord, session, lab });
        if (fineRecord && !existingFineIds.has(fineRecord.id)) fineRecords.push(fineRecord);
      } else {
        report.onTimeCount += 1;
      }
    });
    reports.push(report);
  });

  return {
    week,
    generatedAt: new Date(nowMs).toISOString(),
    seed,
    sessionUpdates,
    attendanceRecords,
    fineRecords,
    reports,
  };
};
