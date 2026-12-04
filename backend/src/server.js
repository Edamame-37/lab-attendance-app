const path = require('path');

require('dotenv').config({
  path: path.resolve(__dirname, '../.env'),
});

const express = require('express');
const cors = require('cors');

const { adminAuth, adminDb, FieldValue, GeoPoint, Timestamp } = require('./firebaseAdmin');

const {
  createXenditInvoice,
  getXenditInvoiceById,
  verifyXenditCallbackToken,
  mapXenditStatusToPaymentStatus,
} = require('./xenditClient');

const { sendPushToUsers } = require('./pushClient');
const { canManageSession, isAsisten, isAslab } = require('./notificationAuthorization');
const { PaymentIdentityError, validateInvoiceIdentity } = require('./paymentValidation');
const {
  AttendanceValidationError,
  validateAttendanceRequest,
} = require('./attendanceValidation');
const { assignMembersToLab, transferLabMember } = require('./labMemberService');
const { startAttendanceReconciliation } = require('./attendanceReconciliation');

const app = express();
const PORT = process.env.PORT || 4000;

const fines = adminDb.collection('fines');
const payments = adminDb.collection('payment_transactions');

const allowedOrigins = String(process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error('Origin tidak diizinkan oleh kebijakan CORS.'));
  },
}));

app.use((error, _req, res, next) => {
  if (error?.message === 'Origin tidak diizinkan oleh kebijakan CORS.') {
    return res.status(403).json({ message: error.message });
  }
  return next(error);
});
app.use(express.json({ limit: '1mb' }));

// Health check.
app.get('/health', (req, res) => {
  res.json({ ok: true, provider: 'xendit-test-mode' });
});

// Verifikasi Firebase ID Token.
async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Token autentikasi tidak ditemukan.' });
    }

    const decoded = await adminAuth.verifyIdToken(header.slice(7));

    req.user = {
      uid: decoded.uid,
      email: decoded.email || null,
    };

    next();
  } catch (error) {
    return res.status(401).json({ message: 'Token autentikasi tidak valid.' });
  }
}

// Memeriksa daftar role aktif milik pengguna di Firestore.
async function getUserRoles(uid) {
  const snapshot = await adminDb.collection('users').doc(uid).get();

  if (!snapshot.exists) return [];

  const user = snapshot.data();
  if (user.accountStatus === 'suspended') return [];
  return Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : [];
}

// Memastikan akun memiliki role praktikan.
async function isPraktikan(uid) {
  const roles = await getUserRoles(uid);
  return roles.includes('praktikan');
}

function formatWibDate(nowMs) {
  const date = new Date(nowMs + 7 * 60 * 60 * 1000);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatWibTime(nowMs) {
  const date = new Date(nowMs + 7 * 60 * 60 * 1000);
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}:${String(date.getUTCSeconds()).padStart(2, '0')} WIB`;
}

app.post('/api/attendance', authenticate, async (req, res) => {
  try {
    const sessionId = String(req.body?.sessionId || '').trim();
    const location = req.body?.location;
    if (!sessionId || !location) {
      return res.status(400).json({ message: 'Sesi dan lokasi perangkat wajib disertakan.' });
    }

    const attendanceId = `${sessionId}_${req.user.uid}`;
    const userRef = adminDb.collection('users').doc(req.user.uid);
    const sessionRef = adminDb.collection('sessions').doc(sessionId);
    const attendanceRef = adminDb.collection('attendances').doc(attendanceId);
    const fineRef = fines.doc(attendanceId);
    const leaveRef = adminDb.collection('leave_requests').doc(attendanceId);

    const result = await adminDb.runTransaction(async (transaction) => {
      const [userSnapshot, sessionSnapshot, attendanceSnapshot, leaveSnapshot] = await Promise.all([
        transaction.get(userRef),
        transaction.get(sessionRef),
        transaction.get(attendanceRef),
        transaction.get(leaveRef),
      ]);
      if (!userSnapshot.exists) throw new AttendanceValidationError(403, 'Profil pengguna tidak ditemukan.');
      if (!sessionSnapshot.exists) throw new AttendanceValidationError(404, 'Sesi praktikum tidak ditemukan.');
      if (attendanceSnapshot.exists) throw new AttendanceValidationError(409, 'Anda sudah melakukan presensi pada sesi ini.');

      const profile = userSnapshot.data();
      const session = sessionSnapshot.data();
      if (!session.labId) throw new AttendanceValidationError(409, 'Sesi belum memiliki laboratorium.');
      const labRef = adminDb.collection('labs').doc(session.labId);
      const labSnapshot = await transaction.get(labRef);
      if (!labSnapshot.exists) throw new AttendanceValidationError(409, 'Laboratorium sesi tidak ditemukan.');

      const nowMs = Date.now();
      const validation = validateAttendanceRequest({
        uid: req.user.uid,
        profile,
        session,
        lab: labSnapshot.data(),
        location,
        nowMs,
      });
      const attendance = {
        id: attendanceId,
        sessionId,
        namaPraktikum: session.namaPraktikum || 'Praktikum',
        topikMateri: session.topikMateri || '',
        studentId: req.user.uid,
        studentName: profile.nama,
        studentNim: profile.nomorInduk,
        studentClass: profile.kelas || session.kelas || '',
        statusKehadiran: 'HADIR',
        isLate: validation.isLate,
        lateMinutes: validation.lateMinutes,
        attendancePunctuality: validation.isLate ? 'LATE' : 'ON_TIME',
        recordedBy: 'student',
        catatan: '',
        timestamp: FieldValue.serverTimestamp(),
        waktuPresensi: formatWibTime(nowMs),
        tanggal: formatWibDate(nowMs),
        labId: session.labId,
        location: new GeoPoint(validation.coordinates.latitude, validation.coordinates.longitude),
        locationAccuracyMeters: validation.accuracyMeters,
        distanceMeters: validation.distanceMeters,
        locationCapturedAt: Timestamp.fromMillis(validation.capturedAt),
      };
      transaction.create(attendanceRef, attendance);

      const hasApprovedLeave = leaveSnapshot.exists && leaveSnapshot.data().status === 'approved';
      let fine = null;
      if (validation.isLate && !hasApprovedLeave) {
        fine = {
          id: attendanceId,
          attendanceId,
          sessionId,
          sessionName: attendance.namaPraktikum,
          labId: session.labId,
          labName: session.ruangLab || labSnapshot.data().name || '',
          studentId: req.user.uid,
          studentName: profile.nama,
          studentNim: profile.nomorInduk,
          studentClass: attendance.studentClass,
          lateMinutes: validation.lateMinutes,
          gracePeriodMinutes: validation.gracePeriodMinutes,
          amount: validation.fineAmount,
          paymentStatus: 'pending',
          latestOrderId: null,
          latestInvoiceId: null,
          latestInvoiceUrl: null,
          paidAt: null,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        transaction.create(fineRef, fine);
      }
      return { attendance, fine, validation, hasApprovedLeave };
    });

    if (result.fine) {
      sendPushToUsers(adminDb, [req.user.uid], {
        title: 'Tagihan Denda Baru',
        body: `Tagihan denda ${result.fine.sessionName} sebesar ${formatRupiah(result.fine.amount)} telah diterbitkan.`,
        data: {
          type: 'fine_created',
          fineId: attendanceId,
          route: '/tagihan-denda',
          eventKey: `fine_created:${attendanceId}`,
        },
      }).catch((error) => console.warn('Gagal mengirim push denda:', error?.message || error));
    }

    return res.status(201).json({
      success: true,
      id: attendanceId,
      data: result.attendance,
      isLate: result.validation.isLate,
      lateMinutes: result.validation.lateMinutes,
      fineAmount: result.fine?.amount || 0,
      fineCreated: Boolean(result.fine),
      excused: result.hasApprovedLeave,
      message: result.validation.isLate
        ? result.fine
          ? `Presensi tercatat terlambat (+${result.validation.lateMinutes} menit) dan tagihan denda dibuat.`
          : 'Presensi tercatat terlambat, tetapi denda dibebaskan karena izin telah disetujui.'
        : 'Presensi berhasil dicatat tepat waktu.',
    });
  } catch (error) {
    if (error instanceof AttendanceValidationError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error('Attendance submission error:', error);
    return res.status(500).json({ success: false, message: 'Presensi tidak dapat diproses.' });
  }
});

app.post('/api/labs/:labId/members/assign', authenticate, async (req, res) => {
  try {
    const roles = await getUserRoles(req.user.uid);
    if (!isAslab(roles)) return res.status(403).json({ message: 'Hanya Aslab yang dapat mengatur anggota.' });
    const memberType = req.body?.memberType;
    if (!['students', 'asprak'].includes(memberType)) {
      return res.status(400).json({ message: 'Tipe anggota tidak valid.' });
    }
    const result = await assignMembersToLab({
      adminDb,
      FieldValue,
      labId: req.params.labId,
      candidates: req.body?.members,
      memberType,
      actorUid: req.user.uid,
    });
    return res.json(result);
  } catch (error) {
    return res.status(400).json({ message: error.message || 'Assignment anggota gagal.' });
  }
});

app.post('/api/labs/members/transfer', authenticate, async (req, res) => {
  try {
    const roles = await getUserRoles(req.user.uid);
    if (!isAslab(roles)) return res.status(403).json({ message: 'Hanya Aslab yang dapat memindahkan anggota.' });
    const result = await transferLabMember({
      adminDb,
      FieldValue,
      fromLabId: req.body?.fromLabId,
      toLabId: req.body?.toLabId,
      memberIdentifier: req.body?.memberIdentifier,
      memberType: req.body?.memberType,
      actorUid: req.user.uid,
    });
    return res.json(result);
  } catch (error) {
    return res.status(400).json({ message: error.message || 'Transfer anggota gagal.' });
  }
});

// Memformat nominal rupiah untuk pesan notifikasi.
function formatRupiah(amount) {
  return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
}

// Sinkronisasi status transaksi dan tagihan + kirim Remote Push Notification bila status berubah.
async function updatePayment(externalId, invoice) {
  const paymentRef = payments.doc(externalId);

  const result = await adminDb.runTransaction(async (transaction) => {
    const paymentSnapshot = await transaction.get(paymentRef);

    if (!paymentSnapshot.exists) return null;

    const payment = paymentSnapshot.data();
    validateInvoiceIdentity(payment, invoice, externalId);
    const fineRef = fines.doc(payment.fineId);
    const fineSnapshot = await transaction.get(fineRef);

    const mappedStatus = mapXenditStatusToPaymentStatus(invoice.status);

    // Status success tidak boleh berubah kembali menjadi pending/failed.
    const status = payment.status === 'success'
      ? 'success'
      : mappedStatus;

    if (payment.status === status && payment.xenditStatus === (invoice.status || null)) {
      return {
        ...payment,
        previousStatus: payment.status,
        unchanged: true,
      };
    }

    const update = {
      status,
      xenditStatus: invoice.status || null,
      paymentMethod: invoice.payment_method || null,
      paymentChannel: invoice.payment_channel || null,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (status === 'success' && payment.status !== 'success') {
      update.paidAt = invoice.paid_at
        ? new Date(invoice.paid_at)
        : FieldValue.serverTimestamp();
    }

    transaction.update(paymentRef, update);

    if (fineSnapshot.exists) {
      const fineUpdate = {
        paymentStatus: status,
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (status === 'success') {
        fineUpdate.paidAt = update.paidAt || FieldValue.serverTimestamp();
      }

      transaction.update(fineRef, fineUpdate);
    }

    return {
      ...payment,
      ...update,
      status,
      previousStatus: payment.status,
    };
  });

  // Kirim Remote Push Notification ke praktikan saat status pembayaran berubah (background/terminated)
  if (result && result.studentId && result.previousStatus !== result.status) {
    const sessionName = result.sessionName || 'Praktikum';
    const nominal = formatRupiah(result.amount);
    const isSuccess = result.status === 'success';
    const isPending = result.status === 'pending';

    sendPushToUsers(adminDb, [result.studentId], {
      title: isSuccess
        ? 'Pembayaran Denda Berhasil'
        : isPending
          ? 'Pembayaran Menunggu Konfirmasi'
          : 'Pembayaran Denda Gagal',
      body: isSuccess
        ? `Pembayaran denda ${sessionName} sebesar ${nominal} berhasil dikonfirmasi.`
        : isPending
          ? `Pembayaran denda ${sessionName} sebesar ${nominal} masih menunggu konfirmasi.`
          : `Pembayaran denda ${sessionName} sebesar ${nominal} gagal. Silakan coba kembali.`,
      data: {
        type: isSuccess ? 'payment_success' : isPending ? 'payment_pending' : 'payment_failed',
        externalId,
        fineId: result.fineId || null,
        status: result.status,
        route: isSuccess ? '/riwayat-pembayaran' : '/tagihan-denda',
        eventKey: `${isSuccess ? 'payment_success' : isPending ? 'payment_pending' : 'payment_failed'}:${externalId}`,
      },
    }).catch((err) => {
      console.warn('Gagal mengirim remote push status pembayaran:', err?.message || err);
    });
  }

  return result;
}

// Durasi invoice Xendit (86400 detik) dipakai sebagai fallback saat expiresAt lama belum tersimpan.
const INVOICE_DURATION_MS = 86_400_000;
// Batas waktu klaim pembuatan invoice sebelum dianggap basi dan boleh diambil alih request lain.
const CREATE_CLAIM_TIMEOUT_MS = 60_000;

class PaymentRequestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'PaymentRequestError';
    this.statusCode = statusCode;
  }
}

// Mengubah Timestamp Firestore, Date, atau string tanggal menjadi milidetik.
function toMillisValue(value) {
  if (!value) return null;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();

  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

// Menentukan batas berlaku invoice pending: expiresAt diutamakan, lalu createdAt + durasi invoice.
function resolvePaymentExpiryMs(payment) {
  const explicitExpiry = toMillisValue(payment?.expiresAt);
  if (explicitExpiry) return explicitExpiry;

  const createdAt = toMillisValue(payment?.createdAt);
  if (createdAt) return createdAt + INVOICE_DURATION_MS;

  return null;
}

// Mencari invoice pending yang masih berlaku agar transaksi tidak dibuat ganda.
async function findReusablePendingPayment(fine) {
  const orderId = fine?.latestOrderId;
  if (!orderId) return null;

  const snapshot = await payments.doc(orderId).get();
  if (!snapshot.exists) return null;

  const payment = snapshot.data();
  if (payment.status !== 'pending' || !payment.xenditInvoiceId) return null;

  const expiryMs = resolvePaymentExpiryMs(payment);
  if (expiryMs && expiryMs > Date.now()) {
    return { externalId: orderId, payment };
  }

  // Tanpa expiresAt atau sudah lewat, cek status final ke Xendit sebelum memutuskan.
  try {
    const invoice = await getXenditInvoiceById(payment.xenditInvoiceId);
    const mappedStatus = mapXenditStatusToPaymentStatus(invoice.status);
    const invoiceExpiryMs = toMillisValue(invoice.expiry_date);

    if (
      mappedStatus === 'pending' &&
      (!invoiceExpiryMs || invoiceExpiryMs > Date.now())
    ) {
      if (invoice.expiry_date) {
        await payments.doc(orderId).update({
          expiresAt: new Date(invoice.expiry_date),
          updatedAt: FieldValue.serverTimestamp(),
        }).catch(() => {});
      }

      return { externalId: orderId, payment };
    }

    if (mappedStatus !== 'pending') {
      await updatePayment(orderId, invoice);
    }

    return null;
  } catch (error) {
    // Jika verifikasi gagal, invoice lama tetap dipakai agar tidak terjadi tagihan ganda.
    console.warn(
      'Gagal memverifikasi invoice pending, invoice lama digunakan ulang:',
      error?.message || error
    );
    return { externalId: orderId, payment };
  }
}

// Melepas klaim pembuatan invoice bila pembuatan invoice gagal.
async function releasePaymentClaim(fineRef, externalId) {
  try {
    await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(fineRef);
      if (!snapshot.exists) return;
      if (snapshot.data().latestOrderId !== externalId) return;

      transaction.update(fineRef, {
        latestOrderId: null,
        latestInvoiceId: null,
        latestInvoiceUrl: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
  } catch (error) {
    console.warn('Gagal melepas klaim invoice:', error?.message || error);
  }
}

function reusePaymentResponse(payment, fallbackAmount) {
  return {
    success: true,
    externalId: payment.externalId || null,
    invoiceId: payment.xenditInvoiceId,
    invoiceUrl: payment.invoiceUrl,
    status: 'pending',
    amount: Number(payment.amount) || fallbackAmount,
  };
}

// Membuat invoice pembayaran denda.
app.post('/api/payments/create', authenticate, async (req, res) => {
  try {
    const { fineId } = req.body;

    if (!fineId || typeof fineId !== 'string') {
      return res.status(400).json({ message: 'ID tagihan tidak valid.' });
    }

    if (!(await isPraktikan(req.user.uid))) {
      return res.status(403).json({ message: 'Fitur ini hanya untuk praktikan.' });
    }

    const fineRef = fines.doc(fineId);
    const fineSnapshot = await fineRef.get();

    if (!fineSnapshot.exists) {
      return res.status(404).json({ message: 'Tagihan tidak ditemukan.' });
    }

    const fine = fineSnapshot.data();

    if (fine.studentId !== req.user.uid) {
      return res.status(403).json({ message: 'Akses tagihan ditolak.' });
    }

    if (fine.paymentStatus === 'success') {
      return res.status(400).json({ message: 'Tagihan sudah dibayar.' });
    }

    const amount = Number(fine.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: 'Nominal tagihan tidak valid.' });
    }

    // Gunakan ulang invoice pending yang masih berlaku (idempoten di sisi server).
    const reusable = await findReusablePendingPayment(fine);
    if (reusable) {
      return res.status(200).json(
        reusePaymentResponse({ ...reusable.payment, externalId: reusable.externalId }, amount)
      );
    }

    // external_id unik per percobaan pembuatan invoice.
    const externalId = `FINE-${fineId.slice(0, 16)}-${Date.now()}`;

    // Klaim atomik pada dokumen denda mencegah dua request membuat invoice bersamaan.
    const claim = await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(fineRef);

      if (!snapshot.exists) {
        throw new PaymentRequestError(404, 'Tagihan tidak ditemukan.');
      }

      const currentFine = snapshot.data();

      if (currentFine.studentId !== req.user.uid) {
        throw new PaymentRequestError(403, 'Akses tagihan ditolak.');
      }

      if (currentFine.paymentStatus === 'success') {
        throw new PaymentRequestError(400, 'Tagihan sudah dibayar.');
      }

      const currentOrderId = currentFine.latestOrderId;
      if (currentOrderId && currentOrderId !== externalId) {
        const paymentSnapshot = await transaction.get(payments.doc(currentOrderId));

        if (paymentSnapshot.exists) {
          const existingPayment = paymentSnapshot.data();
          const existingExpiryMs = resolvePaymentExpiryMs(existingPayment);

          if (
            existingPayment.status === 'pending' &&
            existingExpiryMs &&
            existingExpiryMs > Date.now()
          ) {
            return {
              reusable: {
                externalId: currentOrderId,
                payment: existingPayment,
              },
            };
          }
        } else {
          // latestOrderId tanpa dokumen transaksi menandakan request lain sedang membuat invoice.
          const updatedMs = toMillisValue(currentFine.updatedAt);
          if (
            updatedMs &&
            Date.now() - updatedMs < CREATE_CLAIM_TIMEOUT_MS
          ) {
            return { inProgress: true };
          }
        }
      }

      transaction.update(fineRef, {
        latestOrderId: externalId,
        latestInvoiceId: null,
        latestInvoiceUrl: null,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return { reserved: true };
    });

    if (claim.reusable) {
      return res.status(200).json(
        reusePaymentResponse(
          { ...claim.reusable.payment, externalId: claim.reusable.externalId },
          amount
        )
      );
    }

    if (claim.inProgress) {
      return res.status(409).json({
        message: 'Pembayaran lain sedang diproses. Silakan coba lagi beberapa saat.',
      });
    }

    let invoice;
    try {
      invoice = await createXenditInvoice({
        externalId,
        amount,
        description: `Pembayaran denda ${fine.sessionName || 'praktikum'}`,
        payerEmail: req.user.email || undefined,
        successRedirectUrl: process.env.XENDIT_SUCCESS_REDIRECT_URL,
        failureRedirectUrl: process.env.XENDIT_FAILURE_REDIRECT_URL,
      });

      if (invoice.external_id !== externalId || Number(invoice.amount) !== amount) {
        throw new PaymentIdentityError('Identitas invoice baru dari Xendit tidak cocok.');
      }
    } catch (error) {
      await releasePaymentClaim(fineRef, externalId);
      throw error;
    }

    // Simpan transaksi hanya setelah invoice Xendit valid dan klaim masih milik request ini.
    try {
      await adminDb.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(fineRef);
        const latestOrderId = snapshot.exists
          ? snapshot.data().latestOrderId
          : null;

        transaction.set(payments.doc(externalId), {
          externalId,
          xenditInvoiceId: invoice.id,
          invoiceUrl: invoice.invoice_url,
          fineId,
          sessionId: fine.sessionId || null,
          sessionName: fine.sessionName || 'Praktikum',
          labName: fine.labName || null,
          studentId: req.user.uid,
          studentName: fine.studentName || null,
          amount,
          status: 'pending',
          xenditStatus: invoice.status || 'PENDING',
          paymentMethod: null,
          paymentChannel: null,
          billedAt: fine.createdAt || FieldValue.serverTimestamp(),
          expiresAt: invoice.expiry_date ? new Date(invoice.expiry_date) : null,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (latestOrderId === externalId) {
          transaction.update(fineRef, {
            latestInvoiceId: invoice.id,
            latestInvoiceUrl: invoice.invoice_url,
            paymentStatus: 'pending',
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });
    } catch (error) {
      await releasePaymentClaim(fineRef, externalId);
      throw error;
    }

    return res.status(201).json({
      success: true,
      externalId,
      invoiceId: invoice.id,
      invoiceUrl: invoice.invoice_url,
      status: 'pending',
      amount,
    });
  } catch (error) {
    console.error('Create payment error:', error);
    if (error instanceof PaymentRequestError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return res.status(500).json({
      message: error.message || 'Gagal membuat invoice pembayaran.',
    });
  }
});

// Mengecek status pembayaran langsung dari Xendit.
app.get('/api/payments/status/:externalId', authenticate, async (req, res) => {
  try {
    const { externalId } = req.params;
    const snapshot = await payments.doc(externalId).get();

    if (!snapshot.exists) {
      return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
    }

    const payment = snapshot.data();

    if (payment.studentId !== req.user.uid) {
      return res.status(403).json({ message: 'Akses pembayaran ditolak.' });
    }

    const invoice = await getXenditInvoiceById(payment.xenditInvoiceId);
    const updated = await updatePayment(externalId, invoice);

    return res.json({
      success: true,
      externalId,
      status: updated.status,
      xenditStatus: invoice.status,
    });
  } catch (error) {
    console.error('Check payment error:', error);
    if (error instanceof PaymentIdentityError) {
      return res.status(502).json({ message: error.message });
    }
    return res.status(500).json({ message: 'Gagal memeriksa status pembayaran.' });
  }
});

// Webhook konfirmasi pembayaran Xendit.
app.post('/api/payments/webhook', async (req, res) => {
  try {
    const validToken = verifyXenditCallbackToken(
      req.headers['x-callback-token'],
      process.env.XENDIT_WEBHOOK_TOKEN
    );

    if (!validToken) {
      return res.status(401).json({ message: 'Webhook token tidak valid.' });
    }

    const { external_id: externalId, id, status } = req.body;

    if (!externalId || !id || !status) {
      return res.status(400).json({ message: 'Data webhook tidak lengkap.' });
    }

    const updated = await updatePayment(externalId, req.body);

    if (!updated) {
      return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
    }

    return res.json({ received: true, status: updated.status });
  } catch (error) {
    console.error('Webhook error:', error);
    if (error instanceof PaymentIdentityError) {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: 'Gagal memproses webhook.' });
  }
});

// Mengambil daftar UID praktikan aktif pada kelas sesi terkait.
async function getTargetStudentUidsForSession(sessionData) {
  if (Array.isArray(sessionData?.daftarPesertaIds) && sessionData.daftarPesertaIds.length > 0) {
    return [...new Set(sessionData.daftarPesertaIds.map(String).filter(Boolean))];
  }

  const sessionClass = String(sessionData?.kelas || '').trim().toLowerCase();
  if (!sessionClass) return [];

  const usersSnap = await adminDb
    .collection('users')
    .where('kelas', '==', sessionData.kelas)
    .get();
  const matched = [];

  usersSnap.forEach((docSnap) => {
    const data = docSnap.data();
    if (data.accountStatus === 'suspended') return;
    const roles = Array.isArray(data.roles) ? data.roles : data.role ? [data.role] : [];
    if (!roles.includes('praktikan')) return;
    const userClass = String(data.kelas || '').trim().toLowerCase();
    if (sessionClass && userClass === sessionClass) {
      matched.push(docSnap.id);
    }
  });

  if (matched.length === 0 && Array.isArray(sessionData?.daftarPeserta)) {
    sessionData.daftarPeserta.forEach((entry) => {
      if (typeof entry === 'string' && entry.trim()) matched.push(entry.trim());
      else if (entry?.uid) matched.push(String(entry.uid));
    });
  }

  return matched;
}

async function getLabForSession(session) {
  if (!session?.labId) return null;
  const snapshot = await adminDb.collection('labs').doc(session.labId).get();
  return snapshot.exists ? snapshot.data() : null;
}

// Endpoint terautentikasi untuk mengirim Remote Push Notification (FCM/Expo Push) sesuai event SRS-FT-13 & SRS-FT-24.
app.post('/api/notifications/dispatch', authenticate, async (req, res) => {
  try {
    const { type, sessionId, requestId, fineId, decision } = req.body || {};
    const roles = await getUserRoles(req.user.uid);
    const isStaff = isAsisten(roles) || isAslab(roles);

    if (type === 'session_opened' || type === 'schedule_changed') {
      if (!isStaff) {
        return res.status(403).json({ message: 'Hanya asisten/aslab yang dapat mengirim notifikasi sesi.' });
      }
      if (!sessionId) {
        return res.status(400).json({ message: 'sessionId wajib diisi.' });
      }

      const sessionSnap = await adminDb.collection('sessions').doc(sessionId).get();
      if (!sessionSnap.exists) {
        return res.status(404).json({ message: 'Sesi tidak ditemukan.' });
      }

      const session = sessionSnap.data();
      const lab = await getLabForSession(session);
      if (!canManageSession({ uid: req.user.uid, roles, session, lab })) {
        return res.status(403).json({ message: 'Anda tidak ditugaskan pada sesi atau laboratorium ini.' });
      }

      const targetUids = (await getTargetStudentUidsForSession(session))
        .filter((uid) => uid !== req.user.uid);

      const isOpened = type === 'session_opened';
      const summary = await sendPushToUsers(adminDb, targetUids, {
        title: isOpened ? 'Sesi Praktikum Dibuka 🔔' : 'Perubahan Jadwal Praktikum 📅',
        body: isOpened
          ? `${session.namaPraktikum || 'Praktikum'} (${session.kelas || ''}) di ${session.ruangLab || 'Lab'} telah dibuka. Segera lakukan presensi!`
          : `Jadwal ${session.namaPraktikum || 'Praktikum'} (${session.kelas || ''}) diperbarui: ${session.hari || ''}, ${session.jamMulai || ''} - ${session.jamSelesai || ''}.`,
        data: {
          type,
          sessionId,
          route: isOpened ? '/presensi-lokasi' : '/(tabs)',
          eventKey: `${type}:${sessionId}`,
        },
      });

      return res.json({ ok: true, ...summary });
    }

    if (type === 'leave_decision') {
      if (!isStaff) {
        return res.status(403).json({ message: 'Hanya asisten/aslab yang dapat mengirim notifikasi keputusan izin.' });
      }
      if (!requestId) {
        return res.status(400).json({ message: 'requestId wajib diisi.' });
      }

      const leaveSnap = await adminDb.collection('leave_requests').doc(requestId).get();
      if (!leaveSnap.exists) {
        return res.status(404).json({ message: 'Pengajuan izin tidak ditemukan.' });
      }

      const leave = leaveSnap.data();
      const sessionSnap = await adminDb.collection('sessions').doc(leave.sessionId || '').get();
      const session = sessionSnap.exists ? sessionSnap.data() : null;
      const lab = await getLabForSession(session);
      if (!canManageSession({ uid: req.user.uid, roles, session, lab })) {
        return res.status(403).json({ message: 'Anda tidak ditugaskan untuk meninjau izin ini.' });
      }

      const finalDecision = decision || leave.status;
      const isApproved = finalDecision === 'approved';
      const summary = await sendPushToUsers(adminDb, [leave.studentId], {
        title: isApproved ? 'Pengajuan Izin Disetujui ✅' : 'Pengajuan Izin Ditolak ❌',
        body: `Pengajuan izin Anda untuk ${leave.sessionName || 'Praktikum'} telah ${isApproved ? 'DISETUJUI' : 'DITOLAK'} oleh asisten.`,
        data: {
          type: 'leave_decision',
          requestId,
          decision: finalDecision,
          route: '/status-izin',
          eventKey: `leave_decision:${requestId}:${finalDecision}`,
        },
      });

      return res.json({ ok: true, ...summary });
    }

    if (type === 'new_leave_request') {
      if (!roles.includes('praktikan')) {
        return res.status(403).json({ message: 'Hanya praktikan yang dapat mengirim notifikasi pengajuan izin.' });
      }
      if (!requestId) {
        return res.status(400).json({ message: 'requestId wajib diisi.' });
      }

      const leaveSnap = await adminDb.collection('leave_requests').doc(requestId).get();
      if (!leaveSnap.exists) {
        return res.status(404).json({ message: 'Pengajuan izin tidak ditemukan.' });
      }

      const leave = leaveSnap.data();
      if (leave.studentId !== req.user.uid) {
        return res.status(403).json({ message: 'Akses pengajuan izin ditolak.' });
      }

      const assistantUids = [];
      if (leave.sessionId) {
        const sessionSnap = await adminDb.collection('sessions').doc(leave.sessionId).get();
        if (sessionSnap.exists) {
          const sessionData = sessionSnap.data();
          if (sessionData.asistenId) assistantUids.push(sessionData.asistenId);
          if (sessionData.labId) {
            const labSnap = await adminDb.collection('labs').doc(sessionData.labId).get();
            const asprakIds = labSnap.exists ? labSnap.data()?.asprakIds : [];
            if (Array.isArray(asprakIds)) assistantUids.push(...asprakIds);
          }
        }
      }

      const summary = await sendPushToUsers(adminDb, assistantUids, {
        title: 'Pengajuan Izin Baru 📝',
        body: `${leave.studentName || 'Praktikan'} mengajukan izin untuk ${leave.sessionName || 'Praktikum'}. Ketuk untuk meninjau.`,
        data: {
          type: 'new_leave_request',
          requestId,
          sessionId: leave.sessionId || null,
          route: '/review-izin',
          eventKey: `new_leave_request:${requestId}`,
        },
      });

      return res.json({ ok: true, ...summary });
    }

    if (type === 'fine_created') {
      if (!fineId) {
        return res.status(400).json({ message: 'fineId wajib diisi.' });
      }

      const fineSnap = await adminDb.collection('fines').doc(fineId).get();
      if (!fineSnap.exists) {
        return res.status(404).json({ message: 'Tagihan denda tidak ditemukan.' });
      }

      const fine = fineSnap.data();
      if (fine.studentId !== req.user.uid) {
        if (!isStaff) {
          return res.status(403).json({ message: 'Akses tagihan denda ditolak.' });
        }

        const sessionSnap = await adminDb.collection('sessions').doc(fine.sessionId || '').get();
        const session = sessionSnap.exists ? sessionSnap.data() : null;
        const lab = await getLabForSession(session);
        if (!canManageSession({ uid: req.user.uid, roles, session, lab })) {
          return res.status(403).json({ message: 'Anda tidak ditugaskan pada tagihan sesi ini.' });
        }
      }

      const summary = await sendPushToUsers(adminDb, [fine.studentId], {
        title: 'Tagihan Denda Baru',
        body: `Tagihan denda ${fine.sessionName || 'Praktikum'} sebesar ${formatRupiah(fine.amount)} telah diterbitkan.`,
        data: {
          type: 'fine_created',
          fineId,
          route: '/tagihan-denda',
          eventKey: `fine_created:${fineId}`,
        },
      });

      return res.json({ ok: true, ...summary });
    }

    return res.status(400).json({ message: 'Tipe notifikasi tidak dikenali.' });
  } catch (error) {
    console.error('Notification dispatch error:', error);
    return res.status(500).json({ message: 'Gagal mengirim remote push notification.' });
  }
});

// Endpoint tidak ditemukan.
app.use((req, res) => {
  res.status(404).json({ message: 'Endpoint tidak ditemukan.' });
});

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`Payment backend berjalan di port ${PORT}`);
  });

  // Jalankan rekonsiliasi otomatis sesi selesai agar peserta tanpa presensi tercatat TIDAK_HADIR.
  const reconciliationEnabled = process.env.ATTENDANCE_RECONCILIATION_ENABLED !== 'false';
  if (reconciliationEnabled) {
    const stopAttendanceReconciliation = startAttendanceReconciliation({
      adminDb,
      FieldValue,
      Timestamp,
      intervalMs: Number(process.env.ATTENDANCE_RECONCILIATION_INTERVAL_MS || 60_000),
    });
    server.on('close', stopAttendanceReconciliation);
  }
}

module.exports = app;
