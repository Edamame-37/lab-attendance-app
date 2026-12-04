import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '@/context/AppContext';
import { radius, spacing } from '@/theme';

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

const formatDate = (date) => {
  if (!date) return '-';

  const value = date?.toDate?.() || new Date(date);

  if (Number.isNaN(value.getTime())) return '-';

  return value.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

const getStatusInfo = (status, tema) => {
  switch (status) {
    case 'success':
      return {
        label: 'SUCCESS',
        color: tema.statusHadir,
        background: tema.statusHadirSurface,
      };
    case 'pending':
      return {
        label: 'PENDING',
        color: tema.statusSakit,
        background: tema.statusSakitSurface,
      };
    case 'failed':
      return {
        label: 'FAILED',
        color: '#DC2626',
        background: 'rgba(220, 38, 38, 0.12)',
      };
    default:
      return {
        label: 'BELUM DIBAYAR',
        color: tema.textMuted,
        background: tema.surfaceRaised,
      };
  }
};

export default function FinePaymentScreen({
  fines = [],
  onPay,
  onCheckStatus,
  loading = false,
}) {
  const { tema, modeTema } = useApp();
  const accentFg = modeTema === 'dark' ? tema.accentText : tema.accent;

  const totalUnpaid = fines
    .filter((fine) => fine.paymentStatus !== 'success')
    .reduce((total, fine) => total + (Number(fine.amount) || 0), 0);

  const renderFine = ({ item }) => {
    const status = getStatusInfo(item.paymentStatus, tema);

    return (
      <View style={[
        styles.card,
        { backgroundColor: tema.surface, borderColor: tema.border },
      ]}>
        <View style={styles.cardHeader}>
          <Text style={[styles.sessionName, { color: tema.textPrimary }]}>
            {item.sessionName || 'Tagihan Praktikum'}
          </Text>

          <View style={[
            styles.statusBadge,
            { backgroundColor: status.background },
          ]}>
            <Text style={[styles.statusText, { color: status.color }]}>
              {status.label}
            </Text>
          </View>
        </View>

        <Text style={[styles.description, { color: tema.textSecondary }]}>
          {item.labName || 'Denda keterlambatan praktikum'}
        </Text>

        <Text style={[styles.detail, { color: tema.textSecondary }]}>
          Keterlambatan: {Number(item.lateMinutes) || 0} menit
        </Text>

        <Text style={[styles.detail, { color: tema.textSecondary }]}>
          Tanggal tagihan: {formatDate(item.billedAt || item.createdAt)}
        </Text>

        <View style={[styles.divider, { backgroundColor: tema.border }]} />

        <View style={styles.amountRow}>
          <Text style={[styles.amountLabel, { color: tema.textSecondary }]}>
            Nominal denda
          </Text>
          <Text style={[styles.amount, { color: tema.textPrimary }]}>
            {formatRupiah(item.amount)}
          </Text>
        </View>

        {item.paymentStatus !== 'success' && (
          <>
            <TouchableOpacity
              style={[
                styles.payButton,
                {
                  backgroundColor: tema.accent,
                  opacity: loading ? 0.6 : 1,
                },
              ]}
              onPress={() => onPay?.(item)}
              disabled={!onPay || loading}
            >
              <Text style={styles.payButtonText}>
                {loading ? 'Memproses...' : 'Bayar via Xendit'}
              </Text>
            </TouchableOpacity>

            {item.paymentStatus === 'pending' && item.latestOrderId && (
              <TouchableOpacity
                style={[
                  styles.checkButton,
                  { borderColor: accentFg, opacity: loading ? 0.6 : 1 },
                ]}
                onPress={() => onCheckStatus?.(item)}
                disabled={!onCheckStatus || loading}
              >
                <Text style={[styles.checkButtonText, { color: accentFg }]}>
                  Cek Status Pembayaran
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.container, { backgroundColor: tema.canvas }]}
    >
      <Text style={[styles.title, { color: tema.textPrimary }]}>
        Tagihan Denda
      </Text>

      <Text style={[styles.subtitle, { color: tema.textSecondary }]}>
        Lihat dan lakukan pembayaran denda praktikum.
      </Text>

      <View style={[
        styles.summaryCard,
        { backgroundColor: tema.surface, borderColor: tema.border },
      ]}>
        <Text style={[styles.summaryLabel, { color: tema.textSecondary }]}>
          Total tagihan belum lunas
        </Text>
        <Text style={[styles.summaryAmount, { color: accentFg }]}>
          {formatRupiah(totalUnpaid)}
        </Text>
      </View>

      <Text style={[styles.sectionTitle, { color: tema.textPrimary }]}>
        Daftar Tagihan
      </Text>

      <FlatList
        data={fines}
        keyExtractor={(item, index) => String(item.id || index)}
        renderItem={renderFine}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyTitle, { color: tema.textPrimary }]}>
              {loading ? 'Memuat Tagihan...' : 'Belum Ada Tagihan'}
            </Text>
            <Text style={[styles.emptyText, { color: tema.textSecondary }]}>
              {loading
                ? 'Sedang mengambil data tagihan.'
                : 'Tagihan denda praktikum akan muncul di halaman ini.'}
            </Text>
          </View>
        }
        ListFooterComponent={
          <Text style={[styles.disclaimer, { color: tema.textSecondary }]}>
            Pembayaran denda tidak mengubah status kehadiran praktikum.
          </Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    padding: spacing.gutter,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: spacing.lg,
  },
  summaryCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    marginBottom: spacing.xl,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  summaryAmount: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: spacing.md,
  },
  listContent: {
    paddingBottom: spacing.xl,
    flexGrow: 1,
  },
  card: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sessionName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  statusBadge: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  description: {
    fontSize: 12,
    marginTop: spacing.sm,
  },
  detail: {
    fontSize: 11,
    marginTop: spacing.xs,
  },
  divider: {
    height: 1,
    marginVertical: spacing.md,
  },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  amountLabel: {
    fontSize: 12,
  },
  amount: {
    fontWeight: '800',
    fontSize: 14,
  },
  payButton: {
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  payButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  checkButton: {
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    marginTop: spacing.sm,
    borderWidth: 1,
  },
  checkButtonText: {
    fontWeight: '700',
    fontSize: 12,
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptyText: {
    textAlign: 'center',
    marginTop: spacing.sm,
    fontSize: 12,
    lineHeight: 18,
  },
});
