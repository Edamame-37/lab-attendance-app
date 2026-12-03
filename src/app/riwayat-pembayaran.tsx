import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import type { Auth } from 'firebase/auth';
import { auth } from '../config/firebase';
import { subscribeStudentPaymentTransactions } from '../services/paymentService';
import PaymentHistoryScreen from '../screens/praktikan/PaymentHistoryScreen';
import { RoleRouteGuard } from '../components/navigation/RoleRouteGuard';

type Payment = {
  id: string;
  externalId?: string;
  xenditInvoiceId?: string;
  sessionName?: string;
  amount?: number;
  status?: string;
  paymentMethod?: string | null;
  paymentChannel?: string | null;
  createdAt?: any;
  paidAt?: any;
};

const firebaseAuth = auth as Auth;

export default function RiwayatPembayaranRoute() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(Boolean(firebaseAuth.currentUser));

  useEffect(() => {
    const currentUser = firebaseAuth.currentUser;

    if (!currentUser) {
      return;
    }

    const unsubscribe = subscribeStudentPaymentTransactions(
      currentUser.uid,
      (data: Payment[]) => {
        setPayments(data as Payment[]);
        setLoading(false);
      },
      (error: Error) => {
        console.error('Gagal mengambil riwayat pembayaran:', error);
        setLoading(false);

        Alert.alert(
          'Riwayat Pembayaran',
          'Gagal memuat riwayat pembayaran. Periksa koneksi atau izin akses Firestore.'
        );
      }
    );

    return unsubscribe;
  }, []);

  return (
    <RoleRouteGuard allowedRole="praktikan">
      <PaymentHistoryScreen
        payments={payments}
        loading={loading}
      />
    </RoleRouteGuard>
  );
}
