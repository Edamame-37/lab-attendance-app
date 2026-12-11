# Postman Collection VERVE API

Collection ini mendokumentasikan endpoint pada `backend/src/server.js` menggunakan Postman Collection Format v2.1.

## File

- `VERVE_API.postman_collection.json`: collection request dan test script.
- `VERVE_Development.postman_environment.json`: template environment tanpa password, token, atau secret.

## Impor dan konfigurasi

1. Impor kedua file ke Postman.
2. Aktifkan environment **VERVE Development**.
3. Sesuaikan `backendBaseUrl` dengan alamat backend yang sedang berjalan.
4. Isi current value `firebaseApiKey` dari `EXPO_PUBLIC_FIREBASE_API_KEY`.
5. Isi current value berikut hanya pada Postman lokal:
   - `praktikanPassword` untuk `testpraktikan@gmail.com`;
   - `staffPassword` untuk `testasprak@gmail.com`.
6. Jalankan folder **01 - Autentikasi Firebase**. Test script menyimpan `praktikanIdToken`, `praktikanUid`, `staffIdToken`, dan `staffUid` ke environment aktif.
7. Isi ID dokumen yang diperlukan sebelum menjalankan endpoint lain.

Jangan mengekspor ulang current value yang berisi password, Firebase ID Token, API key, atau callback token ke repository.

## Urutan aman

1. Jalankan **Health Check**.
2. Jalankan **Endpoint Tidak Ditemukan** untuk memverifikasi kontrak error global.
3. Jalankan kedua request login.
4. Periksa kembali seluruh variable ID sebelum menjalankan request dengan awalan **MUTASI**.

## Request yang mengubah state

Request dengan awalan **MUTASI** tidak aman untuk dijalankan secara massal:

- presensi dapat membuat dokumen kehadiran dan denda;
- assignment dan transfer mengubah keanggotaan lab;
- pembuatan invoice memanggil Xendit Test Mode dan mengubah data denda;
- pemeriksaan pembayaran dapat menyinkronkan status transaksi;
- dispatch notifikasi dapat mengirim remote push;
- webhook dapat mengubah status transaksi dan denda.

Gunakan data pengujian dan tinjau body request satu per satu. Jangan menjalankan seluruh collection terhadap environment produksi.

## Role akun uji

| Akun | Penggunaan collection |
| --- | --- |
| `testpraktikan@gmail.com` | Login Praktikan, presensi, pembayaran, dan notifikasi milik Praktikan. |
| `testasprak@gmail.com` | Login staf untuk endpoint Asprak/Aslab. Backend tetap memverifikasi daftar `roles` aktual dari profil Firestore. |

Pemilihan role aktif pada aplikasi tidak dikirim sebagai header API. Backend menentukan hak akses dari `users/{uid}.roles` setelah memverifikasi Firebase ID Token.
