import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';

export const getDashboardPeriodRange = (period = 'hari', referenceDate = new Date()) => {
  const end = new Date(referenceDate);
  const start = new Date(referenceDate);
  if (period === 'bulan') {
    start.setDate(1);
  } else if (period === 'minggu') {
    start.setDate(start.getDate() - 6);
  }
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

const subscribeByRange = (collectionName, timestampField, period, onUpdate, onError) => {
  const { start, end } = getDashboardPeriodRange(period);
  const rangeQuery = query(
    collection(db, collectionName),
    where(timestampField, '>=', start),
    where(timestampField, '<=', end),
    orderBy(timestampField, 'desc'),
  );
  return onSnapshot(rangeQuery, (snapshot) => {
    onUpdate(snapshot.docs.map((document) => ({ id: document.id, ...document.data() })));
  }, onError);
};

export const subscribeDashboardAttendances = (period, onUpdate, onError) => (
  subscribeByRange('attendances', 'timestamp', period, onUpdate, onError)
);

export const subscribeDashboardFines = (period, onUpdate, onError) => (
  subscribeByRange('fines', 'createdAt', period, onUpdate, onError)
);
