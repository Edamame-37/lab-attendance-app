import React, { useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import type { Auth } from 'firebase/auth';
import { auth } from '../config/firebase';
import { subscribeStudentFines } from '../services/fineService';
import {
  checkPaymentBackend,
  createFinePaymentTransaction,
  syncPaymentStatus,
} from '../services/paymentService';
import FinePaymentScreen from '../screens/praktikan/FinePaymentScreen';
import { RoleRouteGuard } from '../components/navigation/RoleRouteGuard';

type Fine = {
  id: string;
  studentId?: string;
  studentName?: string;
  studentNim?: string;
  studentClass?: string;
  sessionName?: string;
  sessionId?: string;
  lateMinutes?: number;
  amount?: number;
  paymentStatus?: string;
  latestOrderId?: string;
  createdAt?: unknown;
  billedAt?: unknown;
  [key: string]: unknown;
};

const firebaseAuth = auth as Auth;

// Menghasilkan pesan yang lebih jelas saat backend tidak terjangkau atau timeout.
const resolvePaymentErrorMessage = async (
  error: unknown,
  fallback: string
): Promise<string> => {
  const isConnectivityError =
    error instanceof Error &&
    (error.name === 'AbortError' ||
      error instanceof TypeError ||
      /tidak dapat dihubungi|waktu permintaan/i.test(error.message));

  if (isConnectivityError) {
    try {
      await checkPaymentBackend();
    } catch {
      return 'Layanan pembayaran sedang tidak dapat dihubungi. Periksa koneksi internet Anda lalu coba lagi.';
    }
  }

  return error instanceof Error ? error.message : fallback;
};

export default function TagihanDendaRoute() {
  const [fines, setFines] = useState<Fine[]>([]);
  const [loading, setLoading] = useState(Boolean(firebaseAuth.currentUser?.uid));
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    const studentId = firebaseAuth.currentUser?.uid;

    if (!studentId) {
      return;
    }

    const unsubscribe = subscribeStudentFines(
      studentId,
      (data) => {
        setFines(data as Fine[]);
        setLoading(false);
      },
      (error) => {
        console.error('Gagal mengambil tagihan:', error);
        setLoading(false);
        Alert.alert('Gagal', 'Tagihan denda tidak dapat dimuat.');
      }
    );

    return unsubscribe;
  }, []);

  const handlePay = async (fine: Fine) => {
    try {
      setPaying(true);

      const result = await createFinePaymentTransaction(fine.id);

      if (!result.invoiceUrl) {
        throw new Error('Link pembayaran tidak ditemukan.');
      }

      await Linking.openURL(result.invoiceUrl);
    } catch (error: unknown) {
      Alert.alert(
        'Pembayaran Gagal',
        await resolvePaymentErrorMessage(
          error,
          'Tidak dapat membuat pembayaran.'
        )
      );
    } finally {
      setPaying(false);
    }
  };

  const handleCheckStatus = async (fine: Fine) => {
    if (!fine.latestOrderId) {
      Alert.alert('Informasi', 'ID transaksi pembayaran tidak ditemukan.');
      return;
    }

    try {
      setPaying(true);

      const result = await syncPaymentStatus(fine.latestOrderId);

      const messages: Record<string, string> = {
        success: 'Pembayaran berhasil dikonfirmasi.',
        pending: 'Pembayaran masih menunggu konfirmasi.',
        failed: 'Pembayaran gagal atau invoice sudah kedaluwarsa.',
      };

      Alert.alert(
        'Status Pembayaran',
        messages[result.status] || 'Status pembayaran berhasil diperiksa.'
      );
    } catch (error: unknown) {
      Alert.alert(
        'Gagal Memeriksa Status',
        await resolvePaymentErrorMessage(
          error,
          'Tidak dapat memeriksa status pembayaran.'
        )
      );
    } finally {
      setPaying(false);
    }
  };

  return (
    <RoleRouteGuard allowedRole="praktikan">
      <FinePaymentScreen
        fines={fines as never[]}
        onPay={handlePay}
        onCheckStatus={handleCheckStatus}
        loading={loading || paying}
      />
    </RoleRouteGuard>
  );
}
