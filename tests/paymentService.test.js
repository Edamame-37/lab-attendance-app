jest.mock('../src/config/firebase', () => ({
  db: {},
}));

jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  onSnapshot: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
}));

jest.mock('../src/services/backendApi', () => ({
  backendRequest: jest.fn(),
  getBackendApiUrl: jest.fn(() => 'http://10.37.218.78:4000'),
}));

const { backendRequest } = require('../src/services/backendApi');
const { createFinePaymentTransaction } = require('../src/services/paymentService');

describe('payment service network errors', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test.each([
    'fetch failed: java.net.ConnectException: Failed to connect to localhost/127.0.0.1:4000',
    'Network request failed',
    'Failed to fetch',
  ])('menyederhanakan error koneksi native: %s', async (message) => {
    backendRequest.mockRejectedValueOnce(new Error(message));

    await expect(createFinePaymentTransaction('fine-1')).rejects.toThrow(
      'Layanan pembayaran tidak dapat dihubungi. Periksa koneksi internet Anda lalu coba lagi.'
    );
  });

  test('mempertahankan pesan error HTTP dari backend', async () => {
    backendRequest.mockRejectedValueOnce(new Error('Tagihan denda tidak ditemukan.'));

    await expect(createFinePaymentTransaction('fine-missing')).rejects.toThrow(
      'Tagihan denda tidak ditemukan.'
    );
  });
});
