import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import {
  subscribeAllLeaveRequests,
  reviewLeaveRequest,
} from '../../services/permissionService';
import { AIBadge } from '../../components/common/AIBadge';
import { EmptyState } from '../../components/common/EmptyState';

const formatDate = (timestamp) => {
  if (!timestamp) return '-';

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleString('id-ID');
};

const getStatusLabel = (status) => {
  if (status === 'approved') return 'Disetujui';
  if (status === 'rejected') return 'Ditolak';
  return 'Menunggu';
};

export const LeaveReviewScreen = () => {
  const { role, user, userProfile } = useAuth();
  const { tema, modeTema } = useApp();
  const isDark = modeTema === 'dark';
  const router = useRouter();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [processingId, setProcessingId] = useState(null);

  useEffect(() => {
    const unsubscribe = subscribeAllLeaveRequests(
      (data) => {
        setRequests(data);
        setErrorMessage('');
        setLoading(false);
      },
      (error) => {
        console.error('Gagal memuat pengajuan:', error);
        if (error?.code === 'permission-denied') {
          setErrorMessage('Akses ditolak: Pastikan akun Anda memiliki role "asisten" dan sudah ditugaskan pada laboratorium terkait oleh Aslab.');
        } else {
          setErrorMessage(error?.message || 'Tidak dapat memuat daftar pengajuan izin.');
        }
        setLoading(false);
      },
      { role: role || 'asisten', userId: user?.uid || '' }
    );

    return () => unsubscribe();
  }, [role, user?.uid]);

  const handleReview = (requestId, decision) => {
    const isApprove = decision === 'approved';

    Alert.alert(
      'Konfirmasi Keputusan',
      isApprove
        ? 'Setujui pengajuan izin ini? Praktikan akan berstatus Tidak Hadir dengan Izin dan dibebaskan dari denda keterlambatan.'
        : 'Tolak pengajuan izin ini?',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: isApprove ? 'Setujui' : 'Tolak',
          style: isApprove ? 'default' : 'destructive',
          onPress: async () => {
            setProcessingId(requestId);

            try {
              await reviewLeaveRequest(
                requestId,
                decision,
                userProfile?.nama,
                user?.uid
              );

              Alert.alert(
                'Berhasil',
                `Pengajuan berhasil ${isApprove ? 'disetujui' : 'ditolak'}.`
              );
            } catch (error) {
              console.error('Gagal menyimpan keputusan:', error);
              Alert.alert(
                'Gagal',
                error.message || 'Keputusan tidak dapat disimpan.'
              );
            } finally {
              setProcessingId(null);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }) => {
    const isPending = item.status === 'pending';
    const isProcessing = processingId === item.id;

    const statusColor =
      item.status === 'approved'
        ? tema.statusHadir || '#059669'
        : item.status === 'rejected'
          ? '#DC2626'
          : tema.statusSakit || '#D97706';

    const statusBackground =
      item.status === 'approved'
        ? tema.statusHadirSurface || '#ECFDF5'
        : item.status === 'rejected'
          ? 'rgba(220, 38, 38, 0.12)'
          : tema.statusSakitSurface || '#FFFBEB';

    return (
      <View style={[
        styles.card,
        { backgroundColor: tema.surface, borderColor: tema.border },
      ]}>
        <View style={styles.headerRow}>
          <View style={styles.studentInfo}>
            <Text style={[styles.studentName, { color: tema.textPrimary }]}>
              {item.studentName || 'Nama tidak tersedia'}
            </Text>
            <Text style={[styles.studentNim, { color: tema.textSecondary }]}>
              NIM: {item.studentNim || '-'}
            </Text>
          </View>

          <View style={[styles.statusBadge, { backgroundColor: statusBackground }]}>
            <Text style={[styles.statusText, { color: statusColor }]}>
              {getStatusLabel(item.status)}
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: tema.border }]} />

        <Text style={[styles.label, { color: tema.textSecondary }]}>
          Sesi Praktikum
        </Text>
        <Text style={[styles.sessionInfo, { color: tema.textPrimary }]}>
          {item.sessionName || '-'}
        </Text>

        <Text style={[styles.label, { color: tema.textSecondary }]}>
          Alasan Izin
        </Text>
        <View style={[
          styles.reasonBox,
          { backgroundColor: tema.surfaceRaised, borderColor: tema.border },
        ]}>
          <Text style={[styles.reasonText, { color: tema.textPrimary }]}>
            {item.reason || 'Alasan tidak tersedia'}
          </Text>
        </View>

        <Text style={[styles.label, { color: tema.textSecondary }]}>
          Klasifikasi AI
        </Text>
        <AIBadge
          category={item.aiCategory}
          experimental={item.aiExperimental}
        />

        {isPending ? (
          <View style={[styles.actionRow, { borderTopColor: tema.border }]}>
            {isProcessing ? (
              <ActivityIndicator color={tema.accent} />
            ) : (
              <>
                <TouchableOpacity
                  style={styles.rejectButton}
                  onPress={() => handleReview(item.id, 'rejected')}
                >
                  <Text style={styles.rejectText}>Tolak</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.approveButton, { backgroundColor: tema.accent }]}
                  onPress={() => handleReview(item.id, 'approved')}
                >
                  <Text style={styles.approveText}>Setujui</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : (
          <View style={[styles.reviewInfo, { borderTopColor: tema.border }]}>
            {item.status === 'approved' && (
              <Text style={[styles.excusedText, { color: tema.accentText }]}>
                Tidak Hadir dengan Izin — Bebas denda keterlambatan.
              </Text>
            )}
            <Text style={[styles.reviewInfoText, { color: tema.textSecondary }]}>
              Diputuskan oleh: {item.reviewedBy || '-'}
            </Text>
            <Text style={[styles.reviewInfoText, { color: tema.textSecondary }]}>
              {formatDate(item.reviewedAt)}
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
          Pemeriksaan Izin
        </Text>
        <Text style={[styles.navSubtitle, { color: tema.textSecondary }]}>
          Periksa dan berikan keputusan izin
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
            <Text style={[styles.loadingText, { color: tema.textSecondary }]}>
              Memuat daftar pengajuan izin...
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
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : 'rgba(220, 38, 38, 0.12)',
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
                title="Belum Ada Pengajuan Izin"
                description="Pengajuan izin dari praktikan pada laboratorium yang Anda kelola akan tampil secara real-time di sini."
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
  },
  loadingText: {
    marginTop: 8,
    fontSize: 13,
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  studentInfo: {
    flex: 1,
    marginRight: 8,
  },
  studentName: {
    fontSize: 14,
    fontWeight: '700',
  },
  studentNim: {
    fontSize: 11,
    marginTop: 4,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 5,
  },
  sessionInfo: {
    fontSize: 13,
    fontWeight: '600',
  },
  reasonBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  reasonText: {
    fontSize: 13,
    lineHeight: 19,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    borderTopWidth: 1,
    marginTop: 13,
    paddingTop: 12,
    gap: 9,
  },
  rejectButton: {
    backgroundColor: 'rgba(220, 38, 38, 0.12)',
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 8,
  },
  rejectText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '700',
  },
  approveButton: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 8,
  },
  approveText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  reviewInfo: {
    borderTopWidth: 1,
    marginTop: 13,
    paddingTop: 10,
  },
  reviewInfoText: {
    fontSize: 11,
    marginTop: 4,
  },
  excusedText: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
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
