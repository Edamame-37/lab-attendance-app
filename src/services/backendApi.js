import { auth } from '../config/firebase';

const configuredApiUrl = (
  process.env.EXPO_PUBLIC_BACKEND_API_URL ||
  process.env.EXPO_PUBLIC_PAYMENT_API_URL ||
  ''
).replace(/\/+$/, '');

export const getBackendApiUrl = () => {
  if (!configuredApiUrl) {
    throw new Error('EXPO_PUBLIC_BACKEND_API_URL belum dikonfigurasi.');
  }

  return configuredApiUrl;
};

export const backendRequest = async (
  endpoint,
  { authenticated = true, headers, ...options } = {}
) => {
  const requestHeaders = {
    'Content-Type': 'application/json',
    ...headers,
  };

  if (authenticated) {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Silakan login terlebih dahulu.');
    }

    requestHeaders.Authorization = `Bearer ${await currentUser.getIdToken()}`;
  }

  const response = await fetch(`${getBackendApiUrl()}${endpoint}`, {
    ...options,
    headers: requestHeaders,
  });
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.message || `Layanan backend gagal (HTTP ${response.status}).`);
  }

  return result;
};
