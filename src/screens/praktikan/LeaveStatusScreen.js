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
  const { tema } = useApp();
  const router = useRouter();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(Boolean(user?.uid));

  useEffect(() => {
    if (!user?.uid) {
      return;
    }

    const unsubscribe = subscribeStudentLeaveRequests(
      user.uid,
      (data) => {
        setRequests(data);
        setLoading(false);
      },
      (error) => {
        console.error('Gagal memuat pengajuan:', error);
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
          <Text style={[
            styles.reviewerInfo,
            { color: tema.statusHadir },
          ]}>
            Diputuskan oleh: {item.reviewedBy || '-'}
          </Text>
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
      >
        <Ionicons name="arrow-back" size={22} color={tema.textPrimary} />
        <Text style={[styles.backText, { color: tema.textPrimary }]}>
          Kembali
        </Text>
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

        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons
                name="document-text-outline"
                size={34}
                color={tema.textMuted}
              />
              <Text style={[
                styles.emptyText,
                { color: tema.textMuted },
              ]}>
                Belum ada riwayat pengajuan izin.
              </Text>
            </View>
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
  reviewerInfo: {
    fontSize: 12,
    marginTop: 8,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 8,
    fontSize: 13,
  },
});
