const {
  PaymentIdentityError,
  validateInvoiceIdentity,
} = require('../backend/src/paymentValidation');

describe('Xendit invoice identity validation', () => {
  const payment = {
    externalId: 'FINE-1',
    xenditInvoiceId: 'invoice-1',
    amount: 10000,
  };
  const invoice = {
    external_id: 'FINE-1',
    id: 'invoice-1',
    amount: 10000,
    status: 'PAID',
  };

  test('menerima invoice yang identitas dan nominalnya cocok', () => {
    expect(validateInvoiceIdentity(payment, invoice, 'FINE-1')).toBe(true);
  });

  test.each([
    [{ ...invoice, external_id: 'FINE-LAIN' }, 'external ID'],
    [{ ...invoice, id: 'invoice-lain' }, 'invoice ID'],
    [{ ...invoice, amount: 9999 }, 'nominal'],
  ])('menolak mismatch %s', (invalidInvoice) => {
    expect(() => validateInvoiceIdentity(payment, invalidInvoice, 'FINE-1'))
      .toThrow(PaymentIdentityError);
  });
});
