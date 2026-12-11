/**
 * @file src/screens/aslab/AslabDashboardScreen.js
 * @description Layar Dashboard Keberlangsungan Laboratorium dan Keuangan Denda
 * untuk peran Asisten Laboratorium (Aslab) (SRS-FT-19).
 *
 * Menampilkan 6 blok informasi wajib dari spesifikasi Sprint 4:
 * 1. KPI Jumlah Laboratorium & Jumlah Praktikan.
 * 2. Status Kegiatan Praktikum pada Setiap Laboratorium (lokasi & waktu).
 * 3. Jadwal Praktikum yang Sedang Berlangsung & yang Akan Datang.
 * 4. Riwayat Kegiatan Laboratorium (terfilter Hari/Minggu/Bulan).
 * 5. Riwayat Keuangan Hasil Denda Praktikum (Total Lunas, Pending, Gagal & detail transaksi).
 * 6. Pintasan Cepat Aslab ke /lokasi-lab, /bulk-insert, dan /transfer-lab.
 *
 * @author Aufaarel Nabiil Aryadh Mecca (feature/aslab-dashboard-fines)
 * @srs SRS-FT-19
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScreenContainer } from '../../components/ScreenContainer';
import { BrandLogo } from '../../components/common/BrandLogo';
import { SegmentedControl } from '../../components/common/SegmentedControl';
import {
  FineFinanceSummaryCard,
  KpiMetricsCard,
  LabStatusCard,
} from '../../components/aslab/LabActivitySummaryCard';
import { useApp } from '../../context/AppContext';
import { radius, spacing } from '../../theme';
import { buildAslabDashboardMetrics } from '../../services/aslabDashboardService';
import {
  subscribeDashboardAttendances,
  subscribeDashboardFines,
} from '../../services/aslabDashboardRepository';
import { isSessionAssigned, subscribeToSessions } from '../../services/firestoreService';
import { subscribeToLabs } from '../../services/labService';

const PERIOD_OPTIONS = [
  { value: 'hari', label: 'Hari Ini', iconName: 'today-outline' },
  { value: 'minggu', label: '7 Hari', iconName: 'calendar-outline' },
  { value: 'bulan', label: 'Bulan Ini', iconName: 'calendar' },
];

export default function AslabDashboardScreen() {
  const router = useRouter();
  const { tema, modeTema, toggleModeTema } = useApp();
  const isDark = modeTema === 'dark';

  const [period, setPeriod] = useState('hari');
  const [labs, setLabs] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [attendances, setAttendances] = useState([]);
  const [fines, setFines] = useState([]);

  const [loadingLabs, setLoadingLabs] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingFines, setLoadingFines] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // 1. Real-time Subscription ke Labs, Sessions, Attendances, dan Fines
  useEffect(() => {
    const unsubLabs = subscribeToLabs(
      (data) => {
        setLabs(data || []);
        setLoadingLabs(false);
      },
      (err) => {
        console.warn('Gagal memuat labs dashboard:', err);
        setLoadingLabs(false);
      },
      { role: 'aslab' }
    );

    const unsubSessions = subscribeToSessions(
      (data) => {
        // Hanya tampilkan sesi yang sudah terbagi agar tidak dipenuhi slot kosong
        const allItems = data || [];
        const assignedItems = allItems.filter(isSessionAssigned);
        setSessions(assignedItems.length > 0 ? assignedItems : allItems);
        setLoadingSessions(false);
      },
      (err) => {
        console.warn('Gagal memuat sessions dashboard:', err);
        setLoadingSessions(false);
      },
      { role: 'aslab' }
    );

    const unsubFines = subscribeDashboardFines(
      period,
      (data) => {
        setFines(data || []);
        setLoadingFines(false);
      },
      (err) => {
        console.warn('Gagal memuat fines dashboard:', err);
        setLoadingFines(false);
      }
    );

    const unsubAttendances = subscribeDashboardAttendances(
      period,
      (list) => setAttendances(list),
      (err) => {
        console.warn('Gagal memuat attendances dashboard:', err);
      }
    );

    return () => {
      unsubLabs();
      unsubSessions();
      unsubFines();
      unsubAttendances();
    };
  }, [period]);

  // 2. Kalkulasi Metrik Agregasi Berdasarkan Periode
  const metrics = useMemo(() => {
    return buildAslabDashboardMetrics({
      labs,
      sessions,
      attendances,
      fines,
      period,
      referenceDate: new Date(),
    });
  }, [labs, sessions, attendances, fines, period]);

  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 800);
  };

  const isLoading = loadingLabs || loadingSessions || loadingFines;

  return (
    <ScreenContainer showHeader={false}>
      {/* Top Header Bar Dashboard Aslab (Tanpa Tombol Melayang) */}
      <View style={styles.topHeader}>
        <TouchableOpacity
          style={[styles.backBtn, { borderColor: tema.border, backgroundColor: tema.surface }]}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons name="arrow-back" size={19} color={tema.textPrimary} />
        </TouchableOpacity>

        <View style={styles.topHeaderTitleCol}>
          <Text style={[styles.screenTitle, { color: tema.textPrimary }]}>
            Dashboard Aslab
          </Text>
          <Text style={[styles.screenSubtitle, { color: tema.textSecondary }]} numberOfLines={1}>
            Monitoring Lab & Keuangan Denda
          </Text>
        </View>

        <View style={styles.headerRightActions}>
          <View style={[styles.roleBadge, { backgroundColor: tema.accentSurface }]}>
            <Ionicons
              name="shield-checkmark"
              size={12}
              color={isDark ? tema.accentText : '#0E6B47'}
            />
            <Text style={[styles.roleBadgeText, { color: isDark ? tema.accentText : '#0E6B47' }]}>
              ASLAB
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.utilityBtn, { backgroundColor: tema.surface, borderColor: tema.border }]}
            onPress={toggleModeTema}
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
          >
            <Ionicons
              name={isDark ? 'sunny-outline' : 'moon-outline'}
              size={17}
              color={isDark ? '#F8FAFC' : tema.textSecondary}
            />
          </TouchableOpacity>

          <View
            style={[
              styles.brandLogoBox,
              {
                backgroundColor: isDark ? '#0B3B2B' : '#FFFFFF',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.16)' : tema.border,
              },
            ]}
          >
            <BrandLogo size={24} mode={modeTema} accessibilityLabel="Logo VERVE" />
          </View>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[tema.accent]} />}
      >
        {/* PINTASAN CEPAT ASLAB (BLOK 6 WAJIB — BENTO OPERATIONAL BAR) */}
        <View
          style={[
            styles.quickActionsCard,
            tema.cardShadow,
            { backgroundColor: tema.surface, borderColor: tema.border },
          ]}
        >
          <Text style={[styles.sectionHeading, { color: tema.textPrimary }]}>
            Pintasan Aksi Laboratorium
          </Text>
          <View style={styles.quickActionsRow}>
            <TouchableOpacity
              style={[
                styles.quickActionBtn,
                { backgroundColor: '#0E6B47', borderColor: '#0E6B47' },
              ]}
              onPress={() => router.push('/lokasi-lab')}
              activeOpacity={0.85}
            >
              <Ionicons name="location-outline" size={16} color="#FFFFFF" />
              <Text style={[styles.quickActionText, { color: '#FFFFFF' }]}>Kelola Lab</Text>
            </TouchableOpacity>

            <Pressable
              style={({ pressed }) => [
                styles.quickActionBtn,
                {
                  backgroundColor: pressed ? '#0E6B47' : tema.surfaceRaised,
                  borderColor: pressed ? '#0E6B47' : tema.border,
                },
              ]}
              onPress={() => router.push('/bulk-insert')}
            >
              {({ pressed }) => (
                <>
                  <Ionicons
                    name="documents-outline"
                    size={16}
                    color={pressed ? '#FFFFFF' : isDark ? tema.accentText : '#0E6B47'}
                  />
                  <Text
                    style={[
                      styles.quickActionText,
                      { color: pressed ? '#FFFFFF' : tema.textPrimary },
                    ]}
                  >
                    Bulk Insert
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.quickActionBtn,
                {
                  backgroundColor: pressed ? '#0E6B47' : tema.surfaceRaised,
                  borderColor: pressed ? '#0E6B47' : tema.border,
                },
              ]}
              onPress={() => router.push('/transfer-lab')}
            >
              {({ pressed }) => (
                <>
                  <Ionicons
                    name="swap-horizontal-outline"
                    size={16}
                    color={pressed ? '#FFFFFF' : isDark ? tema.accentText : '#0E6B47'}
                  />
                  <Text
                    style={[
                      styles.quickActionText,
                      { color: pressed ? '#FFFFFF' : tema.textPrimary },
                    ]}
                  >
                    Transfer Lab
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>

        {/* FILTER WAKTU: HARI INI | MINGGU INI | BULAN INI */}
        <View style={styles.filterSection}>
          <Text style={[styles.filterLabel, { color: tema.textSecondary }]}>
            Filter Rentang Waktu Dashboard:
          </Text>
          <SegmentedControl
            options={PERIOD_OPTIONS}
            selectedValue={period}
            onSelect={(val) => setPeriod(val)}
          />
        </View>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={tema.accent} />
            <Text style={[styles.loadingText, { color: tema.textMuted }]}>
              Menghubungkan & mengakumulasi data Firestore...
            </Text>
          </View>
        ) : (
          <>
            {/* BLOK 1: KPI JUMLAH LABORATORIUM & PRAKTIKAN */}
            <KpiMetricsCard
              totalLabs={metrics.totalLabs}
              activeLabsCount={metrics.activeLabsCount}
              totalStudents={metrics.totalStudents}
              ongoingSessionsCount={metrics.ongoingSessions.length}
            />

            {/* BLOK 5: RIWAYAT KEUANGAN HASIL DENDA PRAKTIKUM */}
            <FineFinanceSummaryCard
              summary={metrics.fineFinanceSummary}
              period={period}
            />

            {/* DAFTAR TRANSAKSI DENDA TERFILTER PERIODE */}
            {metrics.fineHistory.length > 0 && (
              <View
                style={[
                  styles.sectionCard,
                  tema.cardShadow,
                  { backgroundColor: tema.surface, borderColor: tema.border },
                ]}
              >
                <View style={styles.cardHeaderRow}>
                  <Text style={[styles.cardHeaderTitle, { color: tema.textPrimary }]}>
                    Daftar Tagihan Denda ({metrics.fineHistory.length})
                  </Text>
                  <Text style={[styles.cardHeaderBadge, { color: tema.textMuted }]}>
                    {period === 'hari' ? 'Hari Ini' : period === 'minggu' ? '7 Hari Terakhir' : 'Bulan Ini'}
                  </Text>
                </View>
                {metrics.fineHistory.map((item, idx) => {
                  const isSuccess = item.paymentStatus === 'success';
                  const isFailed = item.paymentStatus === 'failed';
                  const dotColor = isSuccess ? '#10B981' : isFailed ? '#EF4444' : '#F59E0B';

                  return (
                    <View
                      key={item.id || idx}
                      style={[
                        styles.transactionRow,
                        { borderBottomColor: tema.borderSubtle },
                        idx === metrics.fineHistory.length - 1 && { borderBottomWidth: 0 },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.transStudentName, { color: tema.textPrimary }]}>
                          {item.studentName || 'Praktikan'}
                        </Text>
                        <Text style={[styles.transSessionMeta, { color: tema.textSecondary }]}>
                          {item.sessionName || 'Praktikum'} · Terlambat +{item.lateMinutes || 0} mnt
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={[styles.transAmount, { color: tema.textPrimary }]}>
                          Rp {Number(item.amount || 0).toLocaleString('id-ID')}
                        </Text>
                        <View
                          style={[
                            styles.transPill,
                            { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle },
                          ]}
                        >
                          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                          <Text style={[styles.transPillText, { color: tema.textSecondary }]}>
                            {String(item.paymentStatus || 'pending').toUpperCase()}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* BLOK 2: STATUS KEGIATAN PRAKTIKUM SETIAP LABORATORIUM */}
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionHeading, { color: tema.textPrimary }]}>
                  Status Kegiatan Laboratorium ({metrics.labStatuses.length})
                </Text>
                <TouchableOpacity onPress={() => router.push('/lokasi-lab')}>
                  <Text
                    style={[
                      styles.sectionActionText,
                      { color: isDark ? tema.accentText : '#0E6B47' },
                    ]}
                  >
                    Kelola
                  </Text>
                </TouchableOpacity>
              </View>

              {metrics.labStatuses.length === 0 ? (
                <View style={[styles.emptyCard, { backgroundColor: tema.surface, borderColor: tema.border }]}>
                  <Ionicons name="business-outline" size={32} color={tema.textMuted} />
                  <Text style={[styles.emptyCardTitle, { color: tema.textPrimary }]}>
                    Belum Ada Laboratorium
                  </Text>
                  <Text style={[styles.emptyCardSub, { color: tema.textSecondary }]}>
                    Buat laboratorium pertama melalui menu Kelola Lab atau Bulk Insert.
                  </Text>
                </View>
              ) : (
                metrics.labStatuses.map((lab) => (
                  <LabStatusCard
                    key={lab.id}
                    lab={lab}
                    onPress={() => router.push('/lokasi-lab')}
                  />
                ))
              )}
            </View>

            {/* BLOK 3: JADWAL PRAKTIKUM BERLANGSUNG & AKAN DATANG */}
            <View style={styles.sectionWrap}>
              <Text style={[styles.sectionHeading, { color: tema.textPrimary }]}>
                Jadwal Praktikum Aktif & Mendatang
              </Text>

              {metrics.ongoingSessions.length === 0 && metrics.upcomingSessions.length === 0 ? (
                <View style={[styles.emptyCard, { backgroundColor: tema.surface, borderColor: tema.border }]}>
                  <Ionicons name="calendar-outline" size={28} color={tema.textMuted} />
                  <Text style={[styles.emptyCardTitle, { color: tema.textPrimary }]}>
                    Tidak Ada Jadwal Berlangsung
                  </Text>
                  <Text style={[styles.emptyCardSub, { color: tema.textSecondary }]}>
                    Belum ada sesi praktikum yang dibuka atau dijadwalkan saat ini.
                  </Text>
                </View>
              ) : (
                <>
                  {metrics.ongoingSessions.map((session) => (
                    <View
                      key={session.id}
                      style={[
                        styles.activeSessionCard,
                        tema.cardShadow,
                        { backgroundColor: tema.surface, borderColor: '#0E6B47' },
                      ]}
                    >
                      <View style={styles.activeSessionBadge}>
                        <View style={styles.livePulse} />
                        <Text
                          style={[
                            styles.activeSessionBadgeText,
                            { color: isDark ? tema.accentText : '#0E6B47' },
                          ]}
                        >
                          SEDANG BERLANGSUNG
                        </Text>
                      </View>
                      <Text style={[styles.activeSessionTitle, { color: tema.textPrimary }]}>
                        {session.namaPraktikum}
                      </Text>
                      <View
                        style={[
                          styles.nestedMetaBox,
                          { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle },
                        ]}
                      >
                        <Text style={[styles.activeSessionSub, { color: tema.textSecondary }]}>
                          {session.ruangLab} · {session.kelas} · {session.hari}, {session.jamMulai} - {session.jamSelesai} WIB
                        </Text>
                      </View>
                    </View>
                  ))}

                  {metrics.upcomingSessions.map((session) => (
                    <View
                      key={session.id}
                      style={[
                        styles.upcomingSessionCard,
                        tema.cardShadow,
                        { backgroundColor: tema.surface, borderColor: tema.border },
                      ]}
                    >
                      <View style={styles.upcomingHeaderRow}>
                        <Text style={[styles.upcomingSessionTitle, { color: tema.textPrimary }]}>
                          {session.namaPraktikum}
                        </Text>
                        <View
                          style={[
                            styles.scheduledPill,
                            {
                              backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : '#FFFBEB',
                              borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
                            },
                          ]}
                        >
                          <View style={[styles.statusDot, { backgroundColor: '#F59E0B' }]} />
                          <Text
                            style={[
                              styles.scheduledPillText,
                              { color: isDark ? '#FBBF24' : '#B45309' },
                            ]}
                          >
                            TERJADWAL
                          </Text>
                        </View>
                      </View>
                      <View
                        style={[
                          styles.nestedMetaBox,
                          { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle },
                        ]}
                      >
                        <Text style={[styles.upcomingSessionSub, { color: tema.textSecondary }]}>
                          {session.ruangLab} · {session.kelas} · {session.hari}, {session.jamMulai} - {session.jamSelesai} WIB
                        </Text>
                      </View>
                    </View>
                  ))}
                </>
              )}
            </View>

            {/* BLOK 4: RIWAYAT KEGIATAN LABORATORIUM (SELESAI) */}
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionHeading, { color: tema.textPrimary }]}>
                  Riwayat Kegiatan Laboratorium ({metrics.activityHistory.length})
                </Text>
                <Text style={[styles.periodIndicator, { color: tema.textMuted }]}>
                  {period === 'hari' ? 'Hari Ini' : period === 'minggu' ? '7 Hari Terakhir' : 'Bulan Ini'}
                </Text>
              </View>

              {metrics.activityHistory.length === 0 ? (
                <View style={[styles.emptyCard, { backgroundColor: tema.surface, borderColor: tema.border }]}>
                  <Ionicons name="time-outline" size={28} color={tema.textMuted} />
                  <Text style={[styles.emptyCardTitle, { color: tema.textPrimary }]}>
                    Belum Ada Riwayat Kegiatan Selesai
                  </Text>
                  <Text style={[styles.emptyCardSub, { color: tema.textSecondary }]}>
                    Praktikum yang telah selesai pada rentang waktu terpilih akan muncul di sini.
                  </Text>
                </View>
              ) : (
                metrics.activityHistory.map((session) => (
                  <View
                    key={session.id}
                    style={[
                      styles.historyCard,
                      tema.cardShadow,
                      { backgroundColor: tema.surface, borderColor: tema.border },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.historyTitle, { color: tema.textPrimary }]}>
                          {session.namaPraktikum}
                        </Text>
                        <Text style={[styles.historySub, { color: tema.textSecondary }]}>
                          {session.ruangLab} · Kelas {session.kelas}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.completedBadge,
                          { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle },
                        ]}
                      >
                        <View style={[styles.statusDot, { backgroundColor: tema.textMuted }]} />
                        <Text style={[styles.completedBadgeText, { color: tema.textSecondary }]}>
                          SELESAI
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.historyFooter, { borderTopColor: tema.borderSubtle }]}>
                      <Text style={[styles.historyFooterText, { color: tema.textMuted }]}>
                        Asisten: {session.namaAsisten || 'Asprak'}
                      </Text>
                      <Text style={[styles.historyFooterText, { color: tema.textMuted }]}>
                        {session.hari}, {session.jamMulai} - {session.jamSelesai} WIB
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHeaderTitleCol: {
    flex: 1,
  },
  screenTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  screenSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  utilityBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoBox: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  scrollContent: {
    paddingBottom: 40,
    gap: spacing.md,
  },
  quickActionsCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickActionBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterSection: {
    gap: 6,
  },
  filterLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
  },
  sectionWrap: {
    gap: spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  periodIndicator: {
    fontSize: 12,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyCardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyCardSub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  activeSessionCard: {
    borderWidth: 1.5,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  activeSessionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  livePulse: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
    backgroundColor: '#10B981',
  },
  activeSessionBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  activeSessionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  nestedMetaBox: {
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  activeSessionSub: {
    fontSize: 12,
  },
  upcomingSessionCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  upcomingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  upcomingSessionTitle: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  upcomingSessionSub: {
    fontSize: 12,
  },
  scheduledPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  scheduledPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  historyCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  historyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  historySub: {
    fontSize: 12,
    marginTop: 2,
  },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  completedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  historyFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 8,
  },
  historyFooterText: {
    fontSize: 11,
  },
  sectionCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  cardHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  cardHeaderBadge: {
    fontSize: 12,
  },
  transactionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  transStudentName: {
    fontSize: 13,
    fontWeight: '600',
  },
  transSessionMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  transAmount: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
  },
  transPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  transPillText: {
    fontSize: 9,
    fontWeight: '700',
  },
});
