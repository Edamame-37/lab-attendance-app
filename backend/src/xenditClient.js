const crypto = require('crypto');

const XENDIT_API_URL = 'https://api.xendit.co';

// Membuat authorization header untuk Xendit.
function getAuthorizationHeader() {
  const secretKey = process.env.XENDIT_SECRET_KEY;

  if (!secretKey) {
    throw new Error('XENDIT_SECRET_KEY belum dikonfigurasi.');
  }

  const encoded = Buffer
    .from(`${secretKey}:`)
    .toString('base64');

  return `Basic ${encoded}`;
}

// Mengirim request ke API Xendit.
async function xenditRequest(path, options = {}) {
  const response = await fetch(`${XENDIT_API_URL}${path}`, {
    ...options,
    headers: {
      Authorization: getAuthorizationHeader(),
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.message || 'Permintaan ke Xendit gagal.'
    );
  }

  return data;
}

// Membuat invoice pembayaran denda.
async function createXenditInvoice({
  externalId,
  amount,
  description,
  payerEmail,
  successRedirectUrl,
  failureRedirectUrl,
}) {
  const payload = {
    external_id: externalId,
    amount,
    description,
    currency: 'IDR',
    invoice_duration: 86400,
  };

  if (payerEmail) {
    payload.payer_email = payerEmail;
  }

  if (successRedirectUrl) {
    payload.success_redirect_url = successRedirectUrl;
  }

  if (failureRedirectUrl) {
    payload.failure_redirect_url = failureRedirectUrl;
  }

  const data = await xenditRequest('/v2/invoices', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  return {
    id: data.id,
    external_id: data.external_id,
    invoice_url: data.invoice_url,
    amount: data.amount,
    status: data.status,
    expiry_date: data.expiry_date,
  };
}

// Mengambil informasi invoice dari Xendit.
async function getXenditInvoiceById(invoiceId) {
  return xenditRequest(
    `/v2/invoices/${encodeURIComponent(invoiceId)}`,
    { method: 'GET' }
  );
}

// Memverifikasi token webhook Xendit.
function verifyXenditCallbackToken(receivedToken, expectedToken) {
  if (
    typeof receivedToken !== 'string' ||
    typeof expectedToken !== 'string' ||
    !receivedToken ||
    !expectedToken
  ) {
    return false;
  }

  const received = Buffer.from(receivedToken);
  const expected = Buffer.from(expectedToken);

  if (received.length !== expected.length) {
    return false;
  }

  return crypto.timingSafeEqual(received, expected);
}

// Mengubah status Xendit menjadi status aplikasi.
function mapXenditStatusToPaymentStatus(xenditStatus) {
  const status = String(xenditStatus || '').toUpperCase();

  if (status === 'PAID' || status === 'SETTLED') {
    return 'success';
  }

  if (status === 'PENDING') {
    return 'pending';
  }

  return 'failed';
}

module.exports = {
  createXenditInvoice,
  getXenditInvoiceById,
  verifyXenditCallbackToken,
  mapXenditStatusToPaymentStatus,
};
