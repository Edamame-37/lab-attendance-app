import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { getAuth } from 'firebase/auth';
import { subscribeStudentPaymentTransactions } from '../services/paymentService';
import PaymentHistoryScreen from '../screens/praktikan/PaymentHistoryScreen';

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

export default function RiwayatPembayaranRoute() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const currentUser = getAuth().currentUser;

    if (!currentUser) {
      setPayments([]);
      setLoading(false);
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
    <PaymentHistoryScreen
      payments={payments}
      loading={loading}
    />
  );
}
