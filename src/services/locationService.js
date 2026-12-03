/**
 * Service lokasi perangkat untuk presensi berbasis radius.
 * Seluruh operasi pada file ini menggunakan Expo Location, bukan Firebase.
 */
import * as Location from 'expo-location';

// Lokasi yang berumur lebih dari satu menit dianggap tidak layak untuk validasi presensi.
const LOCATION_MAX_AGE_MS = 60_000;
// Akurasi di atas 50 meter ditolak untuk mengurangi false-positive area lab.
export const MAX_LOCATION_ACCURACY_METERS = 50;

/** Error terstruktur agar UI dapat membedakan penyebab kegagalan lokasi. */
export class LocationServiceError extends Error {
  constructor(code, message) {
    // Meneruskan pesan ke class Error bawaan.
    super(message);
    // Menetapkan nama error agar mudah dikenali pada log.
    this.name = 'LocationServiceError';
    // Menyimpan kode stabil untuk kebutuhan branching di caller.
    this.code = code;
  }
}

/**
 * Membersihkan dan memvalidasi pasangan latitude/longitude.
 * @returns {{latitude: number, longitude: number}} koordinat numerik tervalidasi.
 */
export const validateCoordinates = (latitude, longitude) => {
  // Nilai null/undefined berarti salah satu koordinat belum diberikan.
  if (
    latitude === null ||
    latitude === undefined ||
    longitude === null ||
    longitude === undefined
  ) {
    throw new LocationServiceError(
      'invalid-coordinates',
      'Koordinat latitude dan longitude wajib diisi.'
    );
  }

  // Mendukung input desimal dengan koma dari form ber-locale Indonesia.
  const cleanLatStr = String(latitude).trim().replace(',', '.');
  const cleanLngStr = String(longitude).trim().replace(',', '.');

  // String kosong tetap invalid meskipun dapat dikonversi Number menjadi nol.
  if (cleanLatStr === '' || cleanLngStr === '') {
    throw new LocationServiceError(
      'invalid-coordinates',
      'Koordinat latitude dan longitude tidak boleh kosong.'
    );
  }

  // Mengubah nilai bersih menjadi number untuk pemeriksaan rentang geografis.
  const parsedLatitude = Number(cleanLatStr);
  const parsedLongitude = Number(cleanLngStr);

  // Latitude valid pada -90..90 dan longitude pada -180..180.
  if (
    !Number.isFinite(parsedLatitude) ||
    !Number.isFinite(parsedLongitude) ||
    parsedLatitude < -90 ||
    parsedLatitude > 90 ||
    parsedLongitude < -180 ||
    parsedLongitude > 180
  ) {
    throw new LocationServiceError(
      'invalid-coordinates',
      'Koordinat lokasi tidak valid. Latitude harus antara -90 dan 90, Longitude antara -180 dan 180.'
    );
  }

  // Mengembalikan bentuk koordinat standar yang digunakan seluruh service.
  return { latitude: parsedLatitude, longitude: parsedLongitude };
};

/** Menghitung jarak dua koordinat dalam meter dengan rumus Haversine. */
export const calculateDistanceMeters = (origin, destination) => {
  // Memvalidasi kedua titik sebelum kalkulasi trigonometri.
  const from = validateCoordinates(origin?.latitude, origin?.longitude);
  const to = validateCoordinates(destination?.latitude, destination?.longitude);
  // Radius bumi rata-rata dalam meter.
  const earthRadiusMeters = 6_371_000;
  // Fungsi trigonometri JavaScript menggunakan radian.
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  // Menghitung delta dan posisi latitude dalam radian.
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);

  // Komponen Haversine menangani kelengkungan bumi untuk jarak dua titik.
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  // Mengubah sudut pusat bumi menjadi jarak linear dalam meter.
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(haversine));
};

/** DEVICE API: Membaca status permission lokasi foreground tanpa meminta ulang. */
export const getForegroundPermissionStatus = async () => {
  const permission = await Location.getForegroundPermissionsAsync();
  return permission.status;
};

/** DEVICE API: Meminta permission lokasi foreground dan memastikan hasilnya granted. */
export const requestForegroundLocationPermission = async () => {
  const permission = await Location.requestForegroundPermissionsAsync();
  // Menghentikan flow jika pengguna menolak permission.
  if (permission.status !== Location.PermissionStatus.GRANTED) {
    throw new LocationServiceError(
      'permission-denied',
      'Izin lokasi diperlukan untuk melakukan presensi.'
    );
  }
  // Mengembalikan response lengkap untuk caller yang memerlukan metadata permission.
  return permission;
};

/** DEVICE API: Mengambil lokasi terbaru yang cukup akurat untuk presensi. */
export const getCurrentDeviceLocation = async () => {
  // GPS/location service harus aktif sebelum permission atau koordinat diperiksa.
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  if (!servicesEnabled) {
    throw new LocationServiceError(
      'services-disabled',
      'Layanan lokasi perangkat belum aktif. Aktifkan GPS lalu coba lagi.'
    );
  }

  // Membaca permission yang sudah ada agar dialog tidak muncul tanpa kebutuhan.
  let permissionStatus = await getForegroundPermissionStatus();
  // Meminta permission hanya ketika status saat ini belum granted.
  if (permissionStatus !== Location.PermissionStatus.GRANTED) {
    const permission = await requestForegroundLocationPermission();
    permissionStatus = permission.status;
  }

  // Guard tambahan untuk status yang tetap tidak granted setelah request.
  if (permissionStatus !== Location.PermissionStatus.GRANTED) {
    throw new LocationServiceError(
      'permission-denied',
      'Izin lokasi diperlukan untuk melakukan presensi.'
    );
  }

  // DEVICE API: Meminta posisi dengan mode akurasi tinggi.
  const result = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });
  // Menormalisasi koordinat dan metadata hasil sensor.
  const coordinates = validateCoordinates(
    result.coords.latitude,
    result.coords.longitude
  );
  // Timestamp invalid menggunakan waktu sekarang sebagai fallback defensif.
  const capturedAt = Number(result.timestamp) || Date.now();
  const accuracyMeters = Number(result.coords.accuracy);

  // Menolak cache lokasi lama atau timestamp perangkat yang terlalu jauh di masa depan.
  if (Date.now() - capturedAt > LOCATION_MAX_AGE_MS || capturedAt > Date.now() + 5_000) {
    throw new LocationServiceError(
      'stale-location',
      'Lokasi perangkat sudah kedaluwarsa. Perbarui lokasi dan coba kembali.'
    );
  }

  // Sensor wajib memberikan angka akurasi non-negatif.
  if (!Number.isFinite(accuracyMeters) || accuracyMeters < 0) {
    throw new LocationServiceError(
      'accuracy-unavailable',
      'Akurasi lokasi tidak tersedia. Pindah ke area terbuka lalu perbarui lokasi.'
    );
  }

  // Presensi hanya dilanjutkan ketika akurasi memenuhi batas aplikasi.
  if (accuracyMeters > MAX_LOCATION_ACCURACY_METERS) {
    throw new LocationServiceError(
      'accuracy-too-low',
      `Akurasi lokasi masih ${Math.round(accuracyMeters)} meter. Diperlukan akurasi maksimal ${MAX_LOCATION_ACCURACY_METERS} meter.`
    );
  }

  // Caller menerima koordinat beserta kualitas dan waktu pengambilan.
  return {
    ...coordinates,
    accuracyMeters,
    capturedAt,
    mocked: result.mocked === true,
  };
};

/** Mengubah error teknis lokasi menjadi pesan yang aman ditampilkan pada pengguna. */
export const formatLocationError = (error) => {
  // Error service sudah memiliki pesan domain yang siap ditampilkan.
  if (error instanceof LocationServiceError) {
    return error.message;
  }

  // Menormalisasi error vendor/device yang tidak memiliki bentuk konsisten.
  const message = error?.message || '';
  // Memberikan instruksi yang lebih berguna untuk error permission.
  if (message.toLowerCase().includes('permission')) {
    return 'Izin lokasi ditolak. Aktifkan izin lokasi dari pengaturan perangkat.';
  }

  // Mempertahankan pesan asli bila tersedia, atau memakai fallback generik.
  return message || 'Lokasi perangkat tidak dapat diperoleh.';
};
