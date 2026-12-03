class PaymentIdentityError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PaymentIdentityError';
  }
}

function validateInvoiceIdentity(payment, invoice, requestedExternalId) {
  if (!payment || !invoice) {
    throw new PaymentIdentityError('Data pembayaran atau invoice tidak tersedia.');
  }

  const storedExternalId = String(payment.externalId || requestedExternalId || '');
  const invoiceExternalId = String(invoice.external_id || '');
  const storedInvoiceId = String(payment.xenditInvoiceId || '');
  const invoiceId = String(invoice.id || '');

  if (!storedExternalId || String(requestedExternalId || '') !== storedExternalId) {
    throw new PaymentIdentityError('External ID pembayaran tidak cocok.');
  }

  if (!invoiceExternalId || invoiceExternalId !== storedExternalId) {
    throw new PaymentIdentityError('External ID invoice Xendit tidak cocok.');
  }

  if (!storedInvoiceId || !invoiceId || invoiceId !== storedInvoiceId) {
    throw new PaymentIdentityError('ID invoice Xendit tidak cocok.');
  }

  const storedAmount = Number(payment.amount);
  const invoiceAmount = Number(invoice.amount);
  if (
    !Number.isFinite(storedAmount) ||
    !Number.isFinite(invoiceAmount) ||
    storedAmount !== invoiceAmount
  ) {
    throw new PaymentIdentityError('Nominal invoice Xendit tidak cocok.');
  }

  return true;
}

module.exports = {
  PaymentIdentityError,
  validateInvoiceIdentity,
};
