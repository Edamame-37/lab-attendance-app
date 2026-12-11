import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenContainer } from '../../components/ScreenContainer';
import RadiusStatusCard from '../../components/attendance/RadiusStatusCard';
import { BadgeStatus } from '../../components/common/BadgeStatus';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import {
  filterSessionsForUser,
  isSessionOpenForAttendance,
  isStudentEnrolledInSession,
  subscribeToSessions,
  subscribeToUserAttendance,
  submitAttendance,
  syncExpiredSessions,
} from '../../services/firestoreService';
import {
  isSessionScheduleExpired,
  resolveEffectiveSessionStatus,
} from '../../services/fineService';
import { getLabById } from '../../services/labService';
import {
  calculateDistanceMeters,
  formatLocationError,
  getCurrentDeviceLocation,
} from '../../services/locationService';

export default function AttendanceCheckScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const requestedSessionId = Array.isArray(params.sessionId)
    ? params.sessionId[0]
    : params.sessionId;
  const { tema, modeTema } = useApp();
  const accentFg = modeTema === 'dark' ? tema.accentText : tema.accent;
  const { user, userProfile } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(requestedSessionId || '');
  const [labState, setLabState] = useState({ sessionKey: '', data: null });
  const [deviceLocation, setDeviceLocation] = useState(null);
  const [distanceState, setDistanceState] = useState({ sessionKey: '', meters: null });
  const [attendanceState, setAttendanceState] = useState({
    attendanceKey: '',
    attended: false,
    statusKehadiran: '',
    recordedTime: '',
  });
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isLoadingLocation, setIsLoadingLocation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [locationError, setLocationError] = useState('');

  const currentUid = user?.uid || '';
  const currentProfileClass = userProfile?.kelas || '';

  // Hanya tampilkan jadwal yang sudah terbagi untuk praktikan aktif
  const visibleSessions = useMemo(
    () =>
      filterSessionsForUser(sessions, {
        role: 'praktikan',
        uid: currentUid,
        userClass: currentProfileClass,
      }),
    [sessions, currentUid, currentProfileClass]
  );

  const selectedSession = useMemo(
    () =>
      visibleSessions.find((session) => session.id === selectedSessionId) ||
      visibleSessions[0] ||
      null,
    [visibleSessions, selectedSessionId]
  );
  const studentClass = String(userProfile?.kelas || '').trim();
  const sessionClass = String(selectedSession?.kelas || '').trim();
  // Mendukung validasi daftarPesertaIds lintas kelas acak maupun fallback kelas profil
  const isClassMatched = selectedSession
    ? isStudentEnrolledInSession(selectedSession, user?.uid, studentClass)
    : true;
  const selectedLabId = selectedSession?.labId || '';
  const selectedSessionKey = selectedSession
    ? `${selectedSession.id}:${selectedLabId}`
    : '';
  const attendanceKey = selectedSessionId && user?.uid
    ? `${selectedSessionId}:${user.uid}`
    : '';
  const lab = labState.sessionKey === selectedSessionKey ? labState.data : null;
  const distanceMeters = distanceState.sessionKey === selectedSessionKey
    ? distanceState.meters
    : null;
  const isAlreadyAttended =
    attendanceState.attendanceKey === attendanceKey &&
    attendanceState.attended &&
    attendanceState.statusKehadiran !== 'TIDAK_HADIR';
  const isMarkedAbsent =
    attendanceState.attendanceKey === attendanceKey &&
    attendanceState.statusKehadiran === 'TIDAK_HADIR';
  const recordedAttendanceTime =
    attendanceState.attendanceKey === attendanceKey ? attendanceState.recordedTime : '';
  // Selaraskan status sesi terbuka dengan Firestore Rules dan penutupan otomatis jadwalSelesaiAt
  const isScheduleEnded = isSessionScheduleExpired(selectedSession, nowTick);
  const isSessionOpen = isSessionOpenForAttendance(selectedSession, nowTick);
  const selectedSessionStatus = resolveEffectiveSessionStatus(selectedSession, nowTick);
  const effectiveRadius = Number(lab?.radiusMeters) || 0;
  const isInsideRadius =
    Number.isFinite(distanceMeters) &&
    effectiveRadius > 0 &&
    distanceMeters <= effectiveRadius;
  const hasConfiguredLabLocation = Boolean(lab?.location);

  useEffect(() => {
    const unsubscribe = subscribeToSessions(
      (availableSessions) => {
        setSessions(availableSessions);
        setIsLoadingData(false);
        setError('');
        const scopedSessions = filterSessionsForUser(availableSessions, {
          role: 'praktikan',
          uid: currentUid,
          userClass: currentProfileClass,
        });
        const requestedExists = scopedSessions.some(
          (session) => session.id === requestedSessionId
        );
        // Prioritaskan sesi yang valid terbuka (status === 'open' && statusSesi === 'DIBUKA')
        const firstOpenSession = scopedSessions.find(
          (session) => isSessionOpenForAttendance(session)
        );
        setSelectedSessionId((currentId) => {
          if (requestedExists) return requestedSessionId;
          if (scopedSessions.some((session) => session.id === currentId)) return currentId;
          return firstOpenSession?.id || scopedSessions[0]?.id || '';
        });
      },
      (loadError) => {
        setError(loadError.message || 'Daftar sesi tidak dapat dimuat.');
        setIsLoadingData(false);
      },
      { role: 'praktikan', userId: currentUid }
    );

    return () => {
      unsubscribe();
    };
  }, [requestedSessionId, currentUid, currentProfileClass]);

  // Ticker ringan (30 detik) & sinkronisasi auto-close sesi yang melewati jadwal selesai
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!sessions.length || !user?.uid) return;
    void syncExpiredSessions(sessions, {
      isAsistenUser: false,
      currentUserProfile: {
        uid: user.uid,
        nama: userProfile?.nama,
        nomorInduk: userProfile?.nomorInduk,
        kelas: userProfile?.kelas,
      },
    });
  }, [sessions, nowTick, user?.uid, userProfile?.nama, userProfile?.nomorInduk, userProfile?.kelas]);

  useEffect(() => {
    let isMounted = true;

    if (!selectedSessionId || !user?.uid) return;

    let unsubAttendance = () => {};

    const loadDependencies = async () => {
      try {
        await Promise.resolve();
        const labData = selectedLabId ? await getLabById(selectedLabId) : null;
        if (isMounted) setLabState({ sessionKey: selectedSessionKey, data: labData });
      } catch (loadError) {
        if (isMounted) setError(loadError.message || 'Data laboratorium tidak dapat dimuat.');
      }
    };

    loadDependencies();

    unsubAttendance = subscribeToUserAttendance(
      selectedSessionId,
      user.uid,
      (userAttendance) => {
        if (isMounted) {
          setAttendanceState({
            attendanceKey,
            attended: Boolean(userAttendance),
            statusKehadiran: userAttendance?.statusKehadiran || '',
            recordedTime: userAttendance?.waktuPresensi || '',
          });
        }
      },
      (subError) => {
        console.error('Error subscribeToUserAttendance:', subError);
      }
    );

    return () => {
      isMounted = false;
      unsubAttendance();
    };
  }, [attendanceKey, selectedLabId, selectedSessionId, selectedSessionKey, user?.uid]);

  const refreshDeviceLocation = useCallback(async () => {
    setIsLoadingLocation(true);
    setLocationError('');
    try {
      const currentLocation = await getCurrentDeviceLocation();
      const currentDistance = lab?.location
        ? calculateDistanceMeters(currentLocation, {
            latitude: lab.location.latitude,
            longitude: lab.location.longitude,
          })
        : null;
      setDeviceLocation(currentLocation);
      setDistanceState({ sessionKey: selectedSessionKey, meters: currentDistance });
      return { currentLocation, currentDistance };
    } catch (locationFailure) {
      setDeviceLocation(null);
      setDistanceState({ sessionKey: selectedSessionKey, meters: null });
      setLocationError(formatLocationError(locationFailure));
      return null;
    } finally {
      setIsLoadingLocation(false);
    }
  }, [lab, selectedSessionKey]);

  const handleSubmitAttendance = async () => {
    if (!selectedSession || !lab || !user?.uid || isSubmitting || isAlreadyAttended || isMarkedAbsent) return;
    if (!isSessionOpen) {
      setError('Presensi ditolak: Sesi praktikum saat ini belum dibuka atau sudah ditutup oleh asisten.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      const freshLocationResult = await refreshDeviceLocation();
      if (!freshLocationResult) return;

      const currentRadius = Number(lab.radiusMeters) || 0;
      if (freshLocationResult.currentDistance > currentRadius) {
        setLocationError(`Presensi ditolak karena perangkat berada di luar radius laboratorium (${Math.round(freshLocationResult.currentDistance)} m / radius ${currentRadius} m).`);
        return;
      }

      const result = await submitAttendance({
        sessionId: selectedSession.id,
        deviceLocation: freshLocationResult.currentLocation,
      });

      if (!result.success) {
        setError(result.message);
        const msg = String(result.message || '').toLowerCase();
        if (msg.includes('sudah melakukan presensi') || msg.includes('hanya diperbolehkan satu kali')) {
          setAttendanceState((prev) => ({
            attendanceKey,
            attended: true,
            statusKehadiran: prev.statusKehadiran || 'HADIR',
            recordedTime: prev.recordedTime || '',
          }));
        }
        return;
      }

      setAttendanceState({
        attendanceKey,
        attended: true,
        statusKehadiran: 'HADIR',
        recordedTime: result.data?.waktuPresensi || '',
      });

      if (result.isLate && result.fineCreated !== false && !result.excused) {
        Alert.alert(
          'Presensi Tercatat (Terlambat)',
          `Presensi Anda tercatat terlambat (+${result.lateMinutes} menit).\n\nTagihan denda keterlambatan sebesar Rp ${Number(result.fineAmount || 10000).toLocaleString('id-ID')} telah dibuat secara otomatis.\n\nPerhatian: Pembayaran denda tidak mengubah status kehadiran Anda.`,
          [
            { text: 'Nanti Saja', style: 'cancel' },
            {
              text: 'Bayar Denda',
              onPress: () => router.push('/tagihan-denda'),
            },
          ]
        );
      } else if (result.isLate) {
        Alert.alert(
          'Presensi Tercatat (Terlambat - Bebas Denda)',
          result.message ||
            `Presensi Anda tercatat terlambat (+${result.lateMinutes} menit), tetapi denda keterlambatan dibebaskan karena pengajuan izin Anda telah disetujui.`
        );
      } else {
        Alert.alert(
          'Presensi Berhasil',
          'Presensi Anda berhasil dicatat tepat waktu.'
        );
      }
    } catch (submitError) {
      setError(submitError.message || 'Presensi tidak dapat disimpan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const disabledReason = useMemo(() => {
    if (!selectedSession) return 'Pilih sesi praktikum terlebih dahulu.';
    if (isMarkedAbsent) return 'Jadwal sesi telah berakhir. Status Anda tercatat TIDAK HADIR.';
    if (isScheduleEnded) return 'Jadwal sesi telah berakhir. Sesi ditutup otomatis dan tidak dapat presensi lagi.';
    if (!isSessionOpen) return 'Sesi belum dibuka atau sudah ditutup.';
    if (!isClassMatched) {
      return `Sesi ini khusus kelas ${sessionClass}, sedangkan kelas akun Anda adalah ${studentClass}.`;
    }
    if (!selectedSession.labId || !lab) return 'Lokasi laboratorium belum dikonfigurasi.';
    if (lab.isActive === false) return 'Laboratorium untuk sesi ini sedang nonaktif.';
    if (isAlreadyAttended) return 'Anda sudah melakukan presensi pada sesi ini.';
    if (!deviceLocation) return 'Perbarui lokasi perangkat sebelum melakukan presensi.';
    if (!isInsideRadius) return 'Perangkat berada di luar radius laboratorium.';
    return '';
  }, [selectedSession, isMarkedAbsent, isScheduleEnded, isSessionOpen, isClassMatched, sessionClass, studentClass, lab, isAlreadyAttended, deviceLocation, isInsideRadius]);

  return (
    <ScreenContainer showHeader={false}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>
          <Ionicons name="arrow-back" size={23} color={tema.textPrimary} />
        </TouchableOpacity>
        <View style={styles.topBarText}>
          <Text style={[styles.pageTitle, { color: tema.textPrimary }]}>Presensi Berbasis Lokasi</Text>
          <Text style={[styles.pageSubtitle, { color: tema.textSecondary }]}>Lakukan presensi saat berada di area laboratorium.</Text>
        </View>
      </View>

      {error ? <Text style={styles.errorBanner}>{error}</Text> : null}

      {isLoadingData ? (
        <ActivityIndicator color={tema.accent} style={styles.loading} />
      ) : visibleSessions.length === 0 ? (
        <View style={[styles.emptyState, { backgroundColor: tema.surface, borderColor: tema.border }]}>
          <Ionicons name="calendar-outline" size={24} color={tema.textMuted} />
          <Text style={[styles.emptyTitle, { color: tema.textPrimary }]}>Belum ada sesi praktikum</Text>
          <Text style={[styles.emptyText, { color: tema.textSecondary }]}>
            Belum ada sesi praktikum yang tersedia. Silakan hubungi Asisten jika sesi belum muncul.
          </Text>
        </View>
      ) : (
        <>
          <Text style={[styles.sectionLabel, { color: tema.textPrimary }]}>Pilih sesi ({visibleSessions.length})</Text>
          <View style={styles.sessionList}>
            {visibleSessions.map((session) => {
              const isSelected = session.id === selectedSessionId;
              return (
                <TouchableOpacity
                  key={session.id}
                  style={[
                    styles.sessionButton,
                    { backgroundColor: tema.surface, borderColor: isSelected ? tema.accent : tema.border },
                  ]}
                  onPress={() => setSelectedSessionId(session.id)}
                >
                  <View style={styles.sessionText}>
                    <Text style={[styles.sessionTitle, { color: tema.textPrimary }]}>{session.namaPraktikum}</Text>
                    <Text style={[styles.sessionMeta, { color: tema.textSecondary }]}>
                      {session.kelas} · {session.ruangLab || 'Lab belum dipilih'}
                      {session.pertemuanKe
                        ? ` · Pertemuan ${session.pertemuanKe}/${session.totalPertemuan || 12} (${session.pertemuanPerMinggu || 2}x/mgg)`
                        : ''}
                    </Text>
                  </View>
                  <Ionicons
                    name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={isSelected ? accentFg : tema.textMuted}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      {selectedSession ? (
        <View style={[styles.infoCard, { backgroundColor: tema.surface, borderColor: tema.border }]}>
          <View style={styles.infoRow}>
            <Text style={[styles.infoKey, { color: tema.textSecondary }]}>Status sesi</Text>
            <BadgeStatus status={selectedSessionStatus} size="sm" />
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoKey, { color: tema.textSecondary }]}>Kelas sesi</Text>
            <Text style={[styles.infoValue, { color: isClassMatched ? tema.textPrimary : '#DC2626' }]}>
              {sessionClass || '-'}
              {!isClassMatched && studentClass ? ` (Kelas Anda: ${studentClass})` : ''}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoKey, { color: tema.textSecondary }]}>Laboratorium</Text>
            <Text style={[styles.infoValue, { color: tema.textPrimary }]}>{lab?.name || 'Belum dikaitkan'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoKey, { color: tema.textSecondary }]}>Jadwal & Pertemuan</Text>
            <Text style={[styles.infoValue, { color: tema.textPrimary }]}>
              {selectedSession.pertemuanKe
                ? `Pertemuan ${selectedSession.pertemuanKe}/${selectedSession.totalPertemuan || 12} (${selectedSession.pertemuanPerMinggu || 2}x/mgg) · `
                : ''}
              {selectedSession.hari || '-'} {selectedSession.jamMulai || '-'}–{selectedSession.jamSelesai || '-'} WIB
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoKey, { color: tema.textSecondary }]}>Status presensi</Text>
            <Text
              style={[
                styles.infoValue,
                {
                  color: isMarkedAbsent
                    ? '#DC2626'
                    : isAlreadyAttended
                      ? '#0E6B47'
                      : tema.textPrimary,
                },
              ]}
            >
              {isMarkedAbsent
                ? 'TIDAK HADIR (Jadwal Selesai)'
                : isAlreadyAttended
                  ? `SUDAH PRESENSI${recordedAttendanceTime ? ` (${recordedAttendanceTime})` : ''}`
                  : 'BELUM PRESENSI'}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoKey, { color: tema.textSecondary }]}>Batas toleransi</Text>
            <Text style={[styles.infoValue, { color: tema.textPrimary }]}>
              {selectedSession.gracePeriodMinutes ?? lab?.gracePeriodMinutes ?? 15} mnt setelah jadwal mulai (tutup otomatis saat selesai)
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoKey, { color: tema.textSecondary }]}>Denda keterlambatan</Text>
            <Text style={[styles.infoValue, { color: '#D97706' }]}>
              Rp {Number(selectedSession.lateFineAmount ?? lab?.lateFineAmount ?? 10000).toLocaleString('id-ID')}
            </Text>
          </View>
        </View>
      ) : null}

      <RadiusStatusCard
        location={deviceLocation}
        distanceMeters={distanceMeters}
        radiusMeters={Number(lab?.radiusMeters) || 0}
        isLoading={isLoadingLocation}
        error={locationError}
        hasConfiguredLabLocation={hasConfiguredLabLocation}
        onRefresh={refreshDeviceLocation}
      />

      {disabledReason ? (
        <Text style={[styles.disabledReason, { color: tema.textSecondary }]}>{disabledReason}</Text>
      ) : null}

      <TouchableOpacity
        style={[
          styles.submitButton,
          { backgroundColor: tema.accent },
          (Boolean(disabledReason) || isSubmitting || isAlreadyAttended) && styles.disabledButton,
        ]}
        onPress={handleSubmitAttendance}
        disabled={Boolean(disabledReason) || isSubmitting || isAlreadyAttended}
      >
        {isSubmitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Ionicons name={isAlreadyAttended ? 'checkmark-done-circle' : 'checkmark-circle-outline'} size={20} color="#FFFFFF" />
        )}
        <Text style={styles.submitText}>
          {isSubmitting ? 'Memvalidasi lokasi...' : isAlreadyAttended ? 'Presensi Telah Tercatat' : 'Konfirmasi Presensi'}
        </Text>
      </TouchableOpacity>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  topBarText: { flex: 1 },
  pageTitle: { fontSize: 18, fontWeight: '800' },
  pageSubtitle: { fontSize: 11, marginTop: 2 },
  sectionLabel: { fontSize: 14, fontWeight: '800' },
  loading: { marginVertical: 30 },
  emptyState: { alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 18, gap: 7 },
  emptyTitle: { fontSize: 14, fontWeight: '800' },
  emptyText: { textAlign: 'center', fontSize: 12, lineHeight: 18 },
  errorBanner: { color: '#991B1B', backgroundColor: '#FEE2E2', borderRadius: 10, padding: 12, fontSize: 12 },
  sessionList: { gap: 8 },
  sessionButton: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 13 },
  sessionText: { flex: 1 },
  sessionTitle: { fontSize: 13, fontWeight: '700' },
  sessionMeta: { fontSize: 11, marginTop: 3 },
  infoCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  infoKey: { fontSize: 12, flexShrink: 0 },
  infoValue: { flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '700', flexWrap: 'wrap' },
  disabledReason: { textAlign: 'center', fontSize: 12, lineHeight: 17 },
  submitButton: { minHeight: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  disabledButton: { opacity: 0.45 },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
