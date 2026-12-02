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

## 21. Peta Hit Firebase per Layer

Bagian ini menunjukkan lokasi source yang benar-benar berinteraksi dengan Firebase. Nomor line mengikuti kondisi repository saat dokumen ini diperbarui dan dapat bergeser ketika source diedit.

### 21.1 Legenda

| Status | Arti |
| --- | --- |
| **Langsung** | File memanggil Firebase Client SDK, Firebase Admin SDK, Firestore REST API, atau Identity Toolkit REST API. |
| **Akses instance** | File membaca instance Auth/Firestore, tetapi baris tersebut sendiri belum tentu menghasilkan request jaringan. |
| **Tidak langsung** | File memanggil context, hook, atau service yang kemudian melakukan hit Firebase. |
| **Tidak ada** | File tidak mengakses Firebase dan tidak menjadi jalur operasi Firebase. |

### 21.2 Bootstrap Firebase dan layer fondasi

| File dan line | Status | Operasi/target |
| --- | --- | --- |
| `src/config/firebase.js:57` | Langsung | `initializeApp(firebaseConfig)` membuat instance Firebase App. |
| `src/config/firebase.js:66-74` | Langsung | Mengambil atau menginisialisasi Firebase Auth dengan persistence AsyncStorage. |
| `src/config/firebase.js:80` | Langsung | `getFirestore(app)` membuat instance Cloud Firestore client. |
| `src/domain/auth.ts` | Tidak ada | Hanya menjalankan aturan domain role dan profil. |
| `src/types/index.ts` | Tidak ada | Hanya mendefinisikan kontrak tipe. |
| `src/theme/index.ts` | Tidak ada | Hanya menyimpan token visual. |

Semua service client yang mengimpor `auth` atau `db` menggunakan instance dari `src/config/firebase.js`.

### 21.3 Layer routing dan navigasi

| File dan line | Status | Operasi/target |
| --- | --- | --- |
| `src/app/(tabs)/presensi.tsx:69-74` | Langsung | Query dan `onSnapshot` koleksi `attendances` untuk praktikan aktif. |
| `src/app/(tabs)/index.tsx:93` | Tidak langsung | Memanggil `subscribeToSessions`; hit Firestore berada di `src/services/firestoreService.js:1335-1360`. |
| `src/app/(tabs)/profil.tsx:66` | Tidak langsung | Memanggil `syncUserPushToken`; write Firestore berada di `src/services/notificationService.js:622-637`. |
| `src/app/sesi.tsx:98` | Tidak langsung | Memanggil `subscribeToLabs`; subscription berada di `src/services/labService.js:259-260`. |
| `src/app/tagihan-denda.tsx:28` | Akses instance | Memanggil `getAuth()` untuk UID; data denda dipantau melalui `src/services/paymentService.js:119-124`. |
| `src/app/riwayat-pembayaran.tsx:22-25` | Akses instance | Membaca Firebase Auth; transaksi dipantau melalui `src/services/paymentService.js:88-93`. |
| `src/app/login.tsx`, `src/app/register.tsx` | Tidak langsung | Screen autentikasi memanggil `src/services/authService.js:96-231`. |
| `src/app/presensi-lokasi.tsx` | Tidak langsung | `AttendanceCheckScreen` meneruskan operasi ke `firestoreService`. |
| `src/app/pengajuan-izin.tsx`, `src/app/status-izin.tsx`, `src/app/review-izin.tsx` | Tidak langsung | Menggunakan `src/services/permissionService.js:75-247`. |
| `src/app/peta-lab.tsx`, `src/app/lokasi-lab.tsx` | Tidak langsung | Menggunakan subscription/operasi pada `labService` dan `firestoreService`. |
| `src/app/dashboard-aslab.tsx` | Tidak langsung | Merender `AslabDashboardScreen`, yang memiliki subscription Firestore langsung. |
| `src/app/bulk-insert.tsx`, `src/app/transfer-lab.tsx` | Tidak langsung | Operasi bulk/transfer diteruskan ke `src/services/labService.js:353-555`. |
| `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `src/app/+not-found.tsx`, `src/app/(tabs)/rekap.tsx` | Tidak ada langsung | Mengatur provider, navigator, guard, atau komposisi tampilan. |

### 21.4 Layer screen dan feature

| File dan line | Status | Operasi/target |
| --- | --- | --- |
| `src/screens/aslab/AslabDashboardScreen.js:68` | Tidak langsung | Subscription `labs` melalui `src/services/labService.js:259-260`. |
| `src/screens/aslab/AslabDashboardScreen.js:79` | Tidak langsung | Subscription `sessions` melalui `src/services/firestoreService.js:1335-1360`. |
| `src/screens/aslab/AslabDashboardScreen.js:104-105` | Langsung | Query dan `onSnapshot` seluruh koleksi `attendances`. |
| `src/screens/praktikan/AttendanceCheckScreen.js:116` | Tidak langsung | Subscription sesi melalui `src/services/firestoreService.js:1335-1360`. |
| `src/screens/praktikan/AttendanceCheckScreen.js:183` | Tidak langsung | Subscription presensi user melalui `src/services/firestoreService.js:1415-1416`. |
| `src/screens/praktikan/AttendanceCheckScreen.js:250` | Tidak langsung | Submit presensi melalui `src/services/firestoreService.js:1091-1258`. |
| `src/screens/praktikan/LeaveRequestScreen.js:71,203` | Tidak langsung | Subscription sesi dan submit izin melalui `firestoreService` serta `permissionService`. |
| `src/screens/praktikan/LeaveStatusScreen.js` | Tidak langsung | Subscription `leave_requests` melalui `src/services/permissionService.js:158-163`. |
| `src/screens/praktikan/FinePaymentScreen.js` | Tidak langsung | Membuat invoice melalui backend dan memantau Firestore lewat `paymentService`. |
| `src/screens/praktikan/PaymentHistoryScreen.js` | Tidak langsung | Memantau `payment_transactions` melalui `src/services/paymentService.js:88-93`. |
| `src/screens/asisten/LeaveReviewScreen.js:89` | Tidak langsung | Review izin melalui transaksi di `src/services/permissionService.js:243-247`. |
| `src/screens/asisten/LabLocationManageScreen.js:46` | Tidak langsung | Subscription dan update `labs` melalui `labService`. |
| `src/screens/aslab/BulkInsertScreen.js:67` | Tidak langsung | Subscription `labs`; penyimpanan bulk melalui `src/services/labService.js:353-405`. |
| `src/screens/aslab/LabTransferScreen.js:36` | Tidak langsung | Subscription dan transaksi transfer melalui `src/services/labService.js:454-555`. |
| `src/screens/maps/LabMapScreen.js:72-96` | Tidak langsung | Subscription `labs` dan `sessions` melalui service. |
| `src/screens/auth/LoginScreen.js`, `src/screens/auth/RegisterScreen.js` | Tidak langsung | Menggunakan Firebase Auth/Firestore melalui `authService`. |
| `src/features/rekap/RekapPresensiView.tsx` | Tidak langsung | Membaca sesi dan presensi melalui service/hook rekap. |

### 21.5 Layer komponen UI

Seluruh file pada `src/components/` berstatus **tidak ada hit Firebase langsung**. Komponen menerima data/callback dari screen atau membaca context. Contohnya:

| File | Jalur tidak langsung |
| --- | --- |
| `src/components/navigation/RoleRouteGuard.tsx` | Membaca role dari `AuthContext`; listener Auth berada di `src/context/AuthContext.js:73`. |
| `src/components/asisten/AttendanceRecapCard.js` | Menerima data presensi dari parent/feature. |
| `src/components/aslab/BulkStagingList.js` | Menyunting staging lokal; write dilakukan oleh `BulkInsertScreen` melalui `labService`. |
| `src/components/AppHeader.tsx` | Membaca state auth/context tanpa menjalankan query Firestore. |
| Komponen common, attendance, dan maps lainnya | Hanya presentasi dan callback; tidak mengimpor Firebase SDK. |

### 21.6 Layer context dan hooks

| File dan line | Status | Operasi/target |
| --- | --- | --- |
| `src/context/AuthContext.js:73` | Langsung | `onAuthStateChanged` berlangganan perubahan sesi Firebase Auth. |
| `src/context/AuthContext.js` melalui `getUserProfile` | Tidak langsung | Profil `users/{uid}` dibaca di `src/services/authService.js:184-185`. |
| `src/context/AppContext.tsx` | Tidak ada langsung | Mengolah state pengguna/theme dari `AuthContext`. |
| `src/hooks/useAttendance.js:46-92` | Tidak langsung | Subscription `sessions` dan `attendances` melalui `firestoreService`. |
| `src/hooks/useAttendance.js:203` | Tidak langsung | Submit presensi melalui `src/services/firestoreService.js:1091-1258`. |
| `src/hooks/useActivityNotifications.js:278` | Tidak langsung | Menulis push token melalui `src/services/notificationService.js:622-637`. |
| `src/hooks/useActivityNotifications.js:358-479` | Tidak langsung | Subscription `sessions` dan `labs` melalui service. |
| `src/hooks/useFinePaymentNotifications.js` | Akses instance/tidak langsung | Membaca Auth instance dan subscription denda melalui `src/services/paymentService.js:119-124`. |
| `src/hooks/useDevicePermissionsAndAlerts.js` | Tidak ada | Mengakses API perangkat Expo/NetInfo, bukan Firebase. |

### 21.7 Layer service aplikasi

#### Firebase Authentication dan profil

| File dan line | Operasi | Target |
| --- | --- | --- |
| `src/services/authService.js:96` | `createUserWithEmailAndPassword` | Firebase Authentication. |
| `src/services/authService.js:122` | `setDoc` | Membuat `users/{uid}`. |
| `src/services/authService.js:154` | `signInWithEmailAndPassword` | Firebase Authentication. |
| `src/services/authService.js:184-185` | `getDoc` | Membaca `users/{uid}`. |
| `src/services/authService.js:230-231` | `updateDoc` | Memperbarui `users/{uid}`. |

#### Sesi dan presensi

| File dan line | Operasi | Target |
| --- | --- | --- |
| `src/services/firestoreService.js:328-352` | `getDocs`/`getDoc` | Membaca koleksi/dokumen `sessions`. |
| `src/services/firestoreService.js:464` | `addDoc` | Membuat sesi baru. |
| `src/services/firestoreService.js:627-647` | `getDoc`/`updateDoc` | Memperbarui sesi. |
| `src/services/firestoreService.js:680-681` | `deleteDoc` | Menghapus sesi. |
| `src/services/firestoreService.js:697-721` | `getDoc`/`updateDoc` | Membuka sesi. |
| `src/services/firestoreService.js:766-845` | `getDoc`/`getDocs`/`setDoc` | Mencatat peserta tidak hadir dan membaca izin/presensi. |
| `src/services/firestoreService.js:908-998` | `updateDoc` | Auto-close atau menutup sesi. |
| `src/services/firestoreService.js:1045-1058` | `getDoc`/`getDocs` | Memeriksa presensi yang sudah ada. |
| `src/services/firestoreService.js:1091-1258` | `getDoc`/`setDoc` | Validasi sesi/lab dan submit `attendances`. |
| `src/services/firestoreService.js:1311-1315` | `getDocs` | Riwayat presensi praktikan. |
| `src/services/firestoreService.js:1335-1416` | `onSnapshot` | Subscription sesi dan presensi realtime. |

#### Laboratorium

| File dan line | Operasi | Target |
| --- | --- | --- |
| `src/services/labService.js:246` | `getDocs` | Membaca koleksi `labs`. |
| `src/services/labService.js:255` | `getDoc` | Membaca satu dokumen lab. |
| `src/services/labService.js:259-260` | `onSnapshot` | Subscription seluruh lab. |
| `src/services/labService.js:274` | `addDoc` | Membuat lab. |
| `src/services/labService.js:293` | `updateDoc` | Memperbarui lab. |
| `src/services/labService.js:305-316` | `getDocs`/`updateDoc` | Mengecek sesi aktif sebelum mengubah status lab. |
| `src/services/labService.js:353-355` | `writeBatch` | Bulk create lab. |
| `src/services/labService.js:388-405` | `runTransaction` | Bulk assignment anggota lab. |
| `src/services/labService.js:454-493` | `runTransaction` | Transfer praktikan antar-lab. |
| `src/services/labService.js:509-555` | `runTransaction` | Transfer Asprak/Aslab antar-lab. |

#### Izin, denda, pembayaran, dan notifikasi

| File dan line | Operasi | Target |
| --- | --- | --- |
| `src/services/permissionService.js:75-98` | `runTransaction` | Membuat `leave_requests`. |
| `src/services/permissionService.js:158-196` | `onSnapshot` | Subscription izin praktikan/seluruh izin. |
| `src/services/permissionService.js:243-247` | `runTransaction` | Review pengajuan izin. |
| `src/services/fineService.js:290-348` | `getDoc`/`setDoc` | Membaca izin dan membuat `fines`. |
| `src/services/fineService.js:386-425` | `onSnapshot` | Subscription denda praktikan/seluruh denda. |
| `src/services/paymentService.js:32` | Auth token | Mengambil Firebase ID token untuk backend. |
| `src/services/paymentService.js:88-93` | `onSnapshot` | Subscription `payment_transactions`. |
| `src/services/paymentService.js:119-124` | `onSnapshot` | Subscription `fines`. |
| `src/services/notificationService.js:622-637` | `setDoc` | Menyimpan token pada `users/{uid}/push_tokens` dan `device_push_tokens`. |
| `src/services/notificationService.js:685-686` | `deleteDoc` | Menghapus token dari kedua lokasi. |
| `src/services/remotePushDispatch.js:160-225` | `getDoc`/`getDocs` | Membaca token, sesi, lab, atau izin untuk menentukan penerima. |
| `src/services/remotePushDispatch.js:267-284` | `getDoc` | Melengkapi payload sesi/izin sebelum push. |

Service tanpa hit Firebase langsung adalah `aiService.js`, `aslabDashboardService.js`, `bulkTemplateService.js`, dan `locationService.js`. Service tersebut bekerja pada data lokal atau menerima data dari caller.

### 21.8 Layer AI lokal

`ai/model-edom.json` dan `ai/sentiment.js` berstatus **tidak ada hit Firebase**. Keduanya diproses lokal melalui `src/services/aiService.js`.

### 21.9 Layer backend

| File dan line | Status | Operasi/target |
| --- | --- | --- |
| `backend/src/firebaseAdmin.js:1-22` | Langsung | Inisialisasi Firebase Admin, Auth, dan Firestore dengan credential backend. |
| `backend/src/server.js:24-25` | Langsung | Membuat reference `fines` dan `payment_transactions`. |
| `backend/src/server.js:44` | Langsung | `verifyIdToken` melalui Firebase Admin Auth. |
| `backend/src/server.js:59` | Langsung | Membaca profil `users/{uid}`. |
| `backend/src/server.js:81-130` | Langsung | Transaction sinkronisasi `payment_transactions` dan `fines`. |
| `backend/src/server.js:181-238` | Langsung | Membaca denda lalu menulis transaksi pembayaran/invoice. |
| `backend/src/server.js:262` | Langsung | Membaca status transaksi pembayaran. |
| `backend/src/server.js:323` | Langsung | Membaca users untuk menentukan target kelas. |
| `backend/src/server.js:362-454` | Langsung | Membaca `sessions`, `leave_requests`, `labs`, dan `fines` untuk remote push. |
| `backend/src/pushClient.js:133-135` | Langsung | Membaca subcollection `users/{uid}/push_tokens`. |
| `backend/src/xenditClient.js` | Tidak ada Firebase | Hanya mengakses Xendit API. |

`backend/package.json`, `backend/package-lock.json`, dan `backend/.env.example` hanya mendukung instalasi/konfigurasi dan tidak melakukan hit saat dibaca.

### 21.10 Layer seeder

| File dan line | Status | Operasi/target |
| --- | --- | --- |
| `seeder/lib/firestoreClient.mjs:81` | Langsung | Membentuk endpoint Firestore REST. |
| `seeder/lib/firestoreClient.mjs:165` | Langsung | Request REST baca/tulis/hapus dokumen Firestore. |
| `seeder/lib/firestoreClient.mjs:200-223` | Langsung | Lookup dan pembuatan akun melalui Identity Toolkit REST. |
| `seeder/assign-random-practicums.mjs:80-113` | Langsung | Membaca, patch, atau menghapus dokumen lewat Firestore REST. |
| `seeder/assign-random-practicums.mjs:298-365` | Langsung | Memperbarui `sessions`, `labs`, dan `users.assignedLabIds`. |
| `seeder/seed-fsm-schedule.mjs:336-374` | Langsung | Membaca/menghapus dokumen Firestore saat purge jadwal. |
| `seeder/seed-fsm-schedule.mjs:409-417` | Tidak langsung | Menulis lab/sesi melalui `applySeedRecords`. |
| `seeder/seed-users.mjs:41` | Tidak langsung | Menulis user melalui `applySeedRecords`; Auth dibuat lewat Identity Toolkit bila diminta. |
| `seeder/seed-labs.mjs:13` | Tidak langsung | Menulis koleksi `labs`. |
| `seeder/seed-sessions.mjs:13` | Tidak langsung | Menulis koleksi `sessions`. |
| `seeder/seed-attendances.mjs:13` | Tidak langsung | Menulis koleksi `attendances`. |
| `seeder/seed-leave-requests.mjs:13` | Tidak langsung | Menulis koleksi `leave_requests`. |
| `seeder/seed-fines.mjs:13` | Tidak langsung | Menulis koleksi `fines`. |
| `seeder/seed-payment-transactions.mjs:13` | Tidak langsung | Menulis koleksi `payment_transactions`. |
| `seeder/seed-push-tokens.mjs:13` | Tidak langsung | Menulis data push token. |
| `seeder/seed-all.mjs` | Tidak langsung | Mengorkestrasi seluruh seeder di atas. |
| `seeder/lib/seedFixtures.mjs` | Tidak ada | Hanya membentuk object fixture sebelum dikirim oleh client. |

### 21.11 Layer skrip operasional

| File dan line | Status | Operasi/target |
| --- | --- | --- |
| `scripts/audit-session-labs.mjs:29-30` | Langsung | Firebase Admin membaca koleksi `labs` dan `sessions`. |
| `scripts/migrate-user-roles.mjs:31` | Langsung | Firebase Admin membaca koleksi `users`. |
| `scripts/migrate-user-roles.mjs:60` | Langsung | Memperbarui struktur role user. |
| `scripts/broadcast-dummy-notifications.mjs:19,188` | Langsung | Membentuk dan memakai endpoint Firestore REST. |
| `scripts/broadcast-dummy-notifications.mjs:41,51,188,215-264` | Langsung | Membaca/menulis data pendukung melalui REST. |
| `scripts/broadcast-dummy-notifications.mjs:71` | Bukan Firebase | Mengirim pesan ke Expo Push API. |

### 21.12 Layer infrastruktur Firebase

| File dan line | Peran terhadap hit Firebase |
| --- | --- |
| `firestore.rules:732-768` | Mengotorisasi operasi client pada koleksi `labs`. |
| `firestore.rules:771-819` | Mengotorisasi create/update/delete pada `sessions`. |
| `firestore.rules:822` dan seterusnya | Mengotorisasi akses `attendances`, izin, denda, pembayaran, dan token. |
| `firestore.indexes.json` | Menyediakan index yang diperlukan query Firestore; tidak melakukan request sendiri. |
| `firebase.json` dan `.firebaserc` | Mengarahkan Firebase CLI ke rules/index/project; tidak melakukan request saat aplikasi berjalan. |
| `google-services.json` | Konfigurasi Firebase Android client; tidak melakukan query sendiri. |

### 21.13 Layer build, asset, test, dan dokumentasi

| Layer/file | Status Firebase |
| --- | --- |
| `app.json`, `app.config.js`, `eas.json` | Tidak ada hit Firebase; hanya konfigurasi build. |
| `package.json`, lockfile, TypeScript, ESLint, dan Jest config | Tidak ada hit runtime. |
| Seluruh `assets/` | Tidak ada hit Firebase. |
| `tests/labServiceOperations.test.js:12-14` | Firebase dimock; tidak ada request jaringan. |
| `tests/permissionService.test.js:1-18` | Firestore dan config Firebase dimock; tidak ada request jaringan. |
| Test lainnya | Menjalankan unit test atau mock service; tidak ditujukan mengakses project Firebase nyata. |
| Seluruh dokumentasi Markdown dan `LICENSE` | Tidak ada hit Firebase. |

### 21.14 Ringkasan jalur hit Firebase

```mermaid
flowchart LR
    Route["Route/Screen"] --> Context["Context & Hooks"]
    Route --> Service["Client Services"]
    Context --> Service
    Service --> ClientSDK["Firebase Client SDK"]
    ClientSDK --> Auth["Firebase Auth"]
    ClientSDK --> Firestore["Cloud Firestore"]

    Mobile["Mobile App"] --> Backend["Express Backend"]
    Backend --> AdminSDK["Firebase Admin SDK"]
    AdminSDK --> Auth
    AdminSDK --> Firestore

    Seeder["Seeder/Scripts"] --> Rest["Firestore & Identity Toolkit REST"]
    Rest --> Auth
    Rest --> Firestore
```
