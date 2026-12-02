const path = require('path');

require('dotenv').config({
  path: path.resolve(__dirname, '../.env'),
});

const express = require('express');
const cors = require('cors');

const { adminAuth, adminDb, FieldValue } = require('./firebaseAdmin');

const {
  createXenditInvoice,
  getXenditInvoiceById,
  verifyXenditCallbackToken,
  mapXenditStatusToPaymentStatus,
} = require('./xenditClient');

const { sendPushToUsers } = require('./pushClient');

const app = express();
const PORT = process.env.PORT || 4000;

const fines = adminDb.collection('fines');
const payments = adminDb.collection('payment_transactions');

app.use(cors());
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
    const fineRef = fines.doc(payment.fineId);
    const fineSnapshot = await transaction.get(fineRef);

    const mappedStatus = mapXenditStatusToPaymentStatus(invoice.status);

    // Status success tidak boleh berubah kembali menjadi pending/failed.
    const status = payment.status === 'success'
      ? 'success'
      : mappedStatus;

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
      },
    }).catch((err) => {
      console.warn('Gagal mengirim remote push status pembayaran:', err?.message || err);
    });
  }

  return result;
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

    const externalId = `FINE-${fineId.slice(0, 16)}-${Date.now()}`;

    const invoice = await createXenditInvoice({
      externalId,
      amount,
      description: `Pembayaran denda ${fine.sessionName || 'praktikum'}`,
      payerEmail: req.user.email || undefined,
      successRedirectUrl: process.env.XENDIT_SUCCESS_REDIRECT_URL,
      failureRedirectUrl: process.env.XENDIT_FAILURE_REDIRECT_URL,
    });

    await payments.doc(externalId).set({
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
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await fineRef.update({
      latestOrderId: externalId,
      latestInvoiceId: invoice.id,
      latestInvoiceUrl: invoice.invoice_url,
      paymentStatus: 'pending',
      updatedAt: FieldValue.serverTimestamp(),
    });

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
    return res.status(500).json({ message: 'Gagal memproses webhook.' });
  }
});

// Mengambil daftar UID praktikan aktif pada kelas sesi terkait.
async function getTargetStudentUidsForSession(sessionData) {
  const sessionClass = String(sessionData?.kelas || '').trim().toLowerCase();
  const usersSnap = await adminDb.collection('users').get();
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

// Endpoint terautentikasi untuk mengirim Remote Push Notification (FCM/Expo Push) sesuai event SRS-FT-13 & SRS-FT-24.
app.post('/api/notifications/dispatch', authenticate, async (req, res) => {
  try {
    const { type, sessionId, requestId, fineId, decision } = req.body || {};
    const roles = await getUserRoles(req.user.uid);
    const isStaff = roles.includes('asisten') || roles.includes('aslab');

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
      const targetUids = (await getTargetStudentUidsForSession(session))
        .filter((uid) => uid !== req.user.uid);

      const isOpened = type === 'session_opened';
      const summary = await sendPushToUsers(adminDb, targetUids, {
        title: isOpened ? 'Sesi Praktikum Dibuka 🔔' : 'Perubahan Jadwal Praktikum 📅',
        body: isOpened
          ? `${session.namaPraktikum || 'Praktikum'} (${session.kelas || ''}) di ${session.ruangLab || 'Lab'} telah dibuka. Segera lakukan presensi!`
          : `Jadwal ${session.namaPraktikum || 'Praktikum'} (${session.kelas || ''}) diperbarui: ${session.hari || ''}, ${session.jamMulai || ''} - ${session.jamSelesai || ''}.`,
        data: { type, sessionId },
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
      const finalDecision = decision || leave.status;
      const isApproved = finalDecision === 'approved';
      const summary = await sendPushToUsers(adminDb, [leave.studentId], {
        title: isApproved ? 'Pengajuan Izin Disetujui ✅' : 'Pengajuan Izin Ditolak ❌',
        body: `Pengajuan izin Anda untuk ${leave.sessionName || 'Praktikum'} telah ${isApproved ? 'DISETUJUI' : 'DITOLAK'} oleh asisten.`,
        data: { type: 'leave_decision', requestId, decision: finalDecision },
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
        data: { type: 'new_leave_request', requestId, sessionId: leave.sessionId || null },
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
      if (fine.studentId !== req.user.uid && !isStaff) {
        return res.status(403).json({ message: 'Akses tagihan denda ditolak.' });
      }

      const summary = await sendPushToUsers(adminDb, [fine.studentId], {
        title: 'Tagihan Denda Baru',
        body: `Tagihan denda ${fine.sessionName || 'Praktikum'} sebesar ${formatRupiah(fine.amount)} telah diterbitkan.`,
        data: { type: 'fine_created', fineId },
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
  app.listen(PORT, () => {
    console.log(`Payment backend berjalan di port ${PORT}`);
  });
}

module.exports = app;