# Presensi Praktikum Mobile

Aplikasi presensi laboratorium berbasis React Native dan Expo SDK 58. Sistem mengintegrasikan autentikasi Firebase, pengelolaan laboratorium dan sesi praktikum untuk tiga peran, presensi berbasis lokasi, rekap real-time, pengajuan izin, klasifikasi alasan izin lokal AI (serta kompatibilitas EDOM), denda keterlambatan, serta pembayaran Xendit Test Mode.

## Daftar Isi

- [Ringkasan](#ringkasan)
- [Peran Pengguna](#peran-pengguna)
- [Auth dan Otorisasi](#auth-dan-otorisasi)
- [Fitur per Sprint](#fitur-per-sprint)
- [Arsitektur dan Alur Utama](#arsitektur-dan-alur-utama)
- [Teknologi](#teknologi)
- [Struktur Proyek](#struktur-proyek)
- [Konfigurasi Environment](#konfigurasi-environment)
- [Menjalankan Proyek](#menjalankan-proyek)
- [Validasi](#validasi)
- [Firebase dan EAS](#firebase-dan-eas)
- [Batasan Implementasi](#batasan-implementasi)
- [Dokumentasi Proyek](#dokumentasi-proyek)

## Ringkasan

Aplikasi dikembangkan dalam empat sprint:

1. **Sprint 1 — Antarmuka dan alur dasar:** navigasi utama, jadwal sesi, presensi, rekap, profil, dan sistem tema.
2. **Sprint 2 — Firebase dan AI:** autentikasi, sinkronisasi Firestore, pengajuan izin, review asisten, dan klasifikasi alasan izin AI lokal (serta kompatibilitas EDOM).
3. **Sprint 3 — Lokasi dan perangkat:** presensi berbasis radius, pengelolaan lokasi laboratorium, peta interaktif, permission perangkat, dan fondasi notifikasi.
4. **Sprint 4 — Aslab, denda, dan pembayaran:** role Aslab, bulk insert dan transfer anggota lab, dashboard operasional, grace period, denda keterlambatan, serta pembayaran Xendit melalui backend terverifikasi.

Data produksi aplikasi menggunakan Firebase Authentication dan Cloud Firestore. Identitas pengguna berasal dari dokumen `users/{uid}`, sedangkan role aktif hanya dapat dipilih dari role yang telah diberikan kepada akun tersebut.

## Peran Pengguna

| Peran | Akses Utama |
|---|---|
| Praktikan | Melihat sesi, melakukan presensi berbasis lokasi, mengajukan izin, melihat tagihan, membayar denda, membuka riwayat pembayaran, dan melihat peta laboratorium. |
| Asisten Praktikum (Asprak) | Mengelola sesi pada laboratorium yang ditugaskan, membuka atau menutup sesi, melihat rekap kehadiran, serta memproses pengajuan izin. |
| Asisten Laboratorium (Aslab) | Mengelola konfigurasi dan anggota laboratorium, melakukan bulk insert dan transfer anggota, serta memantau dashboard operasional dan keuangan denda. |

Dokumen pengguna mendukung satu atau beberapa role resmi:

```json
{
  "uid": "firebase-auth-uid",
  "email": "user@example.com",
  "nama": "Nama Pengguna",
  "nomorInduk": "21120122140001",
  "kelas": "TI-3A",
  "role": "praktikan",
  "roles": ["praktikan", "asisten", "aslab"],
  "accountStatus": "active"
}
```

Field `roles` harus diprovisikan melalui Firebase Console atau backend administratif tepercaya. Pengguna tidak dapat menambahkan role miliknya sendiri melalui aplikasi.

## Auth dan Otorisasi

Firebase Authentication menentukan identitas login, sedangkan `users/{uid}` menentukan profil, status akun, dan role yang diizinkan. Role aktif hanya disimpan sebagai preferensi lokal dan tidak dapat memberikan akses di luar `roles`.

Route publik, route akun aktif, dan route khusus `praktikan`, `asisten`, serta `aslab` dipisahkan melalui protected routes Expo Router. Firestore Security Rules tetap menjadi enforcement boundary untuk setiap operasi data. Matriks akses, skema field, diagram auth, serta user flow praktikan dan asisten tersedia di [docs/USER_FLOWS_AND_AUTH.md](./docs/USER_FLOWS_AND_AUTH.md).

## Fitur per Sprint

Status pada tabel menunjukkan cakupan implementasi fitur, bukan hasil acceptance test production.

### Sprint 1 — Antarmuka dan Alur Dasar

| Modul | Fitur | Peran | Implementasi | Status | Berkas Utama |
|---|---|---|---|---|---|
| S1-01 | Dashboard dan jadwal sesi | Praktikan, Asisten | Menampilkan daftar sesi dan pintasan menu sesuai role aktif. | Tersedia | `src/app/(tabs)/index.tsx` |
| S1-02 | Navigasi tab | Praktikan, Asisten | Navigasi Jadwal, Presensi, Rekap, dan Profil menggunakan Expo Router. | Tersedia | `src/app/(tabs)/_layout.tsx` |
| S1-03 | Presensi | Praktikan | Menyediakan pintasan menuju alur presensi resmi berbasis lokasi. | Tersedia | `src/app/(tabs)/presensi.tsx` |
| S1-04 | Rekap kehadiran | Asisten | Memilih sesi dan memantau daftar serta statistik presensi secara real-time. | Tersedia | `src/app/(tabs)/rekap.tsx`, `src/features/rekap/RekapPresensiView.tsx` |
| S1-05 | Profil dan preferensi | Praktikan, Asisten | Menampilkan identitas Firebase, role yang tersedia, tema, dan aksi logout. | Tersedia | `src/app/(tabs)/profil.tsx` |
| S1-06 | Design system | Praktikan, Asisten | Tema terang/gelap, container layar, kartu, badge, empty state, dan segmented control. | Tersedia | `src/theme/index.ts`, `src/components/` |

### Sprint 2 — Firebase, Presensi Real-time, dan AI

| Kode SRS | Fitur | Peran | Implementasi | Status | Berkas Utama |
|---|---|---|---|---|---|
| FT-01 | Autentikasi pengguna | Praktikan, Asisten | Registrasi praktikan, login, logout, persistence sesi, dan profil Firestore. | Tersedia | `src/services/authService.js`, `src/context/AuthContext.js` |
| FT-02 | Pengelolaan sesi dan kelas | Asisten, Aslab | CRUD sesi memakai referensi kelas aktif; Aslab mengelola domain kelas dan migrasi menghubungkan sesi lama. | Tersedia | `src/screens/asisten/SessionManagementScreen.tsx`, `src/screens/aslab/ClassManagementScreen.js`, `src/services/classService.js` |
| FT-03 | Presensi satu kali | Praktikan | Backend memverifikasi identitas, assignment, sesi, dan ID deterministik `${sessionId}_${studentId}` sebelum menulis presensi. | Tersedia | `backend/src/attendanceValidation.js`, `src/services/firestoreService.js` |
| FT-04 | Sinkronisasi real-time | Praktikan, Asisten | Listener Firestore untuk sesi, presensi pengguna, dan rekap sesi. | Tersedia | `src/hooks/useAttendance.js`, `src/services/firestoreService.js` |
| FT-05 | Pengajuan izin | Praktikan | Memilih sesi aktif, mengisi alasan, dan menyimpan pengajuan berstatus `pending`. | Tersedia | `src/screens/praktikan/LeaveRequestScreen.js`, `src/services/permissionService.js` |
| FT-06 | Analisis AI lokal | Praktikan, Asisten | Classifier EDOM dan kategori alasan izin berjalan lokal; hasil alasan tetap bersifat informasi pendukung. | Tersedia (EDOM eksperimental) | `ai/model-edom.json`, `ai/model-leave-reason.json`, `src/services/aiService.js` |
| FT-07 | Review izin | Praktikan, Asisten | Review transaksional menjadi `approved` atau `rejected` dan pemantauan status real-time. | Tersedia | `src/screens/asisten/LeaveReviewScreen.js`, `src/screens/praktikan/LeaveStatusScreen.js` |
| FT-08 | Validasi dan keamanan | Praktikan, Asisten | Validasi profil, protected routes per role, Firestore Security Rules, serta composite indexes. | Tersedia | `src/domain/auth.ts`, `src/app/_layout.tsx`, `firestore.rules`, `firestore.indexes.json` |

### Sprint 3 — Lokasi, Peta, dan Kondisi Perangkat

| Kode SRS | Fitur | Peran | Implementasi | Status | Berkas Utama |
|---|---|---|---|---|---|
| FT-09 | Halaman presensi khusus | Praktikan | Pemilihan sesi, status sesi, status lokasi, dan status presensi pengguna. | Tersedia | `src/screens/praktikan/AttendanceCheckScreen.js` |
| FT-10 | Validasi lokasi dan radius | Praktikan | Backend memvalidasi GPS maksimal 50 meter, freshness, mock-location flag, Haversine, radius, sesi, dan assignment. | Tersedia | `src/services/locationService.js`, `backend/src/attendanceValidation.js` |
| FT-11 | Pengelolaan lokasi lab | Aslab | Tambah, ubah, aktifkan, dan nonaktifkan laboratorium beserta koordinat dan radius. | Tersedia | `src/screens/asisten/LabLocationManageScreen.js`, `src/services/labService.js` |
| FT-12 | Peta laboratorium | Praktikan, Asisten | Marker lab, lokasi pengguna, jarak ke lab, serta sesi berlangsung dan berikutnya. | Tersedia | `src/screens/maps/LabMapScreen.js`, `src/components/maps/LabActivitySheet.js` |
| FT-13 | Notifikasi kegiatan | Praktikan, Asisten | Channel, permission, token lifecycle, local fallback, remote push backend, dan deep-link untuk sesi serta izin. | Tersedia; perlu development build | `src/services/notificationService.js`, `backend/src/server.js` |
| FT-14 | Permission dan kondisi perangkat | Praktikan, Asisten | Status izin lokasi/notifikasi, GPS, koneksi, location watcher, dan banner pemulihan. | Tersedia | `src/hooks/useDevicePermissionsAndAlerts.js`, `src/components/common/DeviceConditionBanner.js` |

### Sprint 4 — Aslab, Denda, dan Pembayaran

| Kode SRS | Fitur | Peran | Implementasi | Status | Berkas Utama |
|---|---|---|---|---|---|
| FT-15 | Role dan otorisasi Aslab | Aslab | Menambahkan role `aslab`, validasi profil, route guard, dan pembatasan akses melalui Firestore Security Rules. | Tersedia | `src/domain/auth.ts`, `src/components/navigation/RoleRouteGuard.tsx`, `firestore.rules` |
| FT-16 | Pengelolaan laboratorium | Aslab | Mengelola identitas lab, mata kuliah, lokasi, radius presensi, grace period, nominal denda, dan status aktif. | Tersedia | `src/services/labService.js`, `src/screens/asisten/LabLocationManageScreen.js` |
| FT-17 | Bulk dan single assignment | Aslab | Import lab dan assignment akun existing berdasarkan UID/email/NIM dengan staging, validasi role, serta sinkronisasi lab-user melalui backend. | Tersedia | `src/screens/aslab/BulkInsertScreen.js`, `backend/src/labMemberService.js` |
| FT-18 | Transfer anggota lab | Aslab | Backend memindahkan praktikan, Asprak, atau Aslab secara atomik dan menyinkronkan assignment pengguna. | Tersedia | `src/screens/aslab/LabTransferScreen.js`, `backend/src/labMemberService.js` |
| FT-19 | Dashboard Aslab | Aslab | Filter hari, minggu, dan bulan untuk metrik lab, praktikan, kegiatan, jadwal, riwayat aktivitas, dan keuangan denda real-time dengan query berbatas periode. | Tersedia | `src/screens/aslab/AslabDashboardScreen.js`, `src/services/aslabDashboardRepository.js` |
| FT-20 | Pengelolaan sesi terfokus | Asprak | Membatasi pengelolaan sesi dan presensi pada laboratorium yang ditugaskan kepada Asprak. | Tersedia | `src/screens/asisten/SessionManagementScreen.tsx`, `src/services/firestoreService.js`, `firestore.rules` |
| FT-21 | Keterlambatan dan denda | Praktikan, Asprak | Backend menghitung keterlambatan dari waktu server dan menulis presensi serta fine deterministik dalam satu transaksi; izin disetujui dibebaskan. | Tersedia | `backend/src/attendanceValidation.js`, `backend/src/server.js` |
| FT-22 | Backend pembayaran Xendit | Praktikan | Backend memverifikasi Firebase ID Token, membuat invoice Xendit Test Mode, dan memvalidasi webhook dengan callback token. | Perlu konfigurasi | `backend/src/server.js`, `backend/src/xenditClient.js`, `backend/src/firebaseAdmin.js` |
| FT-23 | Tagihan dan riwayat pembayaran | Praktikan | Menampilkan tagihan, membuka checkout Xendit, memantau status real-time, dan menyimpan riwayat transaksi persisten. | Tersedia | `src/screens/praktikan/FinePaymentScreen.js`, `src/screens/praktikan/PaymentHistoryScreen.js`, `src/services/paymentService.js` |
| FT-24 | Notifikasi pembayaran dan finalisasi UI | Praktikan, Asprak, Aslab | Remote/local notification dengan event key, deduplikasi, deep-link, dan navigasi terproteksi bagi tiga peran. | Tersedia; perlu acceptance test | `src/hooks/useFinePaymentNotifications.js`, `backend/src/server.js`, `src/app/_layout.tsx` |

## Arsitektur dan Alur Utama

```mermaid
flowchart TD
  Router[Expo Router] --> Auth[AuthProvider]
  Auth -->|Belum login| AuthScreen[Login atau Registrasi]
  Auth -->|Sudah login| Tabs[Dashboard dan Tab Utama]

  Tabs --> Role{Role Aktif}
  Role -->|Aslab| Lab[Konfigurasi Lab dan Anggota]
  Lab --> AslabDashboard[Dashboard Operasional dan Keuangan]
  Role -->|Asprak| Session[Kelola Sesi Lab yang Ditugaskan]
  Role -->|Praktikan| Attendance[Presensi Berbasis Lokasi]
  Session --> Attendance

  Attendance --> GPS[Expo Location]
  Attendance --> AttendanceApi[Backend Presensi Terautentikasi]
  AttendanceApi --> Firestore[(Cloud Firestore)]
  Firestore --> Rules[Firestore Security Rules]
  Firestore --> Recap[Rekap Real-time]
  Firestore --> Fine[Denda Keterlambatan]
  Lab --> MembershipApi[Backend Assignment Anggota]
  MembershipApi --> Firestore
  Fine --> Payment[Backend Payment dan Xendit]
  Payment --> Firestore

  Role --> Leave[Pengajuan atau Review Izin]
  Leave --> AI[Klasifikasi Alasan Izin Lokal]
  AI --> Firestore
```

### Alur Presensi Berbasis Lokasi

```mermaid
flowchart LR
  A[Asisten membuat lab aktif] --> B[Asisten membuat sesi dan memilih lab]
  B --> C[Asisten membuka sesi]
  C --> D[Praktikan memilih sesi]
  D --> E[Aplikasi mengambil lokasi terbaru]
  E --> F{Akurasi maksimal 50 m dan di dalam radius?}
  F -- Ya --> G[Validasi identitas dan duplikasi]
  G --> H[Presensi disimpan ke Firestore]
  F -- Tidak --> I[Presensi ditolak]
```

### Alur Pengajuan Izin

1. Praktikan memilih sesi terbuka dan menulis alasan izin.
2. Model klasifikasi alasan izin (`ai/model-leave-reason.json`) menganalisis alasan secara lokal.
3. Pengajuan disimpan ke `leave_requests` dengan status `pending`.
4. Asisten meninjau alasan dan label AI sebagai informasi pendukung.
5. Keputusan disimpan secara transaksional sebagai `approved` atau `rejected`.
6. Praktikan menerima pembaruan status melalui listener Firestore.

Hasil AI hanya bersifat informasi pendukung dan tidak digunakan sebagai keputusan otomatis.

### Alur Keterlambatan dan Pembayaran Denda

```mermaid
flowchart TD
  Attendance[Praktikan melakukan presensi] --> Grace{Melewati grace period?}
  Grace -- Tidak --> OnTime[Presensi tepat waktu]
  Grace -- Ya --> Fine[Tagihan denda idempoten]
  Fine --> Mobile[Aplikasi meminta invoice dengan Firebase ID Token]
  Mobile --> Backend[Backend pembayaran]
  Backend --> Xendit[Xendit Test Mode]
  Xendit --> Checkout[Checkout praktikan]
  Xendit --> Webhook[Webhook dengan x-callback-token]
  Webhook --> Backend
  Backend --> Firestore[(Fines dan payment_transactions)]
  Firestore --> Status[Status dan riwayat real-time]
  Firestore --> Notification[Notifikasi lokal praktikan]
```

Pembayaran denda tidak mengubah status kehadiran. Secret key Xendit dan kredensial Firebase Admin hanya disimpan pada backend.

## Teknologi

| Teknologi | Kegunaan |
|---|---|
| Expo SDK 58 | Runtime, tooling, development client, dan integrasi native. |
| React Native 0.88 | Antarmuka mobile lintas platform. |
| React 19 | Komponen dan state UI. |
| TypeScript dan JavaScript | Implementasi aplikasi. |
| Expo Router | File-based routing dan navigasi. |
| Firebase Authentication | Autentikasi email/password. |
| Cloud Firestore | Penyimpanan dan sinkronisasi data real-time. |
| Firebase Security Rules | Otorisasi dan validasi data. |
| Node.js dan Express | Backend pembuatan invoice, pemeriksaan status, dan penerimaan webhook pembayaran. |
| Firebase Admin SDK | Verifikasi Firebase ID Token serta pembaruan status pembayaran dari backend. |
| Xendit Invoice API v2 | Checkout dan simulasi pembayaran denda pada Test Mode. |
| Expo Location | Permission, koordinat, dan akurasi GPS. |
| react-native-maps | Peta dan marker native. |
| Expo Notifications | Permission, channel Android, token, dan notifikasi lokal. |
| Jest | Unit test service dan domain. |
| EAS Build dan Update | Build cloud serta pembaruan aplikasi. |

## Struktur Proyek

```text
ppk-mobile-praktikum/
|-- ai/                         # Model dan inference AI lokal (alasan izin dan EDOM)
|-- assets/                     # Ikon, splash screen, dan aset aplikasi
|-- backend/                    # Backend Express untuk pembayaran Xendit
|-- scripts/                    # Migrasi role dan audit relasi sesi-lab
|-- src/
|   |-- app/                    # Route dan layout Expo Router
|   |-- components/             # Komponen UI bersama
|   |-- config/                 # Konfigurasi Firebase
|   |-- context/                # AuthContext dan AppContext
|   |-- features/               # Modul fitur terkomposisi
|   |-- hooks/                  # Hook presensi, kondisi perangkat, dan notifikasi denda
|   |-- screens/                # Screen autentikasi, Aslab, Asprak, praktikan, dan peta
|   |-- services/               # Firebase, lab, lokasi, denda, pembayaran, notifikasi, izin, dan AI
|   |-- theme/                  # Token tema terang dan gelap
|   `-- types/                  # Kontrak tipe domain
|-- tests/                      # Unit test Jest
|-- app.json                    # Konfigurasi Expo dan config plugins
|-- eas.json                    # Profil EAS Build
|-- firebase.json               # Konfigurasi deployment Firebase
|-- firestore.rules             # Firestore Security Rules
|-- firestore.indexes.json      # Composite indexes Firestore
`-- package.json                # Dependency dan script proyek
```

## Konfigurasi Environment

Salin `.env.example` menjadi `.env`, lalu isi Firebase Web Client Configuration:

```dotenv
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=
EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID=
EXPO_PUBLIC_BACKEND_API_URL=http://localhost:4000
```

Siapkan `backend/.env` berdasarkan `backend/.env.example` untuk layanan pembayaran:

```dotenv
PORT=4000
CORS_ALLOWED_ORIGINS=http://localhost:8081,http://localhost:19006
XENDIT_SECRET_KEY=
XENDIT_WEBHOOK_TOKEN=
FIREBASE_PROJECT_ID=
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json
```

Konfigurasi Firebase client dan `EXPO_PUBLIC_BACKEND_API_URL` bukan kredensial rahasia. `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN`, dan service account Firebase wajib berada di environment backend dan tidak boleh dimasukkan ke kode aplikasi atau Git. `CORS_ALLOWED_ORIGINS` hanya berisi origin web tepercaya; aplikasi native tidak mengirim header `Origin`.

## Menjalankan Proyek

Proyek menggunakan npm karena memiliki `package-lock.json`.

```bash
npm install
npm run start:dev
```

Instal dan jalankan backend pembayaran pada terminal terpisah:

```bash
npm --prefix backend install
npm --prefix backend run dev
```

Backend default berjalan pada port `4000`. Untuk pengujian melalui perangkat fisik, gunakan URL backend yang dapat dijangkau perangkat pada `EXPO_PUBLIC_BACKEND_API_URL`; `localhost` pada perangkat tidak mengarah ke komputer pengembangan.

Remote push selalu dikirim melalui endpoint backend terautentikasi. Expo Push Token hanya tersimpan pada `users/{uid}/push_tokens`; aplikasi tidak dapat membaca token pengguna lain. Otorisasi sesi, izin, dan presensi mengikuti assignment pada `labs.asprakIds`, `labs.studentIds`, `sessions.asistenId`, dan `sessions.daftarPesertaIds`.

Sebelum men-deploy Rules terbaru ke database lama, lengkapi `labId` pada pengajuan izin:

```bash
npm run migrate:leave-lab-ids
npm run migrate:leave-lab-ids:apply
npm run migrate:classes
npm run migrate:classes:apply
```

Perintah pengembangan lain:

```bash
npm run start            # Metro standar
npm run start:dev:clear  # Development client dengan cache bersih
npm run start:tunnel     # Development client melalui tunnel
npm run web              # Menjalankan versi web
```

Expo Go tidak memuat seluruh native module yang digunakan proyek. Gunakan development build untuk menguji Maps dan Notifications secara penuh.

## Validasi

Jalankan quality gate sebelum membuat commit atau build:

```bash
npm run validate
npm run test:rules       # Memerlukan JDK 21
npm run validate:config
npm run validate:production  # Memerlukan seluruh environment production
npm run audit:production
npx expo-doctor
npx expo install --check
```

`npm run validate` menjalankan lint, TypeScript typecheck, dan test Jest secara berurutan.
Catatan dependency transitive dan kebijakan audit tersedia di [docs/SECURITY_NOTES.md](./docs/SECURITY_NOTES.md).

Perintah individual:

```bash
npm run lint
npx tsc --noEmit
npm test
```

## Firebase dan EAS

### Deploy Firestore Rules dan Indexes

```bash
npx firebase-tools deploy --only firestore:rules,firestore:indexes
```

### Migrasi Role Lama

Gunakan Application Default Credentials atau service account administratif. Periksa dry-run sebelum menerapkan perubahan:

```bash
npm run migrate:user-roles
npm run migrate:user-roles -- --apply
```

Audit relasi sesi dan laboratorium tidak melakukan perubahan data:

```bash
npm run audit:session-labs
```

### Development Build Android

Perubahan config plugin atau native dependency memerlukan build baru:

```bash
npx eas-cli@latest build --profile development --platform android
```

### Preview Build Android

```bash
npx eas-cli@latest build --profile preview --platform android
```

Konfigurasi profil build tersedia pada `eas.json`.

## Batasan Implementasi

- Remote push memerlukan backend aktif dan development build; remote notification Android tidak tersedia melalui Expo Go.
- Pembayaran menggunakan Xendit Test Mode dan memerlukan backend aktif, kredensial sandbox, serta endpoint webhook HTTPS yang dapat dijangkau Xendit.
- Status pembayaran hanya boleh diperbarui backend setelah callback token, invoice ID, external ID, dan nominal lolos validasi. Pengujian end-to-end tetap memerlukan Firebase Admin, Xendit, dan URL backend publik.
- Rules dan indexes pada repository baru aktif setelah dideploy ke project Firebase target.
- Validasi GPS mengurangi input lokasi buruk, tetapi tidak menjamin perangkat bebas dari location spoofing.
- Model klasifikasi alasan izin (`ai/model-leave-reason.json`) berjalan lokal sebagai informasi pendukung keputusan asisten, sedangkan model EDOM (`ai/model-edom.json`) dipertahankan sebagai baseline kompatibilitas.
- Pengujian Maps, GPS, notification delivery, dan alur dua akun tetap memerlukan perangkat fisik.
- Advisory dependency tidak boleh ditangani menggunakan `npm audit fix --force` jika perbaikannya menurunkan versi utama Expo atau Firebase.

## Dokumentasi Proyek

| Dokumen | Isi |
|---|---|
| [PRAKMOBILE1.md](./PRAKMOBILE1.md) | Analisis kebutuhan, domain, dan pembagian tugas Sprint 1. |
| [PRAKMOBILE2.md](./PRAKMOBILE2.md) | SRS dan rancangan implementasi Sprint 2. |
| [PRAKMOBILE3.md](./PRAKMOBILE3.md) | SRS lokasi, peta, notifikasi, dan pembagian tugas Sprint 3. |
| [PRAKMOBILE4.md](./PRAKMOBILE4.md) | SRS role Aslab, manajemen lab, denda, pembayaran Xendit, dan pembagian tugas Sprint 4. |
| [AUDITSYS19NOV.md](./AUDITSYS19NOV.md) | Audit teknis, addendum, hasil remediasi, dan langkah aktivasi environment. |
| [AUDIT_USERFLOW_AUTH_24NOV2026.md](./AUDIT_USERFLOW_AUTH_24NOV2026.md) | Perbandingan kondisi aktual dan ideal untuk auth, role, user flow, serta hasil penyesuaian. |
| [docs/USER_FLOWS_AND_AUTH.md](./docs/USER_FLOWS_AND_AUTH.md) | Kontrak role, skema profil, proteksi route, provisioning, dan diagram user flow. |
| [AGENTS.md](./AGENTS.md) | Aturan kontribusi dan workflow repository. |

## Lisensi

Proyek menggunakan lisensi yang tercantum pada [LICENSE](./LICENSE).
