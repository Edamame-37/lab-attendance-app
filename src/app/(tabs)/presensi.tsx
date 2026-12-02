import React, { useEffect, useState } from 'react';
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
import { useRouter } from 'expo-router';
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
  waktuPresensi?: string;
  tanggal?: string;
  catatan?: string;
  isLate?: boolean;
  lateMinutes?: number;
  distanceMeters?: number;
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
  const { tema } = useApp();
  const { user } = useAuth();
  const [history, setHistory] = useState<StudentAttendanceItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string>('');
  const [selectedRecord, setSelectedRecord] = useState<StudentAttendanceItem | null>(null);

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

      {ACTIONS.map((action, index) => (
        <TouchableOpacity
          key={action.route}
          style={[
            styles.actionCard,
            {
              backgroundColor: index === 0 ? tema.accent : tema.surface,
              borderColor: index === 0 ? tema.accent : tema.border,
            },
          ]}
          onPress={() => router.push(action.route)}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityHint={action.description}
        >
          <Ionicons name={action.icon} size={24} color={index === 0 ? '#FFFFFF' : tema.accent} />
          <View style={styles.actionText}>
            <Text style={[styles.actionTitle, { color: index === 0 ? '#FFFFFF' : tema.textPrimary }]}>
              {action.label}
            </Text>
            <Text style={[styles.actionDescription, { color: index === 0 ? '#E5F4EF' : tema.textSecondary }]}>
              {action.description}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={index === 0 ? '#FFFFFF' : tema.textMuted} />
        </TouchableOpacity>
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
      {historyError ? <Text style={styles.errorText}>{historyError}</Text> : null}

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
        const isLate = Boolean(item.isLate);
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
                    backgroundColor: isLate ? '#FEF3C7' : tema.statusHadirSurface,
                    borderColor: isLate ? '#F59E0B' : tema.statusHadirBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.punctualityText,
                    { color: isLate ? '#B45309' : tema.statusHadir },
                  ]}
                >
                  {isLate ? `TERLAMBAT (+${item.lateMinutes || 1}m)` : 'TEPAT WAKTU'}
                </Text>
              </View>
            </View>

            <View style={styles.historyFooter}>
              <View style={styles.timeBadge}>
                <Ionicons name="time-outline" size={13} color={tema.textMuted} />
                <Text style={[styles.timeText, { color: tema.textSecondary }]}>
                  {item.waktuPresensi || '-'}
                </Text>
              </View>
              <Text style={[styles.statusTag, { color: tema.statusHadir }]}>
                {item.statusKehadiran || 'HADIR'}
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
                  <Text style={[styles.detailValue, { color: tema.accent }]}>
                    {selectedRecord.waktuPresensi || '-'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Status</Text>
                  <Text style={[styles.detailValue, { color: tema.statusHadir }]}>
                    {selectedRecord.statusKehadiran || 'HADIR'} (
                    {selectedRecord.isLate ? `Terlambat +${selectedRecord.lateMinutes || 1} menit` : 'Tepat Waktu'})
                  </Text>
                </View>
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
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 12, lineHeight: 18, marginTop: 3 },
  actionCard: { minHeight: 92, borderRadius: radius.lg, borderWidth: 1, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actionText: { flex: 1 },
  actionTitle: { fontSize: 14, fontWeight: '800' },
  actionDescription: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  historyHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  sectionHint: { fontSize: 11, fontWeight: '600' },
  loading: { marginVertical: spacing.lg },
  errorText: { color: '#991B1B', backgroundColor: '#FEE2E2', borderRadius: radius.md, padding: spacing.md, fontSize: 12 },
  historyCard: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: 8 },
  historyTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  historyTitleCol: { flex: 1 },
  historyTitle: { fontSize: 14, fontWeight: '700' },
  historyMeta: { fontSize: 11, marginTop: 2 },
  punctualityPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  punctualityText: { fontSize: 10, fontWeight: '700' },
  historyFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
