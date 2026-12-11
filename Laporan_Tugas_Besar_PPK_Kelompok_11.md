# LAPORAN PENGUMPULAN TUGAS BESAR

**Mata Kuliah: Pengembangan Platform Khusus (PPK)**

| Identitas | Keterangan |
|---|---|
| **Nama Aplikasi** | **VERVE — Presensi Praktikum** |
| **Nama Kelompok** | Kelompok 11 |
| **Kelas / Tahun Akademik** | A — Gasal 2026/2027 |

## 1. Identitas Kelompok & Pembagian Beban Kerja

### 1.1 Tautan Artefak Proyek

- **Repositori GitHub:** [https://github.com/Edamame-37/lab-attendance-app](https://github.com/Edamame-37/lab-attendance-app)
- **Tautan Demo / File APK:** Belum dicantumkan pada repository.
- **Dokumentasi API (Postman):** [VERVE API Postman Collection](https://github.com/Edamame-37/lab-attendance-app/blob/main/postman/VERVE_API.postman_collection.json) — gunakan bersama [environment template](https://github.com/Edamame-37/lab-attendance-app/blob/main/postman/VERVE_Development.postman_environment.json) dan [petunjuk penggunaan](https://github.com/Edamame-37/lab-attendance-app/blob/main/postman/README.md).

### 1.2 Matriks Pembagian Tugas & Beban Kerja

Pembagian dirangkum dari dokumen Sprint 2–4, kepemilikan modul, dan implementasi pada repository. Persentase 25% per anggota digunakan sebagai pembagian merata atas rangkaian fitur utama yang saling bergantung dan harus dikonfirmasi kembali oleh seluruh anggota sebelum laporan final dikumpulkan.

| **No** | **Nama Lengkap** | **NIM** | **Peran Utama** | **Rincian Tugas & Modul yang Dikerjakan** | **Beban (%)** |
|---:|---|---|---|---|---:|
| 1 | Aufaarel Nabiil Aryadh Mecca | 24060124140206 | Mobile & Business Logic Developer | CRUD sesi dan presensi real-time; rekap kehadiran; grace period dan denda; pemfokusan sesi Asprak; dashboard operasional dan keuangan Aslab. | 25% |
| 2 | Marchella Arkhina Ratunesia | 24060124120036 | Mobile Integration & Payment Developer | Peta dan kondisi perangkat; push notification; backend Xendit Test Mode; tagihan dan riwayat pembayaran; finalisasi navigasi tiga role. | 25% |
| 3 | Rafa Azlan | 24060124140126 | Authentication, Security & Platform Developer | Firebase Authentication; validasi lokasi/radius; manajemen lab, kelas, bulk assignment, dan transfer anggota; Security Rules; backend authoritative. | 25% |
| 4 | Syair Adharian | 24060124140172 | Project Manager & AI/Permission Developer | Koordinasi proyek; pengajuan, status, dan review izin; klasifikasi alasan izin dan sentimen lokal; integrasi alur izin. | 25% |
|  | **Total Beban Kerja** |  |  |  | **100%** |

## 2. Arsitektur Sistem & Alur Kerja Per Fitur (Sprint)

### 2.1 Arsitektur Umum Sistem

VERVE merupakan aplikasi Expo/React Native dengan Expo Router. Firebase Authentication menangani identitas, sedangkan Cloud Firestore menyediakan data real-time. Operasi sensitif—presensi authoritative, assignment anggota, pembayaran, dan remote push—diproses backend Express menggunakan Firebase Admin SDK. AsyncStorage menyimpan tema, role aktif per pengguna, dan Expo Push Token terakhir milik perangkat; Firebase ID Token diperoleh dari sesi Firebase saat memanggil endpoint terproteksi.

```mermaid
flowchart LR
    User[Praktikan / Asprak / Aslab] --> Mobile[Aplikasi Mobile<br/>Expo SDK 58]
    Mobile --> Router[Expo Router<br/>Protected Routes]
    Mobile <--> Local[AsyncStorage<br/>Tema + Role Aktif + Push Token]
    Mobile <--> Auth[Firebase Authentication]
    Mobile <--> ClientDB[Firestore Client SDK]
    ClientDB --> Rules[Firestore Security Rules]
    Rules <--> Firestore[(Cloud Firestore)]
    Mobile -->|Firebase ID Token| API[Node.js + Express]
    API --> Admin[Firebase Admin SDK]
    Admin <--> Firestore
    Mobile --> Location[Expo Location]
    Mobile --> Maps[Google Maps]
    Mobile <--> Notifications[Expo Notifications]
    API --> ExpoPush[Expo Push API]
    API <--> Xendit[Xendit Test Mode]
```

Keamanan diterapkan melalui validasi form, protected route berdasarkan role, Firebase ID Token, Firestore Security Rules, pemeriksaan assignment lab, dan transaksi Firestore.

### 2.2 Rincian Fitur / Sprint

#### Fitur 1: Sprint 1 — Antarmuka, Navigasi Role, Sesi, dan Presensi Dasar

- **Deskripsi Sistem:** Sprint 1 membentuk antarmuka praktikan dan Asprak. Asprak membuka/menutup sesi, praktikan hanya dapat presensi ketika sesi dibuka dan tidak boleh dua kali, sedangkan rekap menampilkan kehadiran kepada Asprak. Implementasi akhir berkembang menjadi tiga role dengan route terproteksi.

```mermaid
flowchart TD
    A[Buka aplikasi] --> B{Sudah login?}
    B -- Tidak --> C[Login / Registrasi]
    B -- Ya --> D[Dashboard sesuai role]
    C --> D
    D --> E{Role aktif}
    E -- Asprak --> F[Buka sesi]
    E -- Praktikan --> G[Pilih sesi]
    F --> G
    G --> H{Sesi dibuka dan belum presensi?}
    H -- Ya --> I[Kirim presensi]
    H -- Tidak --> J[Tolak aksi]
    I --> K[Rekap real-time]
    F --> L[Tutup sesi]
```

#### Fitur 2: Sprint 2 — Firebase, Izin, dan AI Lokal

- **Deskripsi Sistem:** Firebase Authentication dan profil `users/{uid}` menentukan identitas, role, status akun, kelas, serta assignment. Data sesi, presensi, dan izin disinkronkan melalui Firestore. Model lokal mengklasifikasikan alasan izin sebagai informasi pendukung; keputusan akhir tetap dibuat Asprak.

```mermaid
flowchart TD
    A[Input kredensial] --> B[Firebase Authentication]
    B --> C{Berhasil?}
    C -- Tidak --> D[Tampilkan error]
    C -- Ya --> E[Muat profil Firestore]
    E --> F{Profil aktif dan valid?}
    F -- Tidak --> G[Logout dan tolak akses]
    F -- Ya --> H[Dashboard]
    H --> I[Ajukan izin]
    I --> J[Klasifikasi AI lokal]
    J --> K[Simpan status pending]
    K --> L[Review Asprak]
    L --> M[Approved / Rejected]
```

#### Fitur 3: Sprint 3 — Presensi Lokasi, Peta, dan Notifikasi

- **Deskripsi Sistem:** Expo Location mengambil koordinat perangkat. Backend memvalidasi freshness, akurasi, mock-location flag, sesi, assignment, dan jarak Haversine terhadap radius lab. Peta menampilkan lab dan pengguna. Aplikasi juga menangani permission, GPS, koneksi, serta remote push.

```mermaid
flowchart TD
    A[Pilih sesi] --> B[Minta izin lokasi]
    B --> C{Izin dan GPS tersedia?}
    C -- Tidak --> D[Tampilkan banner pemulihan]
    C -- Ya --> E[Ambil lokasi terbaru]
    E --> F[Kirim sesi + lokasi ke backend]
    F --> G{Validasi sesi, assignment,<br/>akurasi, freshness, mock, radius}
    G -- Gagal --> H[Tolak dan tampilkan alasan]
    G -- Lolos --> I[Simpan presensi]
    I --> J[Rekap + notifikasi real-time]
```

#### Fitur 4: Sprint 4 — Aslab, Denda, dan Pembayaran

- **Deskripsi Sistem:** Aslab mengelola lab, kelas, radius, grace period, denda, dan anggota. Backend menghitung keterlambatan dari waktu server. Presensi terlambat membuat satu fine secara atomik, kecuali terdapat izin approved. Pembayaran menggunakan Xendit Invoice Test Mode; nominal berasal dari Firestore dan status hanya diperbarui melalui server/webhook tervalidasi.

```mermaid
flowchart TD
    A[Presensi valid] --> B{Lewat grace period?}
    B -- Tidak --> C[Simpan ON_TIME]
    B -- Ya --> D{Izin approved?}
    D -- Ya --> E[Simpan LATE, bebas denda]
    D -- Tidak --> F[Simpan LATE + fine pending]
    F --> G[Praktikan memilih Bayar]
    G --> H[Backend verifikasi token, pemilik, nominal]
    H --> I{Invoice pending masih berlaku?}
    I -- Ya --> J[Gunakan ulang invoice]
    I -- Tidak --> K[Buat invoice Xendit]
    J --> L[Checkout]
    K --> L
    L --> M[Webhook]
    M --> N{Token dan identitas valid?}
    N -- Tidak --> O[Tolak]
    N -- Ya --> P[Update transaksi + fine]
    P --> Q[UI dan push diperbarui]
```

## 3. Dokumentasi API & Contoh Response Endpoint

Base URL dibaca dari `EXPO_PUBLIC_BACKEND_API_URL`. Endpoint terproteksi memakai:

```http
Authorization: Bearer <firebase_id_token>
Content-Type: application/json
```

Collection yang dapat langsung diimpor tersedia pada [postman/VERVE_API.postman_collection.json](https://github.com/Edamame-37/lab-attendance-app/blob/main/postman/VERVE_API.postman_collection.json). Template variabelnya tersedia pada [postman/VERVE_Development.postman_environment.json](https://github.com/Edamame-37/lab-attendance-app/blob/main/postman/VERVE_Development.postman_environment.json). Collection menyediakan login Firebase otomatis, penyimpanan ID Token pada environment aktif, request untuk seluruh endpoint backend, test status/struktur response, dan peringatan pada request yang mengubah data.

| **Role Pengujian** | **Email Akun Uji** | **Folder Collection** |
|---|---|---|
| Praktikan | `testpraktikan@gmail.com` | `01 - Autentikasi Firebase` dan `02 - Praktikan` |
| Asprak / Aslab | `testasprak@gmail.com` | `01 - Autentikasi Firebase` dan `03 - Asprak / Aslab` |

Password, Firebase ID Token, API key, dan callback token tidak disimpan dalam repository. Nilainya harus diisi sebagai current value pada environment Postman lokal. Semua ID, URL transaksi, dan data pengguna dalam contoh response berikut tetap disanitasi dan diturunkan dari kontrak source code; response runtime dapat disimpan melalui fitur **Save Response** setelah collection dijalankan pada environment pengujian.

### 3.1 Autentikasi Pengguna — Firebase Authentication SDK

Login tidak memakai endpoint Express. Aplikasi memanggil `signInWithEmailAndPassword(auth, email, password)`, lalu membaca profil `users/{uid}`. Firebase mengelola sesi; access token tidak disimpan manual di AsyncStorage.

```json
{
  "email": "praktikan@example.com",
  "password": "<kata_sandi_pengguna>"
}
```

Profil yang dibutuhkan:

```json
{
  "uid": "uid-praktikan-001",
  "email": "praktikan@example.com",
  "nama": "Praktikan Contoh",
  "nomorInduk": "24060124140001",
  "kelas": "A",
  "roles": ["praktikan"],
  "accountStatus": "active"
}
```

Profil tidak lengkap, suspended, atau tanpa role valid menyebabkan sesi diakhiri dan akses ditolak.

### 3.2 Health Check

- **Method & URL:** `GET /health`
- **Autentikasi:** Tidak diperlukan.

```json
{
  "ok": true,
  "provider": "xendit-test-mode"
}
```

### 3.3 Presensi Berbasis Lokasi

- **Method & URL:** `POST /api/attendance`
- **Aktor:** Praktikan terautentikasi.

```json
{
  "sessionId": "session-001",
  "location": {
    "latitude": -7.0501,
    "longitude": 110.4392,
    "accuracyMeters": 12.5,
    "capturedAt": 1796950800000,
    "mocked": false
  }
}
```

**Response sukses terlambat — 201:**

```json
{
  "success": true,
  "id": "session-001_uid-praktikan-001",
  "data": {
    "sessionId": "session-001",
    "studentId": "uid-praktikan-001",
    "statusKehadiran": "HADIR",
    "isLate": true,
    "lateMinutes": 8,
    "attendancePunctuality": "LATE"
  },
  "isLate": true,
  "lateMinutes": 8,
  "fineAmount": 10000,
  "fineCreated": true,
  "excused": false,
  "message": "Presensi tercatat terlambat (+8 menit) dan tagihan denda dibuat."
}
```

**Response duplikasi — 409:**

```json
{
  "success": false,
  "message": "Anda sudah melakukan presensi pada sesi ini."
}
```

Backend juga menolak lokasi di luar radius, koordinat lama, akurasi buruk, mock location, sesi tertutup, dan pengguna yang tidak terdaftar.

### 3.4 Assignment Anggota Lab

- **Method & URL:** `POST /api/labs/:labId/members/assign`
- **Aktor:** Aslab.

```json
{
  "memberType": "students",
  "members": [
    { "nomorInduk": "24060124140001" },
    { "email": "praktikan2@example.com" }
  ]
}
```

```json
{
  "success": true,
  "count": 1,
  "members": [
    {
      "uid": "uid-praktikan-001",
      "nama": "Praktikan Contoh",
      "nomorInduk": "24060124140001",
      "kelas": "A",
      "email": "praktikan@example.com"
    }
  ]
}
```

Jika pengirim bukan Aslab, backend mengembalikan `403` dengan pesan `Hanya Aslab yang dapat mengatur anggota.`

### 3.5 Transfer Anggota Antar-Lab

- **Method & URL:** `POST /api/labs/members/transfer`
- **Aktor:** Aslab.

```json
{
  "fromLabId": "lab-a",
  "toLabId": "lab-b",
  "memberIdentifier": "24060124140001",
  "memberType": "students"
}
```

```json
{
  "success": true,
  "uid": "uid-praktikan-001",
  "memberType": "students"
}
```

Daftar anggota lab asal, tujuan, dan `assignedLabIds` diperbarui dalam transaksi Firestore.

### 3.6 Membuat Invoice Denda

- **Method & URL:** `POST /api/payments/create`
- **Aktor:** Praktikan pemilik fine.

```json
{
  "fineId": "session-001_uid-praktikan-001"
}
```

**Response invoice baru — 201:**

```json
{
  "success": true,
  "externalId": "FINE-session-001_uid-p-1796950900000",
  "invoiceId": "xendit-invoice-id",
  "invoiceUrl": "https://checkout-staging.xendit.co/web/example",
  "status": "pending",
  "amount": 10000
}
```

Invoice pending yang masih berlaku digunakan ulang dengan status `200`. Request paralel yang sedang diproses ditolak sementara dengan `409`. Akses fine milik pengguna lain menghasilkan `403`.

### 3.7 Memeriksa Status Pembayaran

- **Method & URL:** `GET /api/payments/status/:externalId`
- **Aktor:** Praktikan pemilik transaksi.

```json
{
  "success": true,
  "externalId": "FINE-session-001_uid-p-1796950900000",
  "status": "success",
  "xenditStatus": "PAID"
}
```

Backend membaca status Xendit, memvalidasi identitas invoice, lalu menyinkronkan `payment_transactions` dan `fines`.

### 3.8 Webhook Xendit

- **Method & URL:** `POST /api/payments/webhook`
- **Header:** `x-callback-token: <xendit_webhook_token>`
- **Pemanggil:** Xendit.

```json
{
  "external_id": "FINE-session-001_uid-p-1796950900000",
  "id": "xendit-invoice-id",
  "status": "PAID",
  "amount": 10000,
  "payment_method": "BANK_TRANSFER",
  "payment_channel": "BCA",
  "paid_at": "2026-12-11T10:30:00.000Z"
}
```

```json
{
  "received": true,
  "status": "success"
}
```

Token salah menghasilkan `401`. Status sukses tidak boleh kembali menjadi pending/failed dan pembayaran tidak mengubah status kehadiran.

### 3.9 Remote Push Notification

- **Method & URL:** `POST /api/notifications/dispatch`
- **Tipe event:** `session_opened`, `schedule_changed`, `new_leave_request`, `leave_decision`, atau `fine_created`.

```json
{
  "type": "session_opened",
  "sessionId": "session-001"
}
```

```json
{
  "ok": true,
  "targetUsers": 30,
  "targetTokens": 28,
  "sentCount": 28,
  "removedInvalid": 0
}
```

Backend memeriksa role/assignment, menentukan penerima, menyertakan `eventKey`, dan menghapus token yang tidak terdaftar. Client memakai `eventKey` tersebut untuk mencegah notifikasi foreground dan fallback lokal tampil ganda dalam jendela deduplikasi.

### 3.10 Error Umum

```json
{ "message": "Token autentikasi tidak ditemukan." }
```

```json
{ "message": "Token autentikasi tidak valid." }
```

```json
{ "message": "Endpoint tidak ditemukan." }
```

Aplikasi menghentikan loading dan menampilkan pesan Bahasa Indonesia. Error jaringan pembayaran disederhanakan menjadi arahan untuk memeriksa koneksi dan mencoba kembali.

## 4. Bukti Implementasi & Pengujian Singkat

### 4.1 Tangkapan Layar Antarmuka

Seluruh gambar berikut merupakan screenshot runtime asli Expo Web pada viewport handphone 390 × 844 piksel. Pengambilan dilakukan melalui alur login aplikasi menggunakan akun uji untuk setiap role, tanpa frame perangkat, border browser, atau gambar generatif. Kredensial, token, dan secret tidak ditampilkan.

| **Layar Login** | **Dashboard Praktikan** | **Presensi Berbasis Lokasi** |
|---|---|---|
| <img src="assets/report/screenshot-login.png" width="240" alt="Screenshot runtime layar login VERVE" /> | <img src="assets/report/screenshot-dashboard-praktikan.png" width="240" alt="Screenshot runtime dashboard Praktikan" /> | <img src="assets/report/screenshot-presensi-lokasi.png" width="240" alt="Screenshot runtime presensi berbasis lokasi" /> |

| **Tagihan Denda Praktikan** | **Riwayat Pembayaran Praktikan** | **Dashboard Asprak** |
|---|---|---|
| <img src="assets/report/screenshot-tagihan-denda.png" width="240" alt="Screenshot runtime tagihan denda Praktikan" /> | <img src="assets/report/screenshot-riwayat-pembayaran.png" width="240" alt="Screenshot runtime riwayat pembayaran Praktikan" /> | <img src="assets/report/screenshot-dashboard-asprak.png" width="240" alt="Screenshot runtime dashboard Asprak" /> |

| **Pengelolaan Sesi Asprak** | **Dashboard Aslab** |
|---|---|
| <img src="assets/report/screenshot-kelola-sesi.png" width="240" alt="Screenshot runtime pengelolaan sesi Asprak" /> | <img src="assets/report/screenshot-dashboard-aslab.png" width="240" alt="Screenshot runtime dashboard Aslab" /> |

Screenshot ini membuktikan render dan alur role pada Expo Web. Pengujian native Maps, GPS, dan remote push pada Android/iOS tetap memerlukan development build dan perangkat fisik.

#### 4.1.1 Panduan Navigasi dan Penempatan Screenshot

Tabel berikut menjadi acuan apabila screenshot perlu diambil ulang atau diganti dengan hasil dari development build/perangkat fisik. Gunakan akun uji yang sesuai dengan role, ikuti jalur navigasi, lalu simpan gambar dengan nama file yang tercantum agar referensi pada laporan tidak perlu diubah.

| **No** | **Role / Kondisi** | **Navigasi dalam Aplikasi** | **Route** | **Konten yang Harus Terlihat** | **Nama File** | **Posisi pada Laporan** |
|---:|---|---|---|---|---|---|
| 1 | Tanpa login | Buka aplikasi atau keluar dari akun aktif. | `/login` | Logo VERVE, form email dan kata sandi, tombol **Masuk ke Akun**, serta tautan registrasi. | `screenshot-login.png` | Tabel pertama, kolom **Layar Login**. |
| 2 | Praktikan | Login sebagai Praktikan, lalu buka tab **Jadwal**. | `/(tabs)` | Identitas Praktikan, shortcut khusus Praktikan, daftar jadwal, dan tab navigasi bawah. | `screenshot-dashboard-praktikan.png` | Tabel pertama, kolom **Dashboard Praktikan**. |
| 3 | Praktikan | Dari Dashboard, tekan **Presensi Lokasi**, kemudian pilih salah satu sesi. | `/presensi-lokasi` | Daftar/pilihan sesi, status sesi, informasi laboratorium, status presensi, serta status lokasi atau radius jika tersedia. | `screenshot-presensi-lokasi.png` | Tabel pertama, kolom **Presensi Berbasis Lokasi**. |
| 4 | Praktikan | Dari Dashboard atau Profil, tekan **Tagihan Denda**. | `/tagihan-denda` | Total tagihan, daftar fine, nominal, status pembayaran, keterlambatan, dan tombol pembayaran jika masih pending. | `screenshot-tagihan-denda.png` | Tabel kedua, kolom **Tagihan Denda Praktikan**. |
| 5 | Praktikan | Dari Dashboard atau Profil, tekan **Riwayat Pembayaran**. | `/riwayat-pembayaran` | Filter status transaksi, nominal, tanggal, metode/channel, dan status pembayaran. | `screenshot-riwayat-pembayaran.png` | Tabel kedua, kolom **Riwayat Pembayaran Praktikan**. |
| 6 | Asprak | Login sebagai Asprak, lalu buka tab **Jadwal**. | `/(tabs)` | Identitas Asprak, shortcut **Kelola Sesi**, **Review Izin**, **Peta Lab**, serta jadwal yang ditugaskan. | `screenshot-dashboard-asprak.png` | Tabel kedua, kolom **Dashboard Asprak**. |
| 7 | Asprak | Dari Dashboard, tekan **Kelola Sesi**. | `/sesi` | Daftar sesi laboratorium, ringkasan kehadiran, status sesi, dan kontrol sesi yang diizinkan. | `screenshot-kelola-sesi.png` | Tabel ketiga, kolom **Pengelolaan Sesi Asprak**. |
| 8 | Aslab | Login sebagai Aslab, lalu tekan **Dashboard Lab**. | `/dashboard-aslab` | KPI laboratorium/praktikan, filter periode, ringkasan keuangan denda, status kegiatan lab, dan pintasan pengelolaan. | `screenshot-dashboard-aslab.png` | Tabel ketiga, kolom **Dashboard Aslab**. |

Urutan pengambilan yang disarankan:

1. Ambil layar login sebelum autentikasi.
2. Login sebagai Praktikan dan ambil Dashboard, Presensi Lokasi, Tagihan Denda, serta Riwayat Pembayaran.
3. Keluar, login sebagai Asprak, lalu ambil Dashboard Asprak dan Pengelolaan Sesi.
4. Keluar, login sebagai Aslab, lalu ambil Dashboard Aslab.
5. Pastikan setiap gambar hanya menampilkan data uji dan tidak memperlihatkan password, Firebase ID Token, secret Xendit, callback token, atau kredensial Firebase Admin.

### 4.2 Checklist Pengujian Fungsional

| **No** | **Fitur** | **Skenario** | **Hasil yang Diharapkan** | **Status** |
|---:|---|---|---|---|
| 1 | Lint | `npm run lint` | Tidak ada pelanggaran ESLint. | **Berhasil** |
| 2 | Typecheck | `npx tsc --noEmit` | Tidak ada error TypeScript. | **Berhasil** |
| 3 | Unit Test | Menjalankan test non-emulator dari seluruh file test yang sudah terlacak Git. | Seluruh test terlacak lulus dan hasil dapat direproduksi dari commit laporan. | **Berhasil — 28 suite, 141 test** |
| 4 | Auth & Role | Validasi profil aktif, kosong, suspended, dan role invalid. | Profil valid masuk; profil invalid ditolak. | **Berhasil — otomatis** |
| 5 | Presensi | Validasi sesi, peserta, lokasi, duplikasi, keterlambatan, denda. | Hanya request valid tersimpan; fine idempoten. | **Berhasil — otomatis** |
| 6 | Izin & AI | Klasifikasi, duplikasi izin, sorting, rekonsiliasi. | AI hanya mendukung; keputusan pada Asprak. | **Berhasil — otomatis** |
| 7 | Lab | Resolusi anggota, bulk staging, assignment, transfer. | Data lab dan profil konsisten. | **Berhasil — otomatis** |
| 8 | Pembayaran | Validasi invoice, webhook, mapping status, error jaringan. | Pemilik terverifikasi; webhook salah ditolak. | **Berhasil — otomatis** |
| 9 | Security Rules | Test melalui Firebase Emulator. | Akses lintas-role ditolak. | **Belum diverifikasi sesi ini — perlu emulator/JDK** |
| 10 | Maps & GPS | Presensi dalam/luar radius di perangkat. | Marker, permission, radius, pemulihan bekerja. | **Perlu acceptance test perangkat** |
| 11 | Remote Push | Foreground, background, terminated, deep-link. | Notifikasi satu kali dan route sesuai role. | **Perlu acceptance test perangkat** |
| 12 | Xendit E2E | Invoice, checkout, webhook HTTPS, riwayat. | Pending berubah success dan UI real-time. | **Perlu backend publik + Xendit Test Mode** |

### 4.3 Ringkasan Validasi

Validasi statis dan unit test menunjukkan implementasi inti konsisten pada level kode. Baseline file terlacak Git menghasilkan 28 suite dan 141 test lulus; test pembayaran tambahan yang masih berada di worktree tidak dihitung agar laporan dapat direproduksi dari commit. Pengujian native/eksternal belum boleh dianggap selesai hanya dari unit test. Sebelum pengumpulan final, tim perlu menambahkan APK, screenshot, response aktual Postman/log, hasil Firestore Emulator, dan acceptance test perangkat untuk Maps, GPS, remote push, serta Xendit.

### 4.4 Batasan Implementasi

- Remote push Android memerlukan development build, bukan Expo Go.
- Pembayaran memakai Xendit Test Mode dan backend HTTPS publik.
- Firestore Rules/indexes berlaku setelah deployment ke project target.
- Validasi lokasi mengurangi input buruk, tetapi tidak menjamin bebas spoofing.
- Model AI izin bersifat pendukung dan tidak menggantikan keputusan Asprak.
- Secret Xendit dan Firebase Admin hanya boleh berada di environment backend.

---

**Dokumen disusun berdasarkan implementasi repository VERVE pada 11 Desember 2026.**
