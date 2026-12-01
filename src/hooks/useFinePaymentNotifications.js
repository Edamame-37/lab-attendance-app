
import { useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { auth } from '../config/firebase';
import { subscribeStudentFinesRealtime } from '../services/paymentService';
import {
  notifyFineCreated,
  notifyPaymentSuccess,
  notifyPaymentFailedOrPending,
} from '../services/notificationService';

export default function useFinePaymentNotifications() {
  const { role, isAuthenticated, user } = useAuth();
  const previousFines = useRef(null);

  useEffect(() => {
    // Gunakan UID reaktif dari AuthContext dengan fallback auth.currentUser agar sinkron saat berganti akun
    const studentId = user?.uid || auth.currentUser?.uid;

    if (!isAuthenticated || role !== 'praktikan' || !studentId) {
      previousFines.current = null;
      return;
    }

    const unsubscribe = subscribeStudentFinesRealtime(
      studentId,
      (fines) => {
        if (!Array.isArray(fines)) return;

        const currentFines = new Map();

        fines.forEach((fine) => {
          if (fine.id) currentFines.set(fine.id, fine);
        });

        if (previousFines.current === null) {
          previousFines.current = currentFines;
          return;
        }

        fines.forEach((fine) => {
          const previousFine = previousFines.current.get(fine.id);

          if (!previousFine) {
            notifyFineCreated({
              sessionName: fine.sessionName || 'Praktikum',
              amount: fine.amount || 0,
              fineId: fine.id,
            });
            return;
          }

          const previousStatus = previousFine.paymentStatus || 'pending';
          const currentStatus = fine.paymentStatus || 'pending';

          if (previousStatus === currentStatus) return;

          const notificationData = {
            sessionName: fine.sessionName || 'Praktikum',
            amount: fine.amount || 0,
            externalId: fine.latestOrderId || null,
          };

          if (currentStatus === 'success') {
            notifyPaymentSuccess(notificationData);
          } else if (
            currentStatus === 'pending' ||
            currentStatus === 'failed'
          ) {
            notifyPaymentFailedOrPending({
              ...notificationData,
              status: currentStatus,
            });
          }
        });

        previousFines.current = currentFines;
      },
      (error) => {
        console.error('Gagal memantau perubahan tagihan:', error);
      }
    );

    return () => {
      unsubscribe();
      previousFines.current = null;
    };
  }, [isAuthenticated, role, user?.uid]);
}