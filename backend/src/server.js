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

// Memastikan akun memiliki role praktikan.
async function isPraktikan(uid) {
  const snapshot = await adminDb.collection('users').doc(uid).get();

  if (!snapshot.exists) return false;

  const user = snapshot.data();
  const roles = Array.isArray(user.roles) ? user.roles : [user.role];

  return roles.includes('praktikan');
}

// Sinkronisasi status transaksi dan tagihan.
async function updatePayment(externalId, invoice) {
  const paymentRef = payments.doc(externalId);

  return adminDb.runTransaction(async (transaction) => {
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

    return { ...payment, ...update, status };
  });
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