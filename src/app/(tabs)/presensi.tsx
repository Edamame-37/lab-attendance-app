import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { ScreenContainer } from '@/components/ScreenContainer';
import { EmptyState } from '@/components/common/EmptyState';
import { db } from '@/config/firebase';
import { useApp } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { radius, spacing } from '@/theme';

type StudentAttendanceItem = {
  id: string;
  sessionId?: string;
  namaPraktikum?: string;
  topikMateri?: string;
  studentClass?: string;
  statusKehadiran?: string;
  attendancePunctuality?: string;
  recordedBy?: string;
  waktuPresensi?: string;
  tanggal?: string;
  timestamp?: unknown;
  catatan?: string;
  isLate?: boolean;
  lateMinutes?: number;
  distanceMeters?: number;
};

const isAbsentRecord = (item?: StudentAttendanceItem | null): boolean =>
  Boolean(
    item &&
      (item.statusKehadiran === 'TIDAK_HADIR' ||
        item.attendancePunctuality === 'ABSENT'),
  );

const getRecordTimestampMillis = (value: unknown): number => {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'object') {
    const candidate = value as { toMillis?: () => number; seconds?: number };
    if (typeof candidate.toMillis === 'function') return candidate.toMillis();
    if (typeof candidate.seconds === 'number') return candidate.seconds * 1000;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const ACTIONS = [
  {
    label: 'Presensi Berbasis Lokasi',
    description: 'Validasi sesi, identitas, akurasi GPS, radius laboratorium, dan duplikasi.',
    icon: 'locate-outline' as const,
    route: '/presensi-lokasi' as const,
  },
  {
    label: 'Ajukan Izin',
    description: 'Kirim alasan izin untuk sesi yang sedang dibuka.',
    icon: 'document-text-outline' as const,
    route: '/pengajuan-izin' as const,
  },
  {
    label: 'Status Pengajuan Izin',
    description: 'Pantau keputusan izin dari asisten secara real-time.',
    icon: 'time-outline' as const,
    route: '/status-izin' as const,
  },
];

export default function AttendanceTab(): React.JSX.Element {
  const router = useRouter();
  const { tema, modeTema } = useApp();
  const isDark = modeTema === 'dark';
  const { user } = useAuth();
  const [history, setHistory] = useState<StudentAttendanceItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string>('');
  const [selectedRecord, setSelectedRecord] = useState<StudentAttendanceItem | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setActiveAction(null);
    }, []),
  );

  useEffect(() => {
    if (!user?.uid) return undefined;

    const q = query(
      collection(db, 'attendances'),
      where('studentId', '==', user.uid),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: StudentAttendanceItem[] = snapshot.docs
          .map((docSnap) => ({
            id: docSnap.id,
            ...(docSnap.data() as Omit<StudentAttendanceItem, 'id'>),
          }))
          .sort((a, b) => {
            const tsDiff = getRecordTimestampMillis(b.timestamp) - getRecordTimestampMillis(a.timestamp);
            if (tsDiff !== 0) return tsDiff;
            const dateDiff = (b.tanggal || '').localeCompare(a.tanggal || '');
            if (dateDiff !== 0) return dateDiff;
            return (b.waktuPresensi || '').localeCompare(a.waktuPresensi || '');
          });
        setHistory(items);
        setLoadingHistory(false);
        setHistoryError('');
      },
      (err) => {
        setHistoryError(err.message || 'Catatan kehadiran tidak dapat dimuat.');
        setLoadingHistory(false);
      },
    );

    return unsubscribe;
  }, [user?.uid]);

  const visibleHistory = user?.uid ? history : [];
  const isLoading = Boolean(user?.uid) && loadingHistory;

  return (
    <ScreenContainer>
      <View>
        <Text style={[styles.title, { color: tema.textPrimary }]}>Presensi Praktikum</Text>
        <Text style={[styles.subtitle, { color: tema.textSecondary }]}>
          Lakukan presensi kehadiran, kelola izin, dan pantau catatan kehadiran pribadi Anda.
        </Text>
      </View>

      {ACTIONS.map((action) => (
        <Pressable
          key={action.route}
          style={({ pressed }) => {
            const highlighted = pressed || activeAction === action.route;
            return [
              styles.actionCard,
              tema.cardShadow,
              {
                backgroundColor: highlighted ? '#0E6B47' : tema.surface,
                borderColor: highlighted ? '#0E6B47' : tema.border,
              },
            ];
          }}
          onPress={() => {
            setActiveAction(action.route);
            router.push(action.route);
          }}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityHint={action.description}
        >
          {({ pressed }) => {
            const highlighted = pressed || activeAction === action.route;
            const iconBoxBg = highlighted
              ? 'rgba(255, 255, 255, 0.18)'
              : isDark
                ? tema.surfaceRaised
                : '#F3F4F6';
            const iconColor = highlighted
              ? '#FFFFFF'
              : isDark
                ? tema.accentText
                : '#0E6B47';

            return (
              <>
                <View style={[styles.actionIconBox, { backgroundColor: iconBoxBg }]}>
                  <Ionicons name={action.icon} size={20} color={iconColor} />
                </View>
                <View style={styles.actionText}>
                  <Text style={[styles.actionTitle, { color: highlighted ? '#FFFFFF' : tema.textPrimary }]}>
                    {action.label}
                  </Text>
                  <Text style={[styles.actionDescription, { color: highlighted ? '#E6F2ED' : tema.textSecondary }]}>
                    {action.description}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={highlighted ? '#FFFFFF' : tema.textMuted} />
              </>
            );
          }}
        </Pressable>
      ))}

      {/* Catatan Kehadiran Pribadi Praktikan (Kebutuhan Sprint 1) */}
      <View style={styles.historyHeaderRow}>
        <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>
          Catatan Kehadiran Saya ({visibleHistory.length})
        </Text>
        {visibleHistory.length > 0 ? (
          <Text style={[styles.sectionHint, { color: tema.textMuted }]}>Ketuk untuk detail</Text>
        ) : null}
      </View>

      {isLoading ? <ActivityIndicator color={tema.accent} style={styles.loading} /> : null}
      {historyError ? (
        <Text
          style={[
            styles.errorText,
            {
              color: isDark ? '#FCA5A5' : '#991B1B',
              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2',
            },
          ]}
        >
          {historyError}
        </Text>
      ) : null}

      {!isLoading && !historyError && visibleHistory.length === 0 ? (
        <EmptyState
          iconName="clipboard-outline"
          title="Belum Ada Catatan Kehadiran"
          description="Riwayat presensi Anda akan muncul secara otomatis di sini setelah Anda melakukan presensi pada sesi yang dibuka."
          actionText="Buka Presensi Lokasi"
          actionIconName="locate-outline"
          onActionPress={() => router.push('/presensi-lokasi')}
        />
      ) : null}

      {!isLoading && visibleHistory.map((item) => {
        const isAbsent = isAbsentRecord(item);
        const isLate = !isAbsent && Boolean(item.isLate);
        const pillBg = isAbsent
          ? (isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2')
          : isLate
            ? (isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7')
            : tema.statusHadirSurface;
        const pillBorder = isAbsent
          ? (isDark ? 'rgba(248, 113, 113, 0.4)' : '#FECACA')
          : isLate
            ? (isDark ? 'rgba(251, 191, 36, 0.4)' : '#F59E0B')
            : tema.statusHadirBorder;
        const pillTextColor = isAbsent
          ? (isDark ? '#F87171' : '#B91C1C')
          : isLate
            ? (isDark ? '#FBBF24' : '#B45309')
            : tema.statusHadir;
        const pillLabel = isAbsent
          ? 'TIDAK HADIR'
          : isLate
            ? `TERLAMBAT (+${item.lateMinutes || 1}m)`
            : 'TEPAT WAKTU';

        return (
          <TouchableOpacity
            key={item.id}
            style={[styles.historyCard, { backgroundColor: tema.surface, borderColor: tema.border }]}
            onPress={() => setSelectedRecord(item)}
            accessibilityRole="button"
          >
            <View style={styles.historyTopRow}>
              <View style={styles.historyTitleCol}>
                <Text style={[styles.historyTitle, { color: tema.textPrimary }]} numberOfLines={1}>
                  {item.namaPraktikum || 'Praktikum'}
                </Text>
                <Text style={[styles.historyMeta, { color: tema.textSecondary }]}>
                  {item.studentClass || '-'} · {item.tanggal || '-'}
                </Text>
              </View>
              <View
                style={[
                  styles.punctualityPill,
                  {
                    backgroundColor: pillBg,
                    borderColor: pillBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.punctualityText,
                    { color: pillTextColor },
                  ]}
                >
                  {pillLabel}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.historyFooter,
                { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle },
              ]}
            >
              <View style={styles.timeBadge}>
                <Ionicons
                  name={isAbsent ? 'close-circle-outline' : 'time-outline'}
                  size={13}
                  color={isAbsent ? (isDark ? '#F87171' : '#DC2626') : tema.textMuted}
                />
                <Text style={[styles.timeText, { color: tema.textSecondary }]}>
                  {item.waktuPresensi || (isAbsent ? 'Tidak Hadir' : '-')}
                </Text>
              </View>
              <Text
                style={[
                  styles.statusTag,
                  {
                    color: isAbsent
                      ? (isDark ? '#F87171' : '#DC2626')
                      : (isDark ? tema.accentText : tema.statusHadir),
                  },
                ]}
              >
                {isAbsent ? 'TIDAK HADIR' : (item.statusKehadiran || 'HADIR')}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}

      {/* Modal Detail Catatan Kehadiran */}
      <Modal
        visible={selectedRecord !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedRecord(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSelectedRecord(null)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: tema.surface, borderColor: tema.border }]}
            onPress={() => undefined}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: tema.textPrimary }]}>Detail Catatan Kehadiran</Text>
              <TouchableOpacity onPress={() => setSelectedRecord(null)}>
                <Ionicons name="close" size={20} color={tema.textMuted} />
              </TouchableOpacity>
            </View>

            {selectedRecord ? (
              <View style={[styles.detailList, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Praktikum</Text>
                  <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                    {selectedRecord.namaPraktikum || '-'}
                  </Text>
                </View>
                {selectedRecord.topikMateri ? (
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Topik</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {selectedRecord.topikMateri}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Tanggal</Text>
                  <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                    {selectedRecord.tanggal || '-'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Waktu Presensi</Text>
                  <Text style={[styles.detailValue, { color: isDark ? tema.accentText : tema.accent }]}>
                    {selectedRecord.waktuPresensi || '-'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Status</Text>
                  <Text
                    style={[
                      styles.detailValue,
                      {
                        color: isAbsentRecord(selectedRecord)
                          ? (isDark ? '#F87171' : '#DC2626')
                          : selectedRecord.isLate
                            ? (isDark ? '#FBBF24' : '#D97706')
                            : (isDark ? tema.accentText : tema.statusHadir),
                      },
                    ]}
                  >
                    {isAbsentRecord(selectedRecord)
                      ? 'Tidak Hadir (Sesi Selesai)'
                      : `${selectedRecord.statusKehadiran || 'HADIR'} (${
                        selectedRecord.isLate
                          ? `Terlambat +${selectedRecord.lateMinutes || 1} menit`
                          : 'Tepat Waktu'
                      })`}
                  </Text>
                </View>
                {selectedRecord.catatan ? (
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Catatan</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {selectedRecord.catatan}
                    </Text>
                  </View>
                ) : null}
                {typeof selectedRecord.distanceMeters === 'number' ? (
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Jarak ke Lab</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {Math.round(selectedRecord.distanceMeters)} meter
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.modalCloseBtn, { backgroundColor: tema.accent }]}
              onPress={() => setSelectedRecord(null)}
            >
              <Text style={styles.modalCloseBtnText}>Tutup</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 13, lineHeight: 18, marginTop: 3 },
  actionCard: { minHeight: 88, borderRadius: radius.xl, borderWidth: 1, padding: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actionIconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionText: { flex: 1 },
  actionTitle: { fontSize: 15, fontWeight: '700' },
  actionDescription: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  historyHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.xs },
  sectionTitle: { fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  sectionHint: { fontSize: 12, fontWeight: '600' },
  loading: { marginVertical: spacing.lg },
  errorText: { borderRadius: radius.md, padding: spacing.md, fontSize: 12 },
  historyCard: { borderWidth: 1, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  historyTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  historyTitleCol: { flex: 1 },
  historyTitle: { fontSize: 15, fontWeight: '700' },
  historyMeta: { fontSize: 12, marginTop: 2 },
  punctualityPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, borderWidth: 1 },
  punctualityText: { fontSize: 10, fontWeight: '700' },
  historyFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  timeBadge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  timeText: { fontSize: 12, fontWeight: '600' },
  statusTag: { fontSize: 11, fontWeight: '800' },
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
