import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { subscribeStudentLeaveRequests } from '../../services/permissionService';
import { AIBadge } from '../../components/common/AIBadge';
import { EmptyState } from '../../components/common/EmptyState';

const formatDate = (timestamp) => {
  if (!timestamp) return '';
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('id-ID');
};

const getStatusBadge = (status, tema) => {
  switch (status) {
    case 'approved':
      return {
        label: 'DISETUJUI',
        color: tema.statusHadir,
        backgroundColor: tema.statusHadirSurface,
      };
    case 'rejected':
      return {
        label: 'DITOLAK',
        color: '#DC2626',
        backgroundColor: 'rgba(220, 38, 38, 0.12)',
      };
    default:
      return {
        label: 'MENUNGGU',
        color: tema.statusSakit,
        backgroundColor: tema.statusSakitSurface,
      };
  }
};

export const LeaveStatusScreen = () => {
  const { user } = useAuth();
  const { tema, modeTema } = useApp();
  const isDark = modeTema === 'dark';
  const router = useRouter();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(Boolean(user?.uid));
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!user?.uid) {
      return;
    }

    const unsubscribe = subscribeStudentLeaveRequests(
      user.uid,
      (data) => {
        setRequests(data);
        setErrorMessage('');
        setLoading(false);
      },
      (error) => {
        console.error('Gagal memuat pengajuan:', error);
        setErrorMessage(
          error?.message ||
            'Riwayat pengajuan izin tidak dapat dimuat. Periksa koneksi internet Anda.'
        );
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid]);

  const renderItem = ({ item }) => {
    const statusStyle = getStatusBadge(item.status, tema);

    return (
      <View style={[
        styles.card,
        {
          backgroundColor: tema.surface,
          borderColor: tema.border,
        },
      ]}>
        <View style={styles.rowBetween}>
          <Text style={[
            styles.sessionTitle,
            { color: tema.textPrimary },
          ]}>
            {item.sessionName || 'Sesi Praktikum'}
          </Text>

          <View
            style={[
              styles.statusChip,
              { backgroundColor: statusStyle.backgroundColor },
            ]}
          >
            <Text style={[styles.statusChipText, { color: statusStyle.color }]}>
              {statusStyle.label}
            </Text>
          </View>
        </View>

        <Text style={[
          styles.sectionLabel,
          { color: tema.textSecondary },
        ]}>
          Alasan izin
        </Text>

        <Text style={[
          styles.reasonText,
          { color: tema.textSecondary },
        ]}>
          {item.reason || '-'}
        </Text>

        <AIBadge
          category={item.aiCategory}
          experimental={item.aiExperimental}
        />

        {item.status === 'pending' ? (
          <Text style={[styles.pendingInfo, { color: tema.statusSakit }]}>
            Pengajuan sedang menunggu verifikasi Asisten.
          </Text>
        ) : (
          <View style={styles.decisionFooter}>
            {item.status === 'approved' ? (
              <Text style={[styles.excusedInfo, { color: tema.accentText }]}>
                Tidak Hadir dengan Izin — Bebas denda keterlambatan.
              </Text>
            ) : null}
            <Text
              style={[
                styles.reviewerInfo,
                {
                  color:
                    item.status === 'rejected'
                      ? (isDark ? '#F87171' : '#DC2626')
                      : tema.statusHadir,
                },
              ]}
            >
              Diputuskan oleh: {item.reviewedBy || '-'}
              {formatDate(item.reviewedAt) ? ` · ${formatDate(item.reviewedAt)}` : ''}
            </Text>
          </View>
        )}
      </View>
    );
  };

  const header = (
    <View style={[
      styles.navHeader,
      { backgroundColor: tema.surface, borderBottomColor: tema.border },
    ]}>
      <TouchableOpacity
        style={styles.backBtn}
        onPress={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(tabs)');
          }
        }}
        accessibilityRole="button"
        accessibilityLabel="Kembali"
      >
        <Ionicons name="arrow-back" size={22} color={tema.textPrimary} />
      </TouchableOpacity>

      <View style={styles.navTitleWrap}>
        <Text style={[styles.navTitle, { color: tema.textPrimary }]}>
          Status Pengajuan Izin
        </Text>
        <Text style={[styles.navSubtitle, { color: tema.textSecondary }]}>
          Pantau keputusan pengajuan izin
        </Text>
      </View>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView
        edges={['top', 'right', 'bottom', 'left']}
        style={[styles.safeArea, { backgroundColor: tema.canvas }]}
      >
        <View style={[styles.container, { backgroundColor: tema.canvas }]}>
          {header}
          <View style={styles.center}>
            <ActivityIndicator size="large" color={tema.accent} />
            <Text style={[
              styles.loadingText,
              { color: tema.textSecondary },
            ]}>
              Memuat riwayat izin...
            </Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: tema.canvas }]}
    >
      <View style={[styles.container, { backgroundColor: tema.canvas }]}>
        {header}

        {errorMessage ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : 'rgba(220, 38, 38, 0.1)',
                borderColor: isDark ? 'rgba(248, 113, 113, 0.45)' : '#DC2626',
              },
            ]}
          >
            <Ionicons
              name="alert-circle-outline"
              size={18}
              color={isDark ? '#F87171' : '#DC2626'}
            />
            <Text style={[styles.errorText, { color: isDark ? '#FCA5A5' : '#DC2626' }]}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            !errorMessage ? (
              <EmptyState
                iconName="document-text-outline"
                title="Belum Ada Riwayat Izin"
                description="Pengajuan izin yang Anda kirim akan muncul secara real-time di sini beserta kategori AI dan keputusan Asisten."
              />
            ) : null
          }
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  navHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
  navTitleWrap: {
    flex: 1,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  navSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  loadingText: {
    marginTop: 8,
    fontSize: 13,
  },
  list: {
    padding: 16,
    paddingBottom: 40,
    flexGrow: 1,
  },
  card: {
    padding: 14,
    borderRadius: 14,
    marginBottom: 12,
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sessionTitle: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  statusChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 5,
  },
  reasonText: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 6,
  },
  pendingInfo: {
    fontSize: 12,
    marginTop: 8,
  },
  decisionFooter: {
    marginTop: 8,
    gap: 4,
  },
  excusedInfo: {
    fontSize: 11,
    fontWeight: '600',
  },
  reviewerInfo: {
    fontSize: 12,
    fontWeight: '600',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginHorizontal: 16,
    marginTop: 12,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
});
