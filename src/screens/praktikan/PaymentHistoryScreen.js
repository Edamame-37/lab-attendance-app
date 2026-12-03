import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { useApp } from '@/context/AppContext';
import { radius, spacing } from '@/theme';

const PAYMENT_FILTERS = [
  { value: 'all', label: 'Semua' },
  { value: 'success', label: 'Success' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
];

const formatRupiah = (amount) => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
};

const formatDate = (date) => {
  if (!date) return '-';

  const value = date?.toDate ? date.toDate() : new Date(date);
  if (Number.isNaN(value.getTime())) return '-';

  return value.toLocaleString('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
  });
};

const getStatus = (status, tema) => {
  if (status === 'success') {
    return {
      label: 'SUCCESS',
      color: tema.statusHadir,
      background: tema.statusHadirSurface,
    };
  }

  if (status === 'pending') {
    return {
      label: 'PENDING',
      color: tema.statusSakit,
      background: tema.statusSakitSurface,
    };
  }

  return {
    label: 'FAILED',
    color: '#DC2626',
    background: 'rgba(220, 38, 38, 0.12)',
  };
};

/**
 * @param {{
 *   payments?: Array<{
 *     id: string,
 *     externalId?: string,
 *     xenditInvoiceId?: string,
 *     sessionName?: string,
 *     amount?: number,
 *     status?: string,
 *     paymentMethod?: string | null,
 *     paymentChannel?: string | null,
 *     billedAt?: any,
 *     expiresAt?: any,
 *     createdAt?: any,
 *     paidAt?: any
 *   }>,
 *   loading?: boolean
 * }} props
 */
export default function PaymentHistoryScreen({
  payments = [],
  loading = false,
}) {
  const { tema } = useApp();
  const [activeFilter, setActiveFilter] = useState('all');

  // Filter hanya memengaruhi tampilan; data Firestore dan listener realtime tetap utuh.
  const filteredPayments = useMemo(() => {
    if (activeFilter === 'all') return payments;

    return payments.filter(
      (payment) => (payment.status || 'failed') === activeFilter
    );
  }, [payments, activeFilter]);

  const renderPayment = ({ item }) => {
    const status = getStatus(item.status, tema);

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: tema.surface,
            borderColor: tema.border,
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={[styles.sessionName, { color: tema.textPrimary }]}>
            {item.sessionName || 'Pembayaran Denda'}
          </Text>

          <View style={[styles.badge, { backgroundColor: status.background }]}>
            <Text style={[styles.badgeText, { color: status.color }]}>
              {status.label}
            </Text>
          </View>
        </View>

        <Text style={[styles.invoice, { color: tema.textSecondary }]}>
          ID Transaksi: {item.externalId || item.xenditInvoiceId || '-'}
        </Text>

        <View style={[styles.divider, { backgroundColor: tema.border }]} />

        <View style={styles.row}>
          <Text style={[styles.label, { color: tema.textSecondary }]}>
            Nominal
          </Text>
          <Text style={[styles.amount, { color: tema.textPrimary }]}>
            {formatRupiah(item.amount)}
          </Text>
        </View>

        <View style={styles.row}>
          <Text style={[styles.label, { color: tema.textSecondary }]}>
            Tanggal tagihan
          </Text>
          <Text style={[styles.value, { color: tema.textPrimary }]}>
            {formatDate(item.billedAt || item.createdAt)}
          </Text>
        </View>

        <View style={styles.row}>
          <Text style={[styles.label, { color: tema.textSecondary }]}>
            Metode pembayaran
          </Text>
          <Text style={[styles.value, { color: tema.textPrimary }]}>
            {item.paymentMethod || '-'}
          </Text>
        </View>

        <View style={styles.row}>
          <Text style={[styles.label, { color: tema.textSecondary }]}>
            Kanal pembayaran
          </Text>
          <Text style={[styles.value, { color: tema.textPrimary }]}>
            {item.paymentChannel || '-'}
          </Text>
        </View>

        <View style={styles.row}>
          <Text style={[styles.label, { color: tema.textSecondary }]}>
            Tanggal transaksi
          </Text>
          <Text style={[styles.value, { color: tema.textPrimary }]}>
            {formatDate(item.paidAt || item.createdAt)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.container, { backgroundColor: tema.canvas }]}
    >
      <Text style={[styles.title, { color: tema.textPrimary }]}>
        Riwayat Pembayaran
      </Text>

      <Text style={[styles.subtitle, { color: tema.textSecondary }]}>
        Daftar transaksi pembayaran denda praktikum.
      </Text>

      <View style={styles.filterRow}>
        <SegmentedControl
          options={PAYMENT_FILTERS}
          selectedValue={activeFilter}
          onSelect={setActiveFilter}
        />
      </View>

      <FlatList
        data={filteredPayments}
        keyExtractor={(item, index) =>
          String(item.id || item.externalId || index)
        }
        renderItem={renderPayment}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyTitle, { color: tema.textPrimary }]}>
              {loading
                ? 'Memuat Riwayat...'
                : activeFilter === 'all'
                  ? 'Belum Ada Riwayat Pembayaran'
                  : 'Tidak Ada Transaksi pada Filter Ini'}
            </Text>

            <Text style={[styles.emptyText, { color: tema.textSecondary }]}>
              {loading
                ? 'Sedang mengambil data transaksi.'
                : activeFilter === 'all'
                  ? 'Transaksi pembayaranmu akan muncul di sini.'
                  : 'Coba pilih filter status pembayaran yang lain.'}
            </Text>
          </View>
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
  filterRow: {
    marginBottom: spacing.lg,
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sessionName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  badge: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  invoice: {
    fontSize: 11,
    marginTop: spacing.sm,
  },
  divider: {
    height: 1,
    marginVertical: spacing.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
    gap: spacing.md,
  },
  label: {
    fontSize: 12,
    flex: 1,
  },
  value: {
    fontSize: 12,
    flex: 1,
    textAlign: 'right',
  },
  amount: {
    fontSize: 14,
    fontWeight: '800',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyText: {
    textAlign: 'center',
    marginTop: spacing.sm,
    fontSize: 12,
    lineHeight: 18,
  },
});
