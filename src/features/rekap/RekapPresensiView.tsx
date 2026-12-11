import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AttendanceRecapCard } from '@/components/asisten/AttendanceRecapCard';
import { BadgeStatus } from '@/components/common/BadgeStatus';
import { EmptyState } from '@/components/common/EmptyState';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import {
  filterSessionsForUser,
  subscribeToSessionAttendances,
  subscribeToSessions,
} from '@/services/firestoreService';
import { resolveEffectiveSessionStatus } from '@/services/fineService';
import { radius, spacing } from '@/theme';
import type { StatusSesi } from '@/types';

const FirestoreAttendanceRecap = AttendanceRecapCard as React.ComponentType<any>;

type FirestoreSession = {
  id: string;
  namaPraktikum?: string;
  topikMateri?: string;
  kelas?: string;
  ruangLab?: string;
  hari?: string;
  jamMulai?: string;
  jamSelesai?: string;
  status?: string;
  statusSesi?: string;
  pertemuanKe?: number;
  mingguKe?: number;
  pertemuanPerMinggu?: number;
  totalPertemuan?: number;
  tanggalPraktikum?: string;
  jadwalSelesaiAt?: unknown;
};

type PunctualityFilter = 'ALL' | 'ON_TIME' | 'LATE' | 'ABSENT';

const isAbsentRecord = (item: any) =>
  item?.statusKehadiran === 'TIDAK_HADIR' || item?.attendancePunctuality === 'ABSENT';

const resolveSessionStatus = (session?: FirestoreSession | null): StatusSesi =>
  resolveEffectiveSessionStatus(session);

export const RekapPresensiView: React.FC = () => {
  const { tema, modeTema } = useApp();
  const accentFg = modeTema === 'dark' ? tema.accentText : tema.accent;
  const { role, user, userProfile } = useAuth();
  const currentUid = user?.uid || '';
  const currentUserClass = userProfile?.kelas || '';
  const [sessions, setSessions] = useState<FirestoreSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [attendances, setAttendances] = useState<any[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingAttendances, setLoadingAttendances] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [punctualityFilter, setPunctualityFilter] = useState<PunctualityFilter>('ALL');
  const [selectedAttendance, setSelectedAttendance] = useState<any | null>(null);

  useEffect(() => subscribeToSessions(
    (nextSessions: FirestoreSession[]) => {
      // Hanya tampilkan jadwal yang sudah terbagi sesuai akun & peran aktif
      const scopedSessions = filterSessionsForUser(nextSessions, {
        role: role || '',
        uid: currentUid,
        userClass: currentUserClass,
      }) as FirestoreSession[];
      setSessions(scopedSessions);
      setSelectedSessionId((currentId) => {
        if (currentId && scopedSessions.some((session) => session.id === currentId)) {
          return currentId;
        }
        const openSession = scopedSessions.find(
          (session) => resolveSessionStatus(session) === 'DIBUKA',
        );
        return openSession?.id || scopedSessions[0]?.id || '';
      });
      setLoadingSessions(false);
      setErrorMessage('');
    },
    () => {
      setLoadingSessions(false);
      setErrorMessage('Daftar sesi praktikum tidak dapat dimuat.');
    },
    { role: role || '', userId: currentUid },
  ), [role, currentUid, currentUserClass]);

  useEffect(() => {
    if (!selectedSessionId) return undefined;

    return subscribeToSessionAttendances(
      selectedSessionId,
      (nextAttendances: any[]) => {
        setAttendances(nextAttendances);
        setLoadingAttendances(false);
        setErrorMessage('');
      },
      () => {
        setLoadingAttendances(false);
        setErrorMessage('Data rekap kehadiran tidak dapat dimuat.');
      },
    );
  }, [selectedSessionId]);

  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === selectedSessionId) || null,
    [selectedSessionId, sessions],
  );

  const filteredAttendances = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attendances.filter((item) => {
      const isAbsent = isAbsentRecord(item);
      const isLate = !isAbsent && Boolean(item.isLate);
      const matchPunctuality =
        punctualityFilter === 'ALL' ||
        (punctualityFilter === 'ABSENT' && isAbsent) ||
        (punctualityFilter === 'LATE' && isLate) ||
        (punctualityFilter === 'ON_TIME' && !isAbsent && !isLate);

      const matchQuery =
        q.length === 0 ||
        String(item.studentName || '').toLowerCase().includes(q) ||
        String(item.studentNim || '').toLowerCase().includes(q);

      return matchPunctuality && matchQuery;
    });
  }, [attendances, punctualityFilter, searchQuery]);

  if (loadingSessions) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={tema.accent} />
        <Text style={[styles.stateText, { color: tema.textSecondary }]}>
          Memuat daftar sesi praktikum...
        </Text>
      </View>
    );
  }

  if (sessions.length === 0) {
    return (
      <EmptyState
        iconName="calendar-outline"
        title="Belum Ada Sesi Praktikum"
        description="Buat sesi melalui menu Kelola Sesi. Rekap kehadiran akan diperbarui secara real-time setelah praktikan melakukan presensi."
      />
    );
  }

  return (
    <View style={styles.container}>
      <View>
        <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>
          Rekapitulasi Kehadiran
        </Text>
        <Text style={[styles.stateText, { color: tema.textSecondary }]}>
          Pilih sesi praktikum untuk memantau daftar praktikan dan waktu kehadirannya secara real-time.
        </Text>
      </View>

      <View style={styles.sessionList}>
        {sessions.map((session) => {
          const isSelected = session.id === selectedSessionId;
          const sessionStatus = resolveSessionStatus(session);
          return (
            <TouchableOpacity
              key={session.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                if (session.id === selectedSessionId) return;
                setLoadingAttendances(true);
                setSelectedSessionId(session.id);
              }}
              style={[
                styles.sessionButton,
                {
                  backgroundColor: isSelected ? tema.accentSurface : tema.surface,
                  borderColor: isSelected ? tema.accent : tema.border,
                },
              ]}
            >
              <View style={styles.sessionButtonHeader}>
                <Text
                  style={[
                    styles.sessionName,
                    { color: isSelected ? tema.accentText : tema.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {session.namaPraktikum || 'Sesi Praktikum'}
                </Text>
                <BadgeStatus status={sessionStatus} size="sm" />
              </View>
              <Text style={[styles.sessionMeta, { color: tema.textSecondary }]}>
                {session.kelas || '-'} · {session.ruangLab || 'Lab belum dipilih'}
                {session.pertemuanKe
                  ? ` · Pertemuan ${session.pertemuanKe}/${session.totalPertemuan || 12} (${session.pertemuanPerMinggu || 2}x/mgg)`
                  : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Form Pencarian & Filter Ketepatan Waktu */}
      <View style={[styles.searchBox, { backgroundColor: tema.surface, borderColor: tema.border }]}>
        <Ionicons name="search-outline" size={16} color={tema.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: tema.textPrimary }]}
          placeholder="Cari nama atau NIM praktikan..."
          placeholderTextColor={tema.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 ? (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={17} color={tema.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { key: 'ALL', label: `Semua (${attendances.length})` },
            {
              key: 'ON_TIME',
              label: `Tepat (${attendances.filter((a) => !isAbsentRecord(a) && !a.isLate).length})`,
            },
            {
              key: 'LATE',
              label: `Terlambat (${attendances.filter((a) => !isAbsentRecord(a) && Boolean(a.isLate)).length})`,
            },
            {
              key: 'ABSENT',
              label: `Tidak Hadir (${attendances.filter(isAbsentRecord).length})`,
            },
          ] as { key: PunctualityFilter; label: string }[]
        ).map((option) => {
          const active = punctualityFilter === option.key;
          return (
            <TouchableOpacity
              key={option.key}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? tema.accent : tema.surface,
                  borderColor: active ? tema.accent : tema.border,
                },
              ]}
              onPress={() => setPunctualityFilter(option.key)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: active ? '#FFFFFF' : tema.textSecondary },
                ]}
              >
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

      <FirestoreAttendanceRecap
        session={selectedSession}
        attendances={filteredAttendances}
        allAttendances={attendances}
        loading={loadingAttendances}
        onSelectAttendance={(item: any) => setSelectedAttendance(item)}
      />

      {/* Modal Detail Kehadiran Praktikan */}
      <Modal
        visible={selectedAttendance !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedAttendance(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSelectedAttendance(null)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: tema.surface, borderColor: tema.border }]}
            onPress={() => undefined}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: tema.textPrimary }]}>
                Detail Presensi Praktikan
              </Text>
              <TouchableOpacity onPress={() => setSelectedAttendance(null)}>
                <Ionicons name="close" size={20} color={tema.textMuted} />
              </TouchableOpacity>
            </View>

            {selectedAttendance ? (
              <View style={[styles.detailList, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Nama</Text>
                  <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                    {selectedAttendance.studentName || '-'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>NIM</Text>
                  <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                    {selectedAttendance.studentNim || '-'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Kelas</Text>
                  <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                    {selectedAttendance.studentClass || '-'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Waktu Presensi</Text>
                  <Text style={[styles.detailValue, { color: accentFg }]}>
                    {selectedAttendance.waktuPresensi || '-'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Status Kehadiran</Text>
                  <Text
                    style={[
                      styles.detailValue,
                      {
                        color: isAbsentRecord(selectedAttendance)
                          ? '#DC2626'
                          : selectedAttendance.isLate
                            ? '#D97706'
                            : tema.statusHadir,
                      },
                    ]}
                  >
                    {isAbsentRecord(selectedAttendance)
                      ? 'Tidak Hadir (Sesi Selesai)'
                      : selectedAttendance.isLate
                        ? `Terlambat (+${selectedAttendance.lateMinutes || 1} menit)`
                        : 'Tepat Waktu'}
                  </Text>
                </View>
                {typeof selectedAttendance.distanceMeters === 'number' ? (
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Jarak GPS</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {Math.round(selectedAttendance.distanceMeters)} meter
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.modalCloseBtn, { backgroundColor: tema.accent }]}
              onPress={() => setSelectedAttendance(null)}
            >
              <Text style={styles.modalCloseBtnText}>Tutup</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  centerState: { alignItems: 'center', gap: spacing.sm, paddingVertical: 48 },
  stateText: { fontSize: 13, lineHeight: 19 },
  sectionTitle: { fontSize: 18, fontWeight: '800', marginBottom: 3 },
  sessionList: { gap: spacing.sm },
  sessionButton: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  sessionButtonHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sessionName: { fontSize: 14, fontWeight: '700', flex: 1 },
  sessionMeta: { fontSize: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    gap: spacing.sm,
  },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 2 },
  filterRow: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  filterChip: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  filterChipText: { fontSize: 11, fontWeight: '700' },
  errorText: { color: '#DC2626', fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: spacing.lg },
  modalCard: { borderWidth: 1, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  detailList: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 8 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
  detailLabel: { fontSize: 12, fontWeight: '600' },
  detailValue: { fontSize: 12, fontWeight: '700', flex: 1, textAlign: 'right' },
  modalCloseBtn: { minHeight: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  modalCloseBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
