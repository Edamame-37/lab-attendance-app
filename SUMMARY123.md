# SUMMARY123 — Arsitektur Layer dan Inventaris File

Dokumen ini menjelaskan pembagian layer logis pada repository **PPK Mobile Praktikum**, kegunaan setiap layer, hubungan antar-layer, dan fungsi setiap file yang berada di dalamnya.

## 1. Ruang Lingkup

Repository ini berisi beberapa bagian yang berjalan pada lingkungan berbeda:

- aplikasi mobile Expo/React Native;
- backend Node.js/Express;
- Firebase Authentication dan Cloud Firestore;
- integrasi lokasi, notifikasi, pembayaran Xendit, dan analisis sentimen;
- seeder serta skrip operasional;
- test otomatis, konfigurasi build, asset, dan dokumentasi.

Inventaris ini tidak mencantumkan `node_modules/`, `.git/`, `.env`, cache, atau hasil build. File `.env` sengaja tidak dibahas nilainya karena berisi konfigurasi lokal. Hanya template `.env.example` yang didokumentasikan.

## 2. Gambaran Arsitektur

```mermaid
flowchart TD
    Router["Routing & Navigation<br/>src/app"] --> Screen["Screen & Feature<br/>src/screens, src/features"]
    Screen --> UI["Reusable UI<br/>src/components"]
    Screen --> State["State & Hooks<br/>src/context, src/hooks"]
    State --> Service["Application Services<br/>src/services"]
    Service --> Domain["Domain, Types, Theme & Config"]
    Service --> FirebaseClient["Firebase Client SDK"]

    Mobile["Expo Mobile Application"] --> Backend["Node.js/Express Backend"]
    Backend --> FirebaseAdmin["Firebase Admin SDK"]
    Backend --> Xendit["Xendit API"]
    Backend --> ExpoPush["Expo Push API"]

    Seeder["Seeder & Operational Scripts"] --> FirebaseAdmin
    Test["Jest Test Suites"] --> Mobile
    Test --> Backend
    Test --> Seeder
```

Alur dependensi utamanya adalah **route → screen/feature → component/hook/context → service → Firebase atau backend**. Backend dan seeder berjalan di Node.js dan tidak menjadi bagian dari bundle aplikasi mobile.

## 3. Ringkasan Layer

| Layer | Lokasi utama | Tanggung jawab |
| --- | --- | --- |
| Routing dan navigasi | `src/app/` | Mendefinisikan URL/route Expo Router, tab, root layout, dan entry point layar. |
| Screen dan feature | `src/screens/`, `src/features/` | Menyusun halaman berdasarkan use case dan role pengguna. |
| Komponen UI | `src/components/` | Menyediakan komponen visual yang dapat digunakan ulang. |
| State dan hooks | `src/context/`, `src/hooks/` | Menyimpan state global dan membungkus lifecycle/subscription aplikasi. |
| Service aplikasi | `src/services/` | Menangani aturan aplikasi, operasi data, API, lokasi, pembayaran, dan notifikasi. |
| Domain dan fondasi | `src/domain/`, `src/types/`, `src/theme/`, `src/config/` | Menyediakan aturan domain murni, tipe, tema, dan bootstrap SDK. |
| AI lokal | `ai/` | Menyimpan model dan classifier sentimen yang digunakan aplikasi. |
| Backend | `backend/` | Menyediakan API tepercaya untuk pembayaran, webhook, dan push notification. |
| Seeder | `seeder/` | Membentuk serta menulis data development yang saling berelasi. |
| Skrip operasional | `scripts/` | Audit, migrasi, dan pengujian operasional di luar runtime aplikasi. |
| Infrastruktur Firebase | file Firebase di root | Mengatur project, rules, index, dan konfigurasi Android Firebase. |
| Build dan tooling | file konfigurasi di root | Mengatur Expo, EAS, TypeScript, ESLint, Jest, npm, dan environment template. |
| Asset | `assets/` | Menyimpan icon, splash screen, dan asset visual aplikasi. |
| Test | `tests/` | Memverifikasi domain, service, screen, backend, role, dan seeder. |
| Dokumentasi | file Markdown di root dan `docs/` | Menyimpan panduan, audit, pembagian tugas, dan spesifikasi project. |

## 4. Layer Routing dan Navigasi

Layer ini menggunakan Expo Router. Nama file menentukan route aplikasi. File route idealnya hanya memilih screen, memasang guard, dan meneruskan parameter; sebagian route saat ini masih memuat logika tampilan atau data secara langsung.

| File | Kegunaan |
| --- | --- |
| `src/app/_layout.tsx` | Root layout aplikasi; memasang provider global, stack navigasi, safe-area, dan lifecycle notifikasi. |
| `src/app/+not-found.tsx` | Fallback ketika pengguna membuka route yang tidak terdaftar. |
| `src/app/(tabs)/_layout.tsx` | Konfigurasi tab utama, icon tab, role, tema, dan inset perangkat. |
| `src/app/(tabs)/index.tsx` | Dashboard/home utama yang menyesuaikan informasi dan aksi berdasarkan role aktif. |
| `src/app/(tabs)/presensi.tsx` | Daftar sesi/jadwal presensi dan pintasan menuju proses presensi. |
| `src/app/(tabs)/profil.tsx` | Halaman profil pengguna, pengaturan tema/role aktif, dan aksi akun. |
| `src/app/(tabs)/rekap.tsx` | Route rekap presensi yang membungkus `RekapPresensiView` dengan guard role. |
| `src/app/login.tsx` | Route publik menuju `LoginScreen`. |
| `src/app/register.tsx` | Route publik menuju `RegisterScreen`. |
| `src/app/sesi.tsx` | Halaman pengelolaan sesi praktikum, termasuk status dan operasi sesi. |
| `src/app/presensi-lokasi.tsx` | Route presensi berbasis lokasi menuju `AttendanceCheckScreen`. |
| `src/app/pengajuan-izin.tsx` | Route praktikan menuju form pengajuan izin. |
| `src/app/status-izin.tsx` | Route praktikan menuju daftar/status pengajuan izin. |
| `src/app/review-izin.tsx` | Route asisten untuk meninjau dan memutuskan pengajuan izin. |
| `src/app/tagihan-denda.tsx` | Route praktikan menuju pembayaran tagihan denda. |
| `src/app/riwayat-pembayaran.tsx` | Route praktikan menuju riwayat transaksi pembayaran. |
| `src/app/peta-lab.tsx` | Route peta lokasi laboratorium. |
| `src/app/lokasi-lab.tsx` | Route asisten untuk mengelola koordinat dan radius laboratorium. |
| `src/app/dashboard-aslab.tsx` | Route dashboard KPI laboratorium dan keuangan untuk Aslab. |
| `src/app/bulk-insert.tsx` | Route Aslab untuk import data massal berbasis template CSV. |
| `src/app/transfer-lab.tsx` | Route Aslab untuk memindahkan praktikan atau asprak antar-lab. |

## 5. Layer Screen dan Feature

Screen menggabungkan komponen UI, context, hook, dan service menjadi satu use case. Folder dipisahkan menurut role atau domain tampilan.

### 5.1 Screen autentikasi

| File | Kegunaan |
| --- | --- |
| `src/screens/auth/LoginScreen.js` | Form login Firebase untuk seluruh role, validasi input, pesan error, dan navigasi sesudah login. |
| `src/screens/auth/RegisterScreen.js` | Form registrasi akun praktikan beserta profil, NIM, kelas, email, dan password. |

### 5.2 Screen praktikan

| File | Kegunaan |
| --- | --- |
| `src/screens/praktikan/AttendanceCheckScreen.js` | Memilih sesi, membaca lokasi perangkat, memeriksa radius/kelas/status sesi, dan mengirim presensi. |
| `src/screens/praktikan/LeaveRequestScreen.js` | Membuat pengajuan izin dan menjalankan analisis sentimen terhadap alasan izin. |
| `src/screens/praktikan/LeaveStatusScreen.js` | Menampilkan status pengajuan izin praktikan secara realtime. |
| `src/screens/praktikan/FinePaymentScreen.js` | Menampilkan tagihan, membuat invoice Xendit, dan memantau status pembayaran. |
| `src/screens/praktikan/PaymentHistoryScreen.js` | Menampilkan riwayat pembayaran dan status transaksi praktikan. |

### 5.3 Screen asisten

| File | Kegunaan |
| --- | --- |
| `src/screens/asisten/LabLocationManageScreen.js` | Mengelola titik koordinat, radius, dan informasi lokasi laboratorium. |
| `src/screens/asisten/LeaveReviewScreen.js` | Menampilkan pengajuan izin dan memproses keputusan setuju/tolak. |

### 5.4 Screen Aslab dan peta

| File | Kegunaan |
| --- | --- |
| `src/screens/aslab/AslabDashboardScreen.js` | Dashboard keberlangsungan lab, KPI aktivitas, status lab, dan ringkasan denda. |
| `src/screens/aslab/BulkInsertScreen.js` | Memilih template, parsing CSV, staging, validasi, dan eksekusi bulk insert. |
| `src/screens/aslab/LabTransferScreen.js` | Memindahkan keanggotaan praktikan/asprak antar-laboratorium. |
| `src/screens/maps/LabMapScreen.js` | Menampilkan posisi pengguna, marker/radius lab, kondisi perangkat, dan pilihan lab. |

### 5.5 Feature

| File | Kegunaan |
| --- | --- |
| `src/features/rekap/RekapPresensiView.tsx` | Feature rekap presensi: memilih sesi, menampilkan statistik dan daftar kehadiran, serta menggunakan status sesi efektif. |

## 6. Layer Komponen UI

Komponen UI berfokus pada presentasi dan interaksi yang dapat digunakan ulang. Komponen boleh membaca theme/context, tetapi operasi data utama tetap ditempatkan pada hook atau service.

| File | Kegunaan |
| --- | --- |
| `src/components/AppHeader.tsx` | Header aplikasi, judul, navigasi kembali, menu akun, dan pemilihan role aktif. |
| `src/components/ScreenContainer.tsx` | Wrapper layar yang menangani safe area, status bar, header, background, dan scroll. |
| `src/components/SectionCard.tsx` | Container kartu generik untuk mengelompokkan satu bagian konten. |
| `src/components/navigation/RoleRouteGuard.tsx` | Membatasi tampilan route berdasarkan role pengguna yang diizinkan. |
| `src/components/common/AIBadge.js` | Badge hasil/kategori analisis AI pada fitur izin. |
| `src/components/common/BadgeStatus.tsx` | Badge visual untuk status sesi seperti dibuka, ditutup, atau selesai. |
| `src/components/common/DeviceConditionBanner.js` | Banner peringatan kondisi izin lokasi, GPS, internet, atau notifikasi perangkat. |
| `src/components/common/EmptyState.tsx` | Tampilan konsisten ketika sebuah daftar belum memiliki data. |
| `src/components/common/GroupedInsetList.tsx` | Komponen daftar berkelompok beserta section header dan item inset. |
| `src/components/common/SegmentedControl.tsx` | Kontrol pilihan segmen yang mengikuti theme aplikasi. |
| `src/components/asisten/AttendanceRecapCard.js` | Kartu rekap presensi realtime untuk asisten. |
| `src/components/aslab/BulkStagingList.js` | Editor daftar hasil parsing CSV sebelum data disimpan. |
| `src/components/aslab/LabActivitySummaryCard.js` | Kumpulan kartu KPI, status lab, dan ringkasan finansial denda untuk Aslab. |
| `src/components/attendance/RadiusStatusCard.js` | Menampilkan jarak pengguna, radius lab, dan kelayakan lokasi untuk presensi. |
| `src/components/maps/LabActivitySheet.js` | Panel informasi aktivitas lab yang ditampilkan bersama peta. |

## 7. Layer State Global dan Hooks

### 7.1 Context

| File | Kegunaan |
| --- | --- |
| `src/context/AuthContext.js` | Menyimpan sesi Firebase Auth, profil, role aktif, status loading, login/logout lifecycle, dan sinkronisasi push token. |
| `src/context/AuthContext.d.ts` | Deklarasi tipe TypeScript untuk context autentikasi yang implementasinya ditulis dalam JavaScript. |
| `src/context/AppContext.tsx` | Menyimpan theme aktif dan state aplikasi yang diturunkan dari profil serta role autentikasi. |

### 7.2 Hooks

| File | Kegunaan |
| --- | --- |
| `src/hooks/useAttendance.js` | Menggabungkan subscription sesi, status presensi, validasi jadwal, dan aksi presensi. |
| `src/hooks/useActivityNotifications.js` | Mengamati event sesi/izin dan menampilkan atau mengarahkan pengguna dari notifikasi aktivitas. |
| `src/hooks/useFinePaymentNotifications.js` | Mengamati tagihan/status pembayaran praktikan dan memicu notifikasi yang relevan. |
| `src/hooks/useDevicePermissionsAndAlerts.js` | Memantau izin lokasi, GPS, konektivitas, notifikasi, AppState, dan koordinat perangkat. |

## 8. Layer Service Aplikasi

Service menjadi penghubung antara UI dengan Firebase, backend, perangkat, atau aturan aplikasi. Layer ini menghindarkan screen dari detail query dan integrasi.

| File | Kegunaan |
| --- | --- |
| `src/services/authService.js` | Registrasi, login, logout, pengambilan/pembaruan profil, normalisasi role, dan pemetaan error Firebase Auth. |
| `src/services/firestoreService.js` | Service utama sesi dan presensi: CRUD sesi, assignment, buka/tutup otomatis, pencatatan absen, submit presensi, dan subscription realtime. |
| `src/services/labService.js` | CRUD laboratorium, validasi input, jadwal mingguan, anggota lab, bulk assignment, dan transfer anggota. |
| `src/services/locationService.js` | Izin lokasi, pembacaan koordinat perangkat, validasi koordinat, perhitungan jarak, dan format error lokasi. |
| `src/services/permissionService.js` | Submit, subscription, sorting, dan review pengajuan izin. |
| `src/services/fineService.js` | Menghitung keterlambatan/grace period, membuat denda, menentukan status sesi efektif, subscription denda, dan ringkasan finansial. |
| `src/services/paymentService.js` | Memanggil backend pembayaran dengan Firebase ID token dan memantau tagihan/transaksi di Firestore. |
| `src/services/notificationService.js` | Permission notifikasi, channel Android, Expo Push token, local notification, listener, dan sinkronisasi token perangkat. |
| `src/services/remotePushDispatch.js` | Membentuk payload serta mengirim permintaan remote push untuk event sesi, izin, dan denda. |
| `src/services/aslabDashboardService.js` | Mengagregasi data sesi, lab, presensi, dan denda menjadi KPI dashboard Aslab. |
| `src/services/bulkTemplateService.js` | Membuat template CSV, share/download template, parsing CSV, dan validasi baris bulk insert. |
| `src/services/aiService.js` | Adapter antara aplikasi dan classifier/model sentimen lokal pada folder `ai/`. |

## 9. Layer Domain, Tipe, Tema, dan Konfigurasi

Layer ini menyediakan kontrak dan fondasi yang dipakai lintas fitur.

| File | Kegunaan |
| --- | --- |
| `src/domain/auth.ts` | Aturan domain autentikasi: daftar role valid, normalisasi role profil, pemilihan role aktif, dan validasi profil. |
| `src/types/index.ts` | Definisi type/interface domain seperti pengguna, sesi, presensi, lab, theme, dan context. |
| `src/theme/index.ts` | Token light/dark theme, warna, spacing, dan radius komponen. |
| `src/config/firebase.js` | Bootstrap singleton Firebase App, Auth dengan AsyncStorage persistence, dan Cloud Firestore dari environment variable. |

## 10. Layer AI Lokal

Model berjalan di aplikasi tanpa menjadikan backend AI sebagai dependensi wajib.

| File | Kegunaan |
| --- | --- |
| `ai/model-edom.json` | Data/model leksikon atau bobot yang digunakan classifier sentimen. |
| `ai/sentiment.js` | Implementasi classifier sentimen dan factory `createSentimentClassifier`. |

## 11. Layer Backend API

Backend menjalankan operasi yang memerlukan secret dan hak administratif. Aplikasi mobile berkomunikasi dengannya melalui HTTP dan Firebase ID token.

| File | Kegunaan |
| --- | --- |
| `backend/src/server.js` | Entry point Express; health check, autentikasi token, API pembayaran, webhook Xendit, sinkronisasi transaksi, dan dispatch notifikasi. |
| `backend/src/firebaseAdmin.js` | Inisialisasi Firebase Admin SDK, Auth administratif, Firestore, dan `FieldValue`. |
| `backend/src/xenditClient.js` | Client HTTP Xendit, pembuatan/pengambilan invoice, pemetaan status, dan verifikasi callback token. |
| `backend/src/pushClient.js` | Client Expo Push API untuk mengambil token pengguna, membagi batch, mengirim pesan, dan membaca hasil pengiriman. |
| `backend/.env.example` | Template variabel backend seperti Xendit, redirect URL, Firebase project, dan service account. |
| `backend/package.json` | Metadata, script, dan dependency runtime backend. |
| `backend/package-lock.json` | Lockfile versi dependency backend agar instalasi konsisten. |

## 12. Layer Seeder

Seeder dipakai untuk data development, demo, atau pengujian. Seeder menggunakan ID deterministik agar hubungan data konsisten dan cleanup dapat dilakukan tanpa menyentuh data lain.

| File | Kegunaan |
| --- | --- |
| `seeder/README.md` | Panduan persyaratan, flag, urutan eksekusi, dan struktur data seeder. |
| `seeder/lib/firestoreClient.mjs` | Client REST Firestore/Identity Toolkit, serializer tipe Firestore, access token, flag CLI, Auth account, dan write/cleanup record. |
| `seeder/lib/seedFixtures.mjs` | Sumber utama fixture users, labs, sessions, attendances, izin, denda, transaksi, dan push token yang saling terhubung. |
| `seeder/seed-all.mjs` | Orchestrator seluruh seeder berdasarkan urutan dependensi data. |
| `seeder/seed-users.mjs` | Membuat profil pengguna dan, dengan flag tertentu, akun Firebase Authentication. |
| `seeder/seed-labs.mjs` | Menulis fixture laboratorium beserta koordinat, radius, anggota, dan jadwal. |
| `seeder/seed-sessions.mjs` | Menulis fixture sesi praktikum. |
| `seeder/seed-attendances.mjs` | Menulis fixture presensi untuk berbagai status kehadiran. |
| `seeder/seed-leave-requests.mjs` | Menulis fixture pengajuan izin. |
| `seeder/seed-fines.mjs` | Menulis fixture tagihan denda. |
| `seeder/seed-payment-transactions.mjs` | Menulis fixture transaksi pembayaran. |
| `seeder/seed-push-tokens.mjs` | Menulis fixture token perangkat pada struktur user dan koleksi token global. |
| `seeder/seed-fsm-schedule.mjs` | Membentuk jadwal resmi praktikum FSM, membersihkan koleksi non-akun bila diminta, lalu menulis lab/sesi. |
| `seeder/assign-random-practicums.mjs` | Membagi praktikum/jadwal berdasarkan kelas dan memperbarui assignment pengguna. |

## 13. Layer Skrip Operasional

Skrip ini dijalankan manual dari terminal dan tidak masuk ke bundle aplikasi.

| File | Kegunaan |
| --- | --- |
| `scripts/audit-session-labs.mjs` | Mengaudit konsistensi relasi antara dokumen sesi dan laboratorium. |
| `scripts/migrate-user-roles.mjs` | Memigrasikan profil pengguna dari format role lama ke struktur role yang digunakan sekarang. |
| `scripts/broadcast-dummy-notifications.mjs` | Menguji broadcast berbagai jenis notifikasi praktikan pada lingkungan development. |

## 14. Layer Infrastruktur Firebase

| File | Kegunaan |
| --- | --- |
| `.firebaserc` | Alias dan project Firebase default untuk Firebase CLI. |
| `firebase.json` | Konfigurasi Firebase CLI, Firestore rules, index, dan emulator/deployment terkait. |
| `firestore.rules` | Aturan otorisasi baca/tulis Cloud Firestore berdasarkan autentikasi, role, kepemilikan, dan bentuk data. |
| `firestore.indexes.json` | Definisi composite index dan override index Firestore. |
| `google-services.json` | Konfigurasi Firebase Android untuk package aplikasi; bukan tempat menyimpan service-account private key. |

## 15. Layer Expo, Build, dan Tooling

| File | Kegunaan |
| --- | --- |
| `app.json` | Konfigurasi statis Expo: nama aplikasi, icon, package Android, plugin, permission, scheme, dan metadata project. |
| `app.config.js` | Dynamic Expo config yang memasukkan Google Maps API key dari environment ke config plugin native. |
| `eas.json` | Profile EAS Build untuk development, preview, dan production. |
| `.env.example` | Template environment variable aplikasi tanpa credential asli. |
| `package.json` | Metadata aplikasi, script npm, dependency, dan konfigurasi project root. |
| `package-lock.json` | Lockfile dependency aplikasi root. |
| `tsconfig.json` | Konfigurasi TypeScript, path alias, dan aturan pemeriksaan tipe. |
| `eslint.config.js` | Konfigurasi lint untuk source Expo/React Native. |
| `jest.config.js` | Konfigurasi Jest Expo, setup file, lokasi test, dan target coverage. |
| `jest.setup.js` | Setup global Jest, environment Firebase dummy, dan mock AsyncStorage. |
| `.gitignore` | Daftar file lokal/generated yang tidak boleh dilacak Git, termasuk `.env`. |
| `.npmrc` | Konfigurasi perilaku npm pada repository. |
| `.claude/settings.json` | Pengaturan tool/agent lokal yang terkait workspace. |

## 16. Layer Asset

| File | Kegunaan |
| --- | --- |
| `assets/icon.png` | Icon utama aplikasi. |
| `assets/favicon.png` | Favicon build web. |
| `assets/splash-icon.png` | Gambar pada splash screen. |
| `assets/android-icon-background.png` | Layer background adaptive icon Android. |
| `assets/android-icon-foreground.png` | Layer foreground adaptive icon Android. |
| `assets/android-icon-monochrome.png` | Layer monochrome icon Android untuk theme/system tertentu. |

## 17. Layer Test

Test menggunakan Jest/Jest Expo. Nama file menunjukkan unit atau integrasi yang diverifikasi.

| File | Kegunaan |
| --- | --- |
| `tests/authProfile.test.js` | Menguji validasi dan normalisasi profil autentikasi. |
| `tests/authRoles.test.js` | Menguji role yang valid, pemilihan role aktif, dan kombinasi multi-role. |
| `tests/roleRouteGuard.test.js` | Menguji keputusan akses route berdasarkan role. |
| `tests/locationService.test.js` | Menguji validasi koordinat dan kalkulasi jarak lokasi. |
| `tests/permissionService.test.js` | Menguji helper dan alur pengajuan/review izin. |
| `tests/fineCalculation.test.js` | Menguji grace period, status sesi efektif, keterlambatan, dan kalkulasi denda. |
| `tests/notificationService.test.js` | Menguji deteksi event dan payload notifikasi. |
| `tests/pushNotificationRemote.test.js` | Menguji client remote push backend dan hasil pengiriman. |
| `tests/paymentWebhook.test.js` | Menguji verifikasi webhook dan pemetaan status pembayaran Xendit. |
| `tests/sessionLabConnection.test.js` | Menguji relasi sesi-lab, assignment, enrollment, dan hak pengelolaan. |
| `tests/labServiceOperations.test.js` | Menguji normalisasi, validasi, dan operasi data laboratorium. |
| `tests/labBulkAndTransfer.test.js` | Menguji bulk assignment serta transfer praktikan/asprak antar-lab. |
| `tests/bulkStagingList.test.js` | Menguji parsing/validasi data bulk dan staging list. |
| `tests/aslabScreens.test.js` | Menguji helper atau rendering yang digunakan screen Aslab. |
| `tests/seederFixtures.test.js` | Memvalidasi seluruh fixture, relasi ID, schema, serializer Firestore, dan flag seeder. |
| `tests/sentiment.test.js` | Menguji classifier sentimen dan kategori hasil analisis. |

## 18. Layer Dokumentasi dan Project Governance

| File | Kegunaan |
| --- | --- |
| `README.md` | Dokumentasi utama project, fitur, instalasi, penggunaan, dan gambaran sistem. |
| `CASEPROJECT.md` | Daftar fitur per role, user story, dan keterhubungan antarfitur. |
| `SUMMARY123.md` | Dokumentasi layer, kegunaan layer, dan inventaris file repository ini. |
| `IMPLEMENTASI.md` | Catatan implementasi teknis atau progres implementasi project. |
| `PRAKMOBILE1.md` | Dokumentasi praktikum mobile tahap/sprint 1. |
| `PRAKMOBILE2.md` | Dokumentasi praktikum mobile tahap/sprint 2. |
| `PRAKMOBILE3.md` | Dokumentasi praktikum mobile tahap/sprint 3. |
| `PRAKMOBILE4.md` | Dokumentasi praktikum mobile tahap/sprint 4. |
| `AUDIT_USERFLOW_AUTH_24NOV2026.md` | Hasil audit user flow autentikasi pada tanggal yang tercantum. |
| `AUDITSYS19NOV.md` | Hasil audit sistem pada tanggal yang tercantum. |
| `docs/USER_FLOWS_AND_AUTH.md` | Dokumentasi flow pengguna dan autentikasi. |
| `docs/TASK_SPRINT4_P1_AZLAN.md` | Pembagian/hasil tugas Sprint 4 bagian 1. |
| `docs/TASK_SPRINT4_P2_FARREL.md` | Pembagian/hasil tugas Sprint 4 bagian 2. |
| `docs/TASK_SPRINT4_P3_MARCHELLA.md` | Pembagian/hasil tugas Sprint 4 bagian 3. |
| `AGENTS.md` | Aturan kerja untuk agent/coding assistant pada repository. |
| `LICENSE` | Ketentuan lisensi penggunaan source code. |

## 19. Aliran Operasional Utama

### 19.1 Autentikasi

```mermaid
sequenceDiagram
    participant Route as Login/Register Route
    participant Screen as Auth Screen
    participant Service as authService
    participant Auth as Firebase Auth
    participant DB as Firestore
    participant Context as AuthContext

    Route->>Screen: Render form
    Screen->>Service: Login atau registrasi
    Service->>Auth: Autentikasi credential
    Service->>DB: Baca/tulis profil dan role
    Auth-->>Context: Auth state berubah
    Context->>DB: Muat profil terbaru
    Context-->>Route: Sesi dan role aktif tersedia
```

### 19.2 Presensi berbasis lokasi

```mermaid
flowchart LR
    Schedule["Daftar sesi"] --> AttendanceScreen["AttendanceCheckScreen"]
    AttendanceScreen --> LocationService["locationService"]
    AttendanceScreen --> AttendanceHook["useAttendance"]
    AttendanceHook --> FirestoreService["firestoreService"]
    FirestoreService --> Firestore["sessions + attendances"]
    FirestoreService --> FineService["fineService"]
    FineService --> Fines["fines"]
```

### 19.3 Pembayaran dan notifikasi

```mermaid
flowchart LR
    FineScreen["FinePaymentScreen"] --> PaymentService["paymentService"]
    PaymentService --> Backend["Express Backend"]
    Backend --> Xendit["Xendit Invoice API"]
    Xendit --> Webhook["Webhook Backend"]
    Webhook --> Firestore["payment_transactions + fines"]
    Backend --> PushClient["pushClient"]
    PushClient --> ExpoPush["Expo Push API"]
```

## 20. Batas Tanggung Jawab dan Catatan Arsitektur

- `src/app/` adalah entry route; fitur baru sebaiknya tidak menaruh seluruh logika bisnis di route.
- `src/screens/` dan `src/features/` mengorkestrasi UI, tetapi query dan operasi data ditempatkan di `src/services/`.
- `src/components/` tidak seharusnya menyimpan credential atau memanggil API administratif.
- `src/domain/` cocok untuk aturan murni yang dapat diuji tanpa React Native atau Firebase.
- `src/config/firebase.js` hanya menginisialisasi Firebase client; hak akses sebenarnya tetap ditentukan oleh `firestore.rules`.
- Secret Xendit dan Firebase Admin hanya digunakan backend. Variabel `EXPO_PUBLIC_*` bukan secret karena tertanam dalam bundle aplikasi.
- `google-services.json` adalah konfigurasi Firebase client Android, bukan service-account key.
- Seeder dan skrip operasional harus dijalankan pada project/environment yang benar agar tidak mengubah data yang tidak dimaksudkan.
- `.env` lokal, service-account JSON, private key, dan token rahasia tidak boleh di-commit.
