import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { ScreenContainer } from '@/components/ScreenContainer';
import { BadgeStatus } from '@/components/common/BadgeStatus';
import { EmptyState } from '@/components/common/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/AppContext';
import {
  filterSessionsForUser,
  subscribeToSessions,
  syncExpiredSessions,
} from '@/services/firestoreService';
import { resolveEffectiveSessionStatus } from '@/services/fineService';
import { radius, spacing } from '@/theme';
import type { StatusSesi } from '@/types';

type SessionDocument = {
  id: string;
  kodeMataKuliah?: string;
  namaPraktikum?: string;
  topikMateri?: string;
  kelas?: string;
  ruangLab?: string;
  labId?: string;
  hari?: string;
  jamMulai?: string;
  jamSelesai?: string;
  namaAsisten?: string;
  catatanPembuka?: string;
  status?: string;
  statusSesi?: string;
  pertemuanKe?: number;
  mingguKe?: number;
  pertemuanPerMinggu?: number;
  totalPertemuan?: number;
  tanggalPraktikum?: string;
  jadwalSelesaiAt?: unknown;
};

const resolveSessionStatus = (session?: SessionDocument | null, nowMs?: number): StatusSesi =>
  resolveEffectiveSessionStatus(session, nowMs);

type ShortcutProps = {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  active?: boolean;
  isDark: boolean;
  theme: any;
};

function Shortcut({ label, icon, onPress, active = false, isDark, theme }: ShortcutProps): React.JSX.Element {
  return (
    <Pressable
      style={({ pressed }) => {
        const highlighted = pressed || active;
        return [
          styles.shortcut,
          theme.cardShadow,
          {
            backgroundColor: highlighted ? '#0E6B47' : theme.surface,
            borderColor: highlighted ? '#0E6B47' : theme.border,
          },
        ];
      }}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {({ pressed }) => {
        const highlighted = pressed || active;
        const iconContainerBg = highlighted
          ? 'rgba(255, 255, 255, 0.18)'
          : isDark
            ? theme.surfaceRaised
            : '#F3F4F6';
        const iconColor = highlighted
          ? '#FFFFFF'
          : isDark
            ? theme.accentText
            : '#0E6B47';

        return (
          <>
            <View style={styles.shortcutTopRow}>
              <View style={[styles.shortcutIconBox, { backgroundColor: iconContainerBg }]}>
                <Ionicons name={icon} size={19} color={iconColor} />
              </View>
              <Ionicons
                name="chevron-forward"
                size={15}
                color={highlighted ? 'rgba(255, 255, 255, 0.85)' : theme.textMuted}
              />
            </View>
            <Text
              style={[styles.shortcutText, { color: highlighted ? '#FFFFFF' : theme.textPrimary }]}
              numberOfLines={2}
            >
              {label}
            </Text>
          </>
        );
      }}
    </Pressable>
  );
}

export default function DashboardScreen(): React.JSX.Element {
  const router = useRouter();
  const { role, user, userProfile } = useAuth();
  const { tema, modeTema } = useApp();
  const isDark = modeTema === 'dark';
  const [sessions, setSessions] = useState<SessionDocument[]>([]);
  const [selectedSession, setSelectedSession] = useState<SessionDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeShortcut, setActiveShortcut] = useState<{ role: string; key: string } | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      setActiveShortcut(null);
    }, []),
  );

  useEffect(() => subscribeToSessions(
    (items: SessionDocument[]) => {
      setSessions(items);
      setLoading(false);
      setError('');
    },
    (subscriptionError: Error) => {
      setError(subscriptionError.message || 'Sesi praktikum tidak dapat dimuat.');
      setLoading(false);
    },
    { role: role || '', userId: user?.uid || '' },
  ), [role, user?.uid]);

  // Ticker 30 detik & sinkronisasi auto-close sesi yang melewati jadwal selesai
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!sessions.length || !user?.uid) return;
    void syncExpiredSessions(sessions, {
      isAsistenUser: role === 'asisten' || role === 'aslab',
      currentUserProfile: {
        uid: user.uid,
        nama: userProfile?.nama,
        nomorInduk: userProfile?.nomorInduk,
        kelas: userProfile?.kelas,
      },
    });
  }, [sessions, nowTick, role, user?.uid, userProfile?.nama, userProfile?.nomorInduk, userProfile?.kelas]);

  const currentUid = user?.uid || '';
  const currentUserClass = userProfile?.kelas || '';

  const sortedSessions = useMemo(() => {
    // Hanya tampilkan jadwal yang sudah terbagi sesuai akun & peran aktif
    const visible = filterSessionsForUser(sessions, {
      role: role || '',
      uid: currentUid,
      userClass: currentUserClass,
    }) as SessionDocument[];

    return [...visible].sort((first, second) => {
      const rank = (item: SessionDocument): number => {
        const st = resolveSessionStatus(item, nowTick);
        if (st === 'DIBUKA') return 2;
        if (st === 'DITUTUP') return 1;
        return 0;
      };
      return rank(second) - rank(first);
    });
  }, [sessions, nowTick, role, currentUid, currentUserClass]);

  const openAttendance = (sessionId?: string): void => {
    router.push({ pathname: '/presensi-lokasi', params: sessionId ? { sessionId } : {} });
  };

  const activeRoleKey = role || '';
  const isShortcutActive = (key: string): boolean =>
    activeShortcut?.role === activeRoleKey && activeShortcut?.key === key;

  const handleShortcutPress = (key: string, action: () => void): void => {
    setActiveShortcut({ role: activeRoleKey, key });
    action();
  };

  const selectedStatus = resolveSessionStatus(selectedSession, nowTick);

  return (
    <ScreenContainer>
      <View>
        <Text style={[styles.title, { color: tema.textPrimary }]}>Dashboard Praktikum</Text>
        <Text style={[styles.subtitle, { color: tema.textSecondary }]}>
          Menu dan daftar sesi ditampilkan sesuai role aktif akun.
        </Text>
      </View>

      <View style={styles.shortcutGrid}>
        {role === 'aslab' ? (
          <>
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Dashboard Lab"
              icon="grid-outline"
              active={isShortcutActive('dashboard-aslab')}
              onPress={() => handleShortcutPress('dashboard-aslab', () => router.push('/dashboard-aslab'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Kelola Lab"
              icon="business-outline"
              active={isShortcutActive('lokasi-lab')}
              onPress={() => handleShortcutPress('lokasi-lab', () => router.push('/lokasi-lab'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Bulk Insert"
              icon="cloud-upload-outline"
              active={isShortcutActive('bulk-insert')}
              onPress={() => handleShortcutPress('bulk-insert', () => router.push('/bulk-insert'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Transfer Lab"
              icon="swap-horizontal-outline"
              active={isShortcutActive('transfer-lab')}
              onPress={() => handleShortcutPress('transfer-lab', () => router.push('/transfer-lab'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Peta Lab"
              icon="map-outline"
              active={isShortcutActive('peta-lab')}
              onPress={() => handleShortcutPress('peta-lab', () => router.push('/peta-lab'))}
            />
          </>
        ) : role === 'asisten' ? (
          <>
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Kelola Sesi"
              icon="calendar-outline"
              active={isShortcutActive('sesi')}
              onPress={() => handleShortcutPress('sesi', () => router.push('/sesi'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Review Izin"
              icon="document-text-outline"
              active={isShortcutActive('review-izin')}
              onPress={() => handleShortcutPress('review-izin', () => router.push('/review-izin'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Peta Lab"
              icon="map-outline"
              active={isShortcutActive('peta-lab')}
              onPress={() => handleShortcutPress('peta-lab', () => router.push('/peta-lab'))}
            />
          </>
        ) : (
          <>
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Presensi Lokasi"
              icon="locate-outline"
              active={isShortcutActive('presensi-lokasi')}
              onPress={() => handleShortcutPress('presensi-lokasi', () => openAttendance())}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Ajukan Izin"
              icon="document-text-outline"
              active={isShortcutActive('pengajuan-izin')}
              onPress={() => handleShortcutPress('pengajuan-izin', () => router.push('/pengajuan-izin'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Status Izin"
              icon="time-outline"
              active={isShortcutActive('status-izin')}
              onPress={() => handleShortcutPress('status-izin', () => router.push('/status-izin'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Peta Lab"
              icon="map-outline"
              active={isShortcutActive('peta-lab')}
              onPress={() => handleShortcutPress('peta-lab', () => router.push('/peta-lab'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Tagihan Denda"
              icon="receipt-outline"
              active={isShortcutActive('tagihan-denda')}
              onPress={() => handleShortcutPress('tagihan-denda', () => router.push('/tagihan-denda'))}
            />
            <Shortcut
              theme={tema}
              isDark={isDark}
              label="Riwayat Pembayaran"
              icon="wallet-outline"
              active={isShortcutActive('riwayat-pembayaran')}
              onPress={() => handleShortcutPress('riwayat-pembayaran', () => router.push('/riwayat-pembayaran'))}
            />
          </>
        )}
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>Jadwal & Sesi Praktikum</Text>
        <Text style={[styles.sectionHint, { color: tema.textMuted }]}>Ketuk untuk detail</Text>
      </View>

      {loading ? <ActivityIndicator color={tema.accent} style={styles.loading} /> : null}
      {error ? (
        <Text
          style={[
            styles.error,
            {
              color: isDark ? '#FCA5A5' : '#991B1B',
              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2',
            },
          ]}
        >
          {error}
        </Text>
      ) : null}
      {!loading && !error && sortedSessions.length === 0 ? (
        <EmptyState
          iconName="calendar-outline"
          title="Belum Ada Sesi Praktikum"
          description="Aslab perlu menyiapkan laboratorium terlebih dahulu, lalu Asprak membuat sesi yang terhubung ke laboratorium tersebut."
        />
      ) : null}

      {sortedSessions.map((session) => {
        const sessionStatus = resolveSessionStatus(session, nowTick);
        const isOpen = sessionStatus === 'DIBUKA';
        const hasLab = Boolean(session.labId);

        return (
          <TouchableOpacity
            key={session.id}
            style={[
              styles.sessionCard,
              tema.cardShadow,
              {
                backgroundColor: tema.surface,
                borderColor: isOpen ? '#0E6B47' : tema.border,
              },
            ]}
            onPress={() => setSelectedSession(session)}
            accessibilityRole="button"
            accessibilityLabel={`Detail sesi ${session.namaPraktikum || 'Praktikum'}`}
          >
            <View style={styles.sessionHeader}>
              <View style={styles.sessionTitleBlock}>
                {session.kodeMataKuliah ? (
                  <Text
                    style={[
                      styles.sessionCode,
                      { color: isDark ? tema.accentText : '#0E6B47' },
                    ]}
                  >
                    {session.kodeMataKuliah}
                  </Text>
                ) : null}
                <Text style={[styles.sessionName, { color: tema.textPrimary }]}>
                  {session.namaPraktikum || 'Praktikum'}
                </Text>
                <Text style={[styles.sessionTopic, { color: tema.textSecondary }]}>
                  {session.topikMateri || 'Materi belum diisi'}
                </Text>
              </View>
              <BadgeStatus status={sessionStatus} size="sm" />
            </View>

            <View
              style={[
                styles.metaGroup,
                { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle },
              ]}
            >
              <View style={styles.metaRow}>
                <Ionicons name="time-outline" size={14} color={tema.textMuted} />
                <Text style={[styles.meta, { color: tema.textSecondary }]}>
                  {session.kelas || '-'} · {session.hari || '-'} · {session.jamMulai || '-'}–{session.jamSelesai || '-'}
                  {session.pertemuanKe
                    ? ` · P${session.pertemuanKe}/${session.totalPertemuan || 12} (${session.pertemuanPerMinggu || 2}x/mgg)`
                    : ''}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={14} color={hasLab ? tema.textMuted : '#DC2626'} />
                <Text style={[styles.meta, { color: hasLab ? tema.textSecondary : '#DC2626' }]}>
                  {hasLab ? session.ruangLab || 'Laboratorium terhubung' : 'Laboratorium belum dikonfigurasi'}
                </Text>
              </View>
              {session.namaAsisten ? (
                <View style={styles.metaRow}>
                  <Ionicons name="person-outline" size={14} color={tema.textMuted} />
                  <Text style={[styles.meta, { color: tema.textSecondary }]}>
                    Asisten: {session.namaAsisten}
                  </Text>
                </View>
              ) : null}
            </View>
          </TouchableOpacity>
        );
      })}

      {/* Modal Detail Sesi Praktikum */}
      <Modal
        visible={selectedSession !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedSession(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSelectedSession(null)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: tema.surface, borderColor: tema.border }]}
            onPress={() => undefined}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: tema.textPrimary }]}>Detail Sesi Praktikum</Text>
              <TouchableOpacity
                onPress={() => setSelectedSession(null)}
                accessibilityRole="button"
                accessibilityLabel="Tutup detail sesi"
              >
                <Ionicons name="close" size={20} color={tema.textMuted} />
              </TouchableOpacity>
            </View>

            {selectedSession ? (
              <View style={styles.modalBody}>
                <View style={styles.modalTopBadgeRow}>
                  <Text style={[styles.modalCourseName, { color: tema.textPrimary }]}>
                    {selectedSession.namaPraktikum || 'Praktikum'}
                  </Text>
                  <BadgeStatus status={selectedStatus} />
                </View>

                <View style={[styles.detailList, { backgroundColor: tema.surfaceRaised, borderColor: tema.border }]}>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Topik</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {selectedSession.topikMateri || '-'}
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Kelas</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {selectedSession.kelas || '-'}
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Waktu</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {selectedSession.hari || '-'}, {selectedSession.jamMulai || '-'}–{selectedSession.jamSelesai || '-'}
                    </Text>
                  </View>
                  {selectedSession.tanggalPraktikum ? (
                    <View style={styles.detailRow}>
                      <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Tanggal</Text>
                      <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                        {selectedSession.tanggalPraktikum}
                      </Text>
                    </View>
                  ) : null}
                  {selectedSession.pertemuanKe ? (
                    <View style={styles.detailRow}>
                      <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Pertemuan</Text>
                      <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                        Pertemuan {selectedSession.pertemuanKe}/{selectedSession.totalPertemuan || 12} ({selectedSession.pertemuanPerMinggu || 2}x/mgg)
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Laboratorium</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {selectedSession.ruangLab || 'Belum dikonfigurasi'}
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Asisten</Text>
                    <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                      {selectedSession.namaAsisten || '-'}
                    </Text>
                  </View>
                  {selectedSession.catatanPembuka ? (
                    <View style={styles.detailRow}>
                      <Text style={[styles.detailLabel, { color: tema.textSecondary }]}>Catatan</Text>
                      <Text style={[styles.detailValue, { color: tema.textPrimary }]}>
                        {selectedSession.catatanPembuka}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.modalActions}>
                  {role === 'praktikan' && selectedStatus === 'DIBUKA' ? (
                    <TouchableOpacity
                      style={[styles.modalPrimaryBtn, { backgroundColor: tema.accent }]}
                      onPress={() => {
                        const targetId = selectedSession.id;
                        setSelectedSession(null);
                        openAttendance(targetId);
                      }}
                    >
                      <Ionicons name="locate-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.modalPrimaryBtnText}>Lakukan Presensi</Text>
                    </TouchableOpacity>
                  ) : role === 'asisten' ? (
                    <TouchableOpacity
                      style={[styles.modalPrimaryBtn, { backgroundColor: tema.accent }]}
                      onPress={() => {
                        setSelectedSession(null);
                        router.push('/sesi');
                      }}
                    >
                      <Ionicons name="calendar-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.modalPrimaryBtnText}>Kelola Sesi</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={[styles.modalCloseBtn, { borderColor: tema.border }]}
                    onPress={() => setSelectedSession(null)}
                  >
                    <Text style={[styles.modalCloseBtnText, { color: tema.textPrimary }]}>Tutup</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 13, lineHeight: 18, marginTop: 3 },
  shortcutGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  shortcut: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 102,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  shortcutTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shortcutIconBox: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  shortcutText: { fontSize: 14, fontWeight: '700' },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.xs },
  sectionTitle: { fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  sectionHint: { fontSize: 12, fontWeight: '600' },
  loading: { marginVertical: spacing.xl },
  error: { borderRadius: radius.md, padding: spacing.md, fontSize: 12 },
  sessionCard: { borderWidth: 1, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  sessionHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  sessionTitleBlock: { flex: 1 },
  sessionCode: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5, marginBottom: 3, textTransform: 'uppercase' },
  sessionName: { fontSize: 16, fontWeight: '700' },
  sessionTopic: { fontSize: 13, marginTop: 2 },
  metaGroup: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  meta: { fontSize: 12, lineHeight: 17, flex: 1 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: spacing.lg },
  modalCard: { borderWidth: 1, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  modalBody: { gap: spacing.md },
  modalTopBadgeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  modalCourseName: { fontSize: 15, fontWeight: '800', flex: 1 },
  detailList: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 8 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md },
  detailLabel: { fontSize: 12, fontWeight: '600' },
  detailValue: { fontSize: 12, fontWeight: '700', flex: 1, textAlign: 'right' },
  modalActions: { gap: spacing.sm },
  modalPrimaryBtn: { minHeight: 44, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  modalPrimaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  modalCloseBtn: { minHeight: 42, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  modalCloseBtnText: { fontSize: 13, fontWeight: '700' },
});
