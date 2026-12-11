import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../config/firebase';

export const CLASSES_COLLECTION = 'classes';

const cleanText = (value) => String(value ?? '').trim();

export const normalizeClassCode = (value) => cleanText(value).toUpperCase();

export const buildClassId = (code) => normalizeClassCode(code)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

export const validateClassInput = ({ code, name }) => {
  const normalizedCode = normalizeClassCode(code);
  const normalizedName = cleanText(name);
  if (!normalizedCode || normalizedCode.length > 30) {
    throw new Error('Kode kelas wajib diisi dan maksimal 30 karakter.');
  }
  if (!normalizedName || normalizedName.length > 100) {
    throw new Error('Nama kelas wajib diisi dan maksimal 100 karakter.');
  }
  const id = buildClassId(normalizedCode);
  if (!id) throw new Error('Kode kelas tidak menghasilkan ID yang valid.');
  return { id, code: normalizedCode, name: normalizedName };
};

export const subscribeToClasses = (onUpdate, onError, { activeOnly = false } = {}) => {
  const constraints = activeOnly
    ? [where('isActive', '==', true), orderBy('code', 'asc')]
    : [orderBy('code', 'asc')];
  return onSnapshot(
    query(collection(db, CLASSES_COLLECTION), ...constraints),
    (snapshot) => onUpdate(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    onError,
  );
};

export const createClass = async ({ code, name, actorUid }) => {
  if (!actorUid) throw new Error('Identitas Aslab tidak tersedia.');
  const normalized = validateClassInput({ code, name });
  await setDoc(doc(db, CLASSES_COLLECTION, normalized.id), {
    code: normalized.code,
    name: normalized.name,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedBy: actorUid,
  });
  return { success: true, id: normalized.id };
};

export const updateClass = async ({ classId, code, name, actorUid }) => {
  if (!classId || !actorUid) throw new Error('Kelas dan identitas Aslab wajib tersedia.');
  const normalized = validateClassInput({ code, name });
  if (normalized.id !== classId) {
    throw new Error('Kode kelas tidak dapat diubah karena menjadi identitas referensi sesi.');
  }
  await updateDoc(doc(db, CLASSES_COLLECTION, classId), {
    code: normalized.code,
    name: normalized.name,
    updatedAt: serverTimestamp(),
    updatedBy: actorUid,
  });
  return { success: true, id: classId };
};

export const setClassActive = async ({ classId, isActive, actorUid }) => {
  if (!classId || !actorUid) throw new Error('Kelas dan identitas Aslab wajib tersedia.');
  await updateDoc(doc(db, CLASSES_COLLECTION, classId), {
    isActive: Boolean(isActive),
    updatedAt: serverTimestamp(),
    updatedBy: actorUid,
  });
  return { success: true, id: classId, isActive: Boolean(isActive) };
};
