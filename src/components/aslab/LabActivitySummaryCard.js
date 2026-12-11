/**
 * @file src/components/aslab/LabActivitySummaryCard.js
 * @description Komponen kartu ringkasan aktivitas laboratorium dan metrik KPI Aslab (SRS-FT-19).
 * Menggunakan arsitektur Bento Grid (Light & Dark theme) dengan Ionicons bebas emoji.
 *
 * @author Aufaarel Nabiil Aryadh Mecca (feature/aslab-dashboard-fines)
 * @srs SRS-FT-19
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../context/AppContext';
import { radius, spacing } from '../../theme';

/**
 * Kartu KPI Ringkasan Utama (Total Lab & Total Mahasiswa) - Split 2-Column Bento
 */
export const KpiMetricsCard = ({
  totalLabs = 0,
  activeLabsCount = 0,
  totalStudents = 0,
  ongoingSessionsCount = 0,
}) => {
  const { tema, modeTema } = useApp();
  const isDark = modeTema === 'dark';
  const accentIconColor = isDark ? tema.accentText : '#0E6B47';
  const iconTileBg = isDark ? tema.surfaceRaised : '#F3F4F6';

  return (
    <View style={styles.kpiWrapper}>
      <View style={styles.kpiRow}>
        {/* Tile 1: Total / Lab Aktif */}
        <View
          style={[
            styles.kpiBentoTile,
            tema.cardShadow,
            { backgroundColor: tema.surface, borderColor: tema.border },
          ]}
        >
          <View style={styles.kpiTileHeader}>
            <Text style={[styles.kpiTileLabel, { color: tema.textSecondary }]}>
              Lab Aktif
            </Text>
            <View style={[styles.kpiIconBox, { backgroundColor: iconTileBg }]}>
              <Ionicons name="business-outline" size={18} color={accentIconColor} />
            </View>
          </View>
          <Text style={[styles.kpiValue, { color: tema.textPrimary }]}>
            {totalLabs}
          </Text>
          <Text style={[styles.kpiCaption, { color: tema.textSecondary }]}>
            {activeLabsCount} aktif beroperasi
          </Text>
        </View>

        {/* Tile 2: Total Praktikan */}
        <View
          style={[
            styles.kpiBentoTile,
            tema.cardShadow,
            { backgroundColor: tema.surface, borderColor: tema.border },
          ]}
        >
          <View style={styles.kpiTileHeader}>
            <Text style={[styles.kpiTileLabel, { color: tema.textSecondary }]}>
              Praktikan
            </Text>
            <View style={[styles.kpiIconBox, { backgroundColor: iconTileBg }]}>
              <Ionicons name="people-outline" size={18} color={accentIconColor} />
            </View>
          </View>
          <Text style={[styles.kpiValue, { color: tema.textPrimary }]}>
            {totalStudents}
          </Text>
          <Text style={[styles.kpiCaption, { color: tema.textSecondary }]}>
            Terdaftar di lab
          </Text>
        </View>
      </View>

      {ongoingSessionsCount > 0 && (
        <View
          style={[
            styles.kpiHighlight,
            {
              backgroundColor: tema.accentSurface || '#E6F2ED',
              borderColor: tema.accent,
            },
          ]}
        >
          <View style={[styles.liveDot, { backgroundColor: '#10B981' }]} />
          <Text
            style={[
              styles.kpiHighlightText,
              { color: isDark ? tema.accentText : '#0E6B47' },
            ]}
          >
            {ongoingSessionsCount} Praktikum sedang berlangsung saat ini
          </Text>
        </View>
      )}
    </View>
  );
};

/**
 * Kartu Status Kegiatan Per Laboratorium (SRS-FT-19 blok 2)
 */
export const LabStatusCard = ({ lab, onPress }) => {
  const { tema, modeTema } = useApp();
  const isDark = modeTema === 'dark';

  const isLive = lab.statusKegiatan === 'BERLANGSUNG';
  const isScheduled = lab.statusKegiatan === 'TERJADWAL';

  const dotColor = isLive ? '#10B981' : isScheduled ? '#F59E0B' : tema.textMuted;
  const badgeBg = isLive
    ? tema.accentSurface
    : isScheduled
      ? isDark
        ? 'rgba(245, 158, 11, 0.16)'
        : '#FFFBEB'
      : tema.surfaceRaised;
  const badgeBorder = isLive
    ? 'rgba(14, 107, 71, 0.25)'
    : isScheduled
      ? isDark
        ? 'rgba(245, 158, 11, 0.35)'
        : '#FDE68A'
      : tema.borderSubtle;
  const badgeTextColor = isLive
    ? isDark
      ? tema.accentText
      : '#0E6B47'
    : isScheduled
      ? isDark
        ? '#FBBF24'
        : '#B45309'
      : tema.textSecondary;

  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={onPress}
      style={[
        styles.labCard,
        tema.cardShadow,
        { backgroundColor: tema.surface, borderColor: tema.border },
      ]}
    >
      <View style={styles.labCardHeader}>
        <View style={{ flex: 1 }}>
          <View style={styles.labTitleRow}>
            <Text style={[styles.labName, { color: tema.textPrimary }]}>{lab.name}</Text>
            <View style={[styles.codeBadge, { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle }]}>
              <Text style={[styles.codeText, { color: tema.textSecondary }]}>{lab.code}</Text>
            </View>
          </View>
          <Text style={[styles.courseText, { color: tema.textSecondary }]}>
            {lab.courseName} {lab.courseCode !== '-' ? `(${lab.courseCode})` : ''}
          </Text>
        </View>

        <View
          style={[
            styles.statusPill,
            { backgroundColor: badgeBg, borderColor: badgeBorder },
          ]}
        >
          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
          <Text style={[styles.statusBadgeText, { color: badgeTextColor }]}>
            {lab.statusKegiatan}
          </Text>
        </View>
      </View>

      <View style={[styles.labDivider, { backgroundColor: tema.borderSubtle }]} />

      <View style={styles.labDetailsGrid}>
        <View style={styles.detailItem}>
          <Ionicons name="location-outline" size={14} color={tema.textMuted} />
          <Text style={[styles.detailText, { color: tema.textSecondary }]} numberOfLines={1}>
            {lab.address}
          </Text>
        </View>
        <View style={styles.detailItem}>
          <Ionicons name="people-outline" size={14} color={tema.textMuted} />
          <Text style={[styles.detailText, { color: tema.textSecondary }]}>
            {lab.studentCount} Praktikan
          </Text>
        </View>
        <View style={styles.detailItem}>
          <Ionicons name="timer-outline" size={14} color={tema.textMuted} />
          <Text style={[styles.detailText, { color: tema.textSecondary }]}>
            Toleransi {lab.gracePeriodMinutes} mnt
          </Text>
        </View>
        <View style={styles.detailItem}>
          <Ionicons name="card-outline" size={14} color={tema.textMuted} />
          <Text style={[styles.detailText, { color: isDark ? '#FBBF24' : '#B45309' }]}>
            Denda Rp {lab.lateFineAmount?.toLocaleString('id-ID')}
          </Text>
        </View>
      </View>

      {lab.currentSession && (
        <View
          style={[
            styles.sessionHighlight,
            { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle },
          ]}
        >
          <Ionicons
            name={isLive ? 'play-circle-outline' : 'time-outline'}
            size={16}
            color={isLive ? (isDark ? tema.accentText : '#0E6B47') : '#F59E0B'}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.sessionHighlightTitle, { color: tema.textPrimary }]}>
              {lab.currentSession.namaPraktikum || lab.currentSession.topikMateri}
            </Text>
            <Text style={[styles.sessionHighlightMeta, { color: tema.textSecondary }]}>
              {lab.currentSession.kelas} · {lab.currentSession.hari}, {lab.currentSession.jamMulai} - {lab.currentSession.jamSelesai} WIB
            </Text>
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
};

/**
 * Kartu Ringkasan Keuangan Denda (SRS-FT-19 blok 5) - Fintech/Logistics Bento
 */
export const FineFinanceSummaryCard = ({ summary, period = 'hari' }) => {
  const { tema, modeTema } = useApp();
  const isDark = modeTema === 'dark';

  const periodLabel =
    period === 'hari' ? 'Hari Ini' : period === 'minggu' ? '7 Hari Terakhir' : 'Bulan Ini';

  const columns = [
    {
      key: 'paid',
      label: 'Lunas',
      amount: summary.totalCollectedAmount,
      countLabel: `${summary.paidCount} transaksi`,
      dotColor: '#10B981',
    },
    {
      key: 'pending',
      label: 'Pending',
      amount: summary.totalPendingAmount,
      countLabel: `${summary.pendingCount} tagihan`,
      dotColor: '#F59E0B',
    },
    {
      key: 'failed',
      label: 'Gagal',
      amount: summary.totalFailedAmount,
      countLabel: `${summary.failedCount} tagihan`,
      dotColor: '#EF4444',
    },
  ];

  return (
    <View
      style={[
        styles.financeCard,
        tema.cardShadow,
        { backgroundColor: tema.surface, borderColor: tema.border },
      ]}
    >
      <View style={styles.financeHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.financeTitle, { color: tema.textPrimary }]}>
            Riwayat Keuangan Hasil Denda
          </Text>
          <Text style={[styles.financeSub, { color: tema.textSecondary }]}>
            Periode: {periodLabel} ({summary.totalFinesCount} Tagihan)
          </Text>
        </View>
        <View
          style={[
            styles.financeIconBox,
            { backgroundColor: isDark ? tema.surfaceRaised : '#F3F4F6' },
          ]}
        >
          <Ionicons
            name="wallet-outline"
            size={18}
            color={isDark ? tema.accentText : '#0E6B47'}
          />
        </View>
      </View>

      <View style={styles.financeStatsRow}>
        {columns.map((col) => (
          <View
            key={col.key}
            style={[
              styles.financeBox,
              {
                backgroundColor: tema.surfaceRaised,
                borderColor: tema.borderSubtle,
              },
            ]}
          >
            <View style={styles.financeDotRow}>
              <View style={[styles.statusDot, { backgroundColor: col.dotColor }]} />
              <Text style={[styles.financeBoxLabel, { color: tema.textSecondary }]}>
                {col.label}
              </Text>
            </View>
            <Text
              style={[styles.financeBoxAmount, { color: tema.textPrimary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              Rp {col.amount.toLocaleString('id-ID')}
            </Text>
            <Text style={[styles.financeBoxCount, { color: tema.textSecondary }]}>
              {col.countLabel}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  kpiWrapper: {
    gap: spacing.md,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  kpiBentoTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  kpiTileHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kpiTileLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  kpiIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: 8,
  },
  kpiCaption: {
    fontSize: 12,
    marginTop: 2,
  },
  kpiHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
  },
  kpiHighlightText: {
    fontSize: 12,
    fontWeight: '600',
  },
  labCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  labCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  labTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  labName: {
    fontSize: 15,
    fontWeight: '700',
  },
  codeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  codeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  courseText: {
    fontSize: 12,
    marginTop: 3,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  labDivider: {
    height: 1,
  },
  labDetailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: '45%',
  },
  detailText: {
    fontSize: 12,
    fontWeight: '500',
  },
  sessionHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  sessionHighlightTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  sessionHighlightMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  financeCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  financeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  financeTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  financeSub: {
    fontSize: 12,
    marginTop: 2,
  },
  financeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  financeStatsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  financeBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  financeDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  financeBoxLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  financeBoxAmount: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: 8,
  },
  financeBoxCount: {
    fontSize: 11,
    marginTop: 2,
  },
});
