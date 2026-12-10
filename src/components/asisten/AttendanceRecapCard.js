/**
 * @file src/components/asisten/AttendanceRecapCard.js
 * @author Farrel (feature/lab-attendance-firestore)
 * @description Komponen kartu rekapitulasi presensi real-time untuk asisten (SRS-FT-04).
 * Menampilkan statistik kehadiran (Total Hadir, Tepat Waktu, Terlambat) dan daftar praktikan yang sudah presensi.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { useApp } from '../../context/AppContext';
import { EmptyState } from '../common/EmptyState';

export const AttendanceRecapCard = ({
  session,
  attendances = [],
  // Default eksplisit agar TypeScript memperlakukan kedua prop sebagai opsional
  allAttendances = undefined,
  loading = false,
  isSelectionPending = false,
  onSelectAttendance = undefined,
}) => {
  const { tema } = useApp();
  const sourceStats = Array.isArray(allAttendances) ? allAttendances : attendances;

  // Pisahkan data HADIR (Tepat Waktu & Terlambat) dari jenis data baru TIDAK_HADIR (ABSENT)
  const isAbsentRecord = (item) =>
    item?.statusKehadiran === 'TIDAK_HADIR' || item?.attendancePunctuality === 'ABSENT';
  const totalTidakHadir = sourceStats.filter(isAbsentRecord).length;
  const totalHadir = sourceStats.filter((a) => !isAbsentRecord(a)).length;
  const totalTepatWaktu = sourceStats.filter((a) => !isAbsentRecord(a) && !a.isLate).length;
  const totalTerlambat = sourceStats.filter((a) => !isAbsentRecord(a) && Boolean(a.isLate)).length;

  return (
    <View style={[styles.card, { backgroundColor: tema.surface, borderColor: tema.border }]}>
      {/* Header Kartu */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: tema.textPrimary }]}>
            {session?.namaPraktikum || 'Sesi Praktikum'}
          </Text>
          <Text style={[styles.subtitle, { color: tema.textSecondary }]}>
            {session?.pertemuanKe
              ? `Pertemuan ${session.pertemuanKe}/${session.totalPertemuan || 12} (${session.pertemuanPerMinggu || 2}x/minggu) · ${session?.topikMateri || 'Rekap Kehadiran'}`
              : session?.topikMateri
                ? `Topik: ${session.topikMateri}`
                : 'Rekap Kehadiran Real-time'}
          </Text>
        </View>
        <View
          style={[
            styles.liveBadge,
            { backgroundColor: tema.statusHadirBg || '#DCFCE7' },
          ]}
        >
          <View style={[styles.liveDot, { backgroundColor: tema.statusHadir || '#16A34A' }]} />
          <Text style={[styles.liveText, { color: tema.statusHadir || '#16A34A' }]}>
            LIVE
          </Text>
        </View>
      </View>

      {isSelectionPending ? (
        <EmptyState
          iconName="calendar-outline"
          title="Pilih Sesi Praktikum"
          description="Pilih sesi praktikum untuk memuat rekap kehadiran live."
        />
      ) : (
        <>
          {/* Ringkasan Angka Statistik (Hadir, Tepat Waktu, Terlambat, Tidak Hadir) */}
          <View style={[styles.statsContainer, { backgroundColor: tema.surfaceRaised, borderColor: tema.borderSubtle }]}>
        <View style={styles.statBox}>
          <Text style={[styles.statValue, { color: tema.textPrimary }]}>
            {totalHadir}
          </Text>
          <Text style={[styles.statLabel, { color: tema.textSecondary }]}>Hadir</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: tema.borderSubtle }]} />
        <View style={styles.statBox}>
          <Text style={[styles.statValue, { color: tema.statusHadir || '#16A34A' }]}>
            {totalTepatWaktu}
          </Text>
          <Text style={[styles.statLabel, { color: tema.textSecondary }]}>Tepat</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: tema.borderSubtle }]} />
        <View style={styles.statBox}>
          <Text style={[styles.statValue, { color: '#D97706' }]}>
            {totalTerlambat}
          </Text>
          <Text style={[styles.statLabel, { color: tema.textSecondary }]}>Terlambat</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: tema.borderSubtle }]} />
        <View style={styles.statBox}>
          <Text style={[styles.statValue, { color: '#DC2626' }]}>
            {totalTidakHadir}
          </Text>
          <Text style={[styles.statLabel, { color: tema.textSecondary }]}>Tdk Hadir</Text>
        </View>
      </View>

      {/* Daftar Kehadiran Real-Time */}
      <View style={styles.listHeaderRow}>
        <Text style={[styles.sectionHeading, { color: tema.textSecondary }]}>
          Daftar Kehadiran ({attendances.length})
        </Text>
        {onSelectAttendance && attendances.length > 0 ? (
          <Text style={[styles.tapHint, { color: tema.textMuted }]}>Ketuk untuk detail</Text>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="small" color={tema.accent} />
          <Text style={[styles.emptyText, { color: tema.textMuted }]}>
            Memuat data presensi...
          </Text>
        </View>
      ) : attendances.length === 0 ? (
        <EmptyState
          iconName="people-outline"
          title={sourceStats.length === 0 ? 'Belum Ada Presensi Masuk' : 'Data Tidak Ditemukan'}
          description={
            sourceStats.length === 0
              ? 'Belum ada praktikan yang melakukan presensi pada sesi ini.'
              : 'Tidak ada data praktikan yang sesuai dengan pencarian atau filter yang dipilih.'
          }
        />
      ) : (
        <View>
          {attendances.map((item, index) => {
            const isAbsent = isAbsentRecord(item);
            const isLate = !isAbsent && Boolean(item.isLate);
            const RowWrapper = onSelectAttendance ? TouchableOpacity : View;
            const pillBg = isAbsent
              ? '#FEE2E2'
              : isLate
                ? '#FEF3C7'
                : tema.statusHadirBg || '#DCFCE7';
            const pillColor = isAbsent
              ? '#B91C1C'
              : isLate
                ? '#B45309'
                : tema.statusHadir || '#16A34A';
            const pillLabel = isAbsent
              ? 'TIDAK HADIR'
              : isLate
                ? `TERLAMBAT (+${item.lateMinutes || 1}m)`
                : 'TEPAT WAKTU';
            return (
              <RowWrapper
                key={item.id || `${item.studentId}-${index}`}
                onPress={onSelectAttendance ? () => onSelectAttendance(item) : undefined}
                style={[
                  styles.attendanceRow,
                  { borderBottomColor: tema.borderSubtle },
                  index === attendances.length - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <View style={styles.studentInfo}>
                  <Text style={[styles.studentName, { color: tema.textPrimary }]}>
                    {item.studentName}
                  </Text>
                  <Text style={[styles.studentNim, { color: tema.textSecondary }]}>
                    {item.studentNim} · {item.studentClass || item.kelasPraktikan || '-'}
                  </Text>
                </View>

                <View style={styles.statusCol}>
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: pillBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: pillColor },
                      ]}
                    >
                      {pillLabel}
                    </Text>
                  </View>
                  <Text style={[styles.timeText, { color: tema.textMuted }]}>
                    {item.waktuPresensi || '-'}
                  </Text>
                </View>
              </RowWrapper>
            );
          })}
        </View>
      )}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    marginVertical: 4,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  statsContainer: {
    flexDirection: 'row',
    borderRadius: 12,
    paddingVertical: 10,
    borderWidth: 1,
    marginBottom: 14,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 11,
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: '70%',
    alignSelf: 'center',
  },
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  tapHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  attendanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  studentInfo: {
    flex: 1,
  },
  studentName: {
    fontSize: 14,
    fontWeight: '600',
  },
  studentNim: {
    fontSize: 12,
    marginTop: 2,
  },
  statusCol: {
    alignItems: 'flex-end',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  timeText: {
    fontSize: 10,
    marginTop: 3,
  },
  emptyContainer: {
    padding: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyText: {
    fontSize: 12,
    textAlign: 'center',
  },
});

export default AttendanceRecapCard;
