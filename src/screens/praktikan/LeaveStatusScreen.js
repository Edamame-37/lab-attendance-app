
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';

import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { subscribeStudentLeaveRequests } from '../../services/permissionService';
import { AIBadge } from '../../components/common/AIBadge';

const getStatusBadge = (status) => {
  switch (status) {
    case 'approved':
      return {
        label: 'DISETUJUI',
        color: '#059669',
        backgroundColor: '#D1FAE5',
      };
    case 'rejected':
      return {
        label: 'DITOLAK',
        color: '#DC2626',
        backgroundColor: '#FEE2E2',
      };
    default:
      return {
        label: 'MENUNGGU',
        color: '#D97706',
        backgroundColor: '#FEF3C7',
      };
  }
};

export const LeaveStatusScreen = () => {
  const { user } = useAuth();
  const { tema } = useApp();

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
    const statusStyle = getStatusBadge(item.status);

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
          <Text style={styles.pendingInfo}>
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

  if (loading) {
    return (
      <View style={[
        styles.center,
        { backgroundColor: tema.canvas },
      ]}>
        <ActivityIndicator size="large" color={tema.accent} />
        <Text style={[
          styles.loadingText,
          { color: tema.textSecondary },
        ]}>
          Memuat riwayat izin...
        </Text>
      </View>
    );
  }

  return (
    <View style={[
      styles.container,
      { backgroundColor: tema.canvas },
    ]}>
      <Text style={[
        styles.title,
        { color: tema.textPrimary },
      ]}>
        Status Pengajuan Izin Saya
      </Text>

      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={
          <Text style={[
            styles.emptyText,
            { color: tema.textMuted },
          ]}>
            Belum ada riwayat pengajuan izin.
          </Text>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
  },
  loadingText: {
    marginTop: 8,
    fontSize: 13,
  },
  card: {
    padding: 16,
    borderRadius: 8,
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
    paddingVertical: 4,
    borderRadius: 4,
  },
  statusChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 5,
  },
  reasonText: {
    fontSize: 14,
    marginBottom: 6,
  },
  pendingInfo: {
    fontSize: 12,
    color: '#D97706',
    marginTop: 8,
  },
  reviewerInfo: {
    fontSize: 12,
    marginTop: 8,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 30,
    fontSize: 14,
  },
});