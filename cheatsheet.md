# Cheatsheet Lengkap Presentasi & Pemetaan Kode — Lab Attendance App

> **Tujuan Dokumen:** Referensi cepat bagi seluruh anggota tim untuk memahami **per User Story (Sprint 1 – Sprint 4)**: fitur apa yang dibangun, **kode ada di file & baris mana**, **potongan kode intinya**, serta **bagaimana menjelaskannya saat presentasi / tanya jawab**.

---

## 0. Peta Besar Arsitektur Aplikasi

### 0.1 Alur Lapisan Kode (`src/` & `backend/`)
```text
[ Layar & Route Expo Router ]   src/app/*.tsx  +  src/screens/**/*.js
            │ memanggil
[ Custom Hooks & Context ]      src/context/*  +  src/hooks/*.js
            │ memanggil
[ Service Layer (Logika/API) ]  src/services/*.js
            │ membaca/menulis
[ Cloud Firestore / Backend ]   firestore.rules  +  backend/src/server.js (Express + Xendit)
```

### 0.2 Peta Route & Proteksi (`src/app/_layout.tsx` & `src/app/(tabs)/_layout.tsx`)
| Area / Role | Route | File Layar / Tujuan | Guard (`_layout.tsx` / `RoleRouteGuard`) |
|---|---|---|---|
| Publik | `/login`, `/register` | `LoginScreen.js`, `RegisterScreen.js` | `guard={!isAuthenticated}` (`L38-L41`) |
| Tab Utama | `/(tabs)/index` (`Jadwal`) | `src/app/(tabs)/index.tsx` | `guard={isAuthenticated}` (`L43-L44`) |
| Tab Praktikan | `/(tabs)/presensi` | `src/app/(tabs)/presensi.tsx` | `Tabs.Protected guard={role === 'praktikan'}` (`L52-L66`) |
| Tab Asisten/Aslab | `/(tabs)/rekap` | `src/app/(tabs)/rekap.tsx` | `Tabs.Protected guard={role === 'asisten' \|\| role === 'aslab'}` (`L68-L82`) |
| Tab Profil | `/(tabs)/profil` | `src/app/(tabs)/profil.tsx` | Semua user terautentikasi (`L84-L95`) |
| Umum | `/peta-lab` | `LabMapScreen.js` | `guard={isAuthenticated}` (`L45-L48`) |
| Khusus `aslab` | `/dashboard-aslab`, `/lokasi-lab`, `/bulk-insert`, `/transfer-lab` | `AslabDashboardScreen.js`, `LabLocationManageScreen.js`, `BulkInsertScreen.js`, `LabTransferScreen.js` | `guard={role === 'aslab'}` (`L50-L67`) |
| Khusus `asisten` | `/sesi`, `/review-izin` | `src/app/sesi.tsx`, `LeaveReviewScreen.js` | `guard={role === 'asisten'}` (`L69-L78`) |
| Khusus `praktikan` | `/presensi-lokasi`, `/pengajuan-izin`, `/status-izin`, `/tagihan-denda`, `/riwayat-pembayaran` | `AttendanceCheckScreen.js`, `LeaveRequestScreen.js`, `LeaveStatusScreen.js`, `FinePaymentScreen.js`, `PaymentHistoryScreen.js` | `guard={role === 'praktikan'}` (`L80-L101`) |

---

## 1. Sprint 1 — Antarmuka, Navigasi Tab, & Design System

### `S1-01`: Dashboard Jadwal Sesi Sesuai Role
- **User Story:** Pengguna melihat jadwal sesi praktikum dan menu pintasan sesuai role aktif.
- **Lokasi Kode:**
  - `src/app/(tabs)/index.tsx` (`DashboardScreen`, `L55-L160`)
- **Bagian Kode & Fungsinya:**
  - `L63-L73`: Berlangganan koleksi `sessions` via `subscribeToSessions(...)` agar status sesi (`DIBUKA` / `DITUTUP`) terupdate langsung.
  - `L75-L82` (`sortedSessions`): Mengurutkan sesi berstatus `'open'` / `'DIBUKA'` ke paling atas daftar.
  - `L98-L121`: Percabangan `role === 'aslab'`, `role === 'asisten'`, atau `praktikan` untuk merender tombol `Shortcut` yang sesuai.

### `S1-02`: Navigasi Tab Bawah Terproteksi
- **User Story:** Pengguna bernavigasi antar tab Jadwal, Presensi, Rekap, dan Profil sesuai hak akses role.
- **Lokasi Kode:**
  - `src/app/(tabs)/_layout.tsx` (`TabLayout`, `L8-L99`)
- **Bagian Kode & Fungsinya:**
  - `L52-L66`: `<Tabs.Protected guard={role === 'praktikan'}>` menyembunyikan & mengunci tab **Presensi** untuk non-praktikan.
  - `L68-L82`: `<Tabs.Protected guard={role === 'asisten' || role === 'aslab'}>` membuka tab **Rekap** untuk Asprak maupun Aslab.

### `S1-03`: Tab Presensi & Riwayat Kehadiran Pribadi Praktikan
- **User Story:** Praktikan mengakses pintasan presensi lokasi, pengajuan izin, status izin, serta riwayat kehadirannya.
- **Lokasi Kode:**
  - `src/app/(tabs)/presensi.tsx` (`AttendanceTab`, `L36-L58`)
- **Bagian Kode & Fungsinya:**
  - `L36-L55` (`ACTIONS`): Daftar menu pintasan ke `/presensi-lokasi`, `/pengajuan-izin`, dan `/status-izin`.
  - Query `onSnapshot` pada koleksi `attendances` dengan filter `where('studentId', '==', user.uid)` untuk menampilkan riwayat presensi milik mahasiswa tersebut.

### `S1-04`: Tab Rekap Kehadiran Real-Time
- **User Story:** Asisten dan Aslab memantau rekap presensi peserta per sesi secara live.
- **Lokasi Kode:**
  - `src/app/(tabs)/rekap.tsx` (`RekapScreen`, `L15-L23`)
  - `src/features/rekap/RekapPresensiView.tsx` (`RekapPresensiView`, `L48-L60`)
- **Bagian Kode & Fungsinya:**
  - `rekap.tsx L17`: `<RoleRouteGuard allowedRole={['asisten', 'aslab']}>` memastikan hanya asisten & aslab yang bisa membuka halaman rekap.
  - `RekapPresensiView.tsx L48-L60`: Memakai `subscribeToSessions` & `subscribeToSessionAttendances`, ditambah filter `ALL` / `ON_TIME` / `LATE` serta pencarian nama/NIM.

### `S1-05`: Profil Identitas, Alih Mode Akun, & Tema
- **User Story:** Pengguna melihat profil resmi, mengganti mode role (bila memiliki multi-role), dan mengganti tema aplikasi.
- **Lokasi Kode:**
  - `src/app/(tabs)/profil.tsx` (`ProfileScreen`, `L11-L90`)
- **Bagian Kode & Fungsinya:**
  - `L27-L31` (`changeRole`): Memanggil `setActiveRole(nextRole)` dari `AuthContext`, lalu mengarahkan ke `/(tabs)`.
  - `L55-L79`: Menampilkan pilihan radio *Mode Akun* hanya jika `availableRoles.length > 1`.
  - `L81-L90`: Menampilkan menu cepat **Tagihan Denda** & **Riwayat Pembayaran** khusus `role === 'praktikan'`.

### `S1-06`: Design System, Container Mobile, & Komponen UI Bersama
- **User Story:** Aplikasi tampil rapi konsisten di Android, iOS, dan Web dengan tema terang/gelap.
- **Lokasi Kode:**
  - `src/components/ScreenContainer.tsx` (`L45-L137`)
  - `src/context/AppContext.tsx`, `src/theme/index.ts`, `src/components/AppHeader.tsx`
- **Bagian Kode & Fungsinya:**
  - `ScreenContainer.tsx L55-L58`: Menghitung `topInset` aman agar tidak menabrak notch/status bar Android & iOS.
  - `ScreenContainer.tsx L126-L130` (`mobileShell`): Membatasi lebar konten `maxWidth: 420` agar tampilan di browser tetap proporsional layaknya mobile app.

---

## 2. Sprint 2 — Autentikasi Firebase, Sesi Live, Presensi 1x, Izin & AI

### `SRS-FT-01` — Registrasi, Login, Logout, & Profil Firestore
- **User Story:** Pengguna mendaftar sebagai praktikan, login dengan Firebase Auth, dan menjaga profil sinkron dengan `users/{uid}`.
- **Lokasi Kode & Fungsi Inti:**
  1. **Konfigurasi Firebase & Persistence**: `src/config/firebase.js` (`L23-L74`) — Menggunakan `initializeAuth` + `getReactNativePersistence(ReactNativeAsyncStorage)` agar sesi login tidak hilang saat aplikasi ditutup di HP.
  2. **Registrasi + Rollback Yatim**: `src/services/authService.js` (`registerUser`, `L73-L139`)
     ```js
     // L96-L137: Buat akun Auth -> simpan users/{uid} sebagai 'praktikan' -> rollback jika gagal
     const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
     await setDoc(doc(db, 'users', user.uid), userProfile);
     // catch: await deleteUser(user) agar tidak meninggalkan akun Auth tanpa profil Firestore
     ```
  3. **Login & Pembacaan Profil**: `src/services/authService.js` (`loginUser` `L148-L165`, `getUserProfile` `L181-L215`).
  4. **State Global & Listener Auth**: `src/context/AuthContext.js` (`onAuthStateChanged` `L71-L107`, `setActiveRole` `L176-L188`) — Mengambil profil dari Firestore, memvalidasi status akun (`active`/`suspended`), dan menyimpan preferensi `activeRole` ke `AsyncStorage`.

### `SRS-FT-02` — CRUD Sesi Praktikum & Siklus Buka/Tutup Sesi
- **User Story:** Asisten membuat, mengubah, menghapus, membuka, dan menutup sesi yang terhubung ke `labs`.
- **Lokasi Kode & Fungsi Inti:**
  1. **Buat Sesi (`createSession`)**: `src/services/firestoreService.js` (`L174-L229`)
     - Validasi lab aktif via `getLabById` & cek penugasan Asprak `canAsprakManageLab` (`L183-L192`).
     - Mewarisi `gracePeriodMinutes` & `lateFineAmount` dari lab (`L204-L205`), set status awal `status: 'closed'`, `statusSesi: 'DITUTUP'`.
  2. **Ubah & Hapus Sesi**: `src/services/firestoreService.js` (`updateSession` `L263-L299`, `deleteSession` `L304-L319`).
  3. **Buka & Tutup Sesi**: `src/services/firestoreService.js` (`openSession` `L324-L361`, `closeSession` `L366-L394`)
     - `openSession`: Menulis `status: 'open'`, `statusSesi: 'DIBUKA'`, `waktuBuka: serverTimestamp()`, lalu memanggil `dispatchRemotePushNotification({ type: 'session_opened', sessionId })`.
     - `closeSession`: Menulis `status: 'closed'`, `statusSesi: 'SELESAI'`, `waktuTutup: serverTimestamp()`.
  4. **Layar UI Kelola Sesi**: `src/app/sesi.tsx` (`onSubmitCreateSession` `L101`, `onOpenEditModal` `L167`, `onConfirmOpenSession` `L221`) — Sesi berstatus `SELESAI` otomatis ditandai **Terkunci** agar tidak bisa diubah lagi.

### `SRS-FT-03` — Presensi 1 Kali per Sesi (Anti-Duplikasi)
- **User Story:** Praktikan hanya boleh tercatat hadir maksimal 1 kali per sesi saat sesi dibuka.
- **Lokasi Kode & Fungsi Inti:**
  1. **Pengecekan Awal (`checkExistingAttendance`)**: `src/services/firestoreService.js` (`L405-L429`) — Cek dokumen `${sessionId}_${studentId}` + query fallback `where('sessionId', '==', ...)` & `where('studentId', '==', ...)`.
  2. **Deterministic Document ID (`submitAttendance`)**: `src/services/firestoreService.js` (`L434-L607`, ID deterministik di `L548`)
     ```js
     // L548-L606: ID dokumen deterministik menjamin 1 mahasiswa hanya memiliki 1 dokumen per sesi
     const attendanceDocId = `${sessionId}_${studentId}`;
     const attendanceDocRef = doc(db, COLLECTIONS.ATTENDANCES, attendanceDocId);
     await setDoc(attendanceDocRef, payload);
     ```
  3. **Proteksi Server (`firestore.rules` `L600-L610`)**:
     ```javascript
     allow create: if isPraktikan() && validAttendanceCreate(attendanceId);
     allow update, delete: if false; // Mencegah overwrite dokumen ${sessionId}_${uid} yang sudah ada
     ```

### `SRS-FT-04` — Real-Time Listener (`onSnapshot`) & Live Recap
- **User Story:** Perubahan sesi dan presensi muncul langsung tanpa reload.
- **Lokasi Kode & Fungsi Inti:**
  1. **Listener Firestore**: `src/services/firestoreService.js` (`subscribeToSessions`, `subscribeToSessionAttendances`, `subscribeToUserAttendance`).
  2. **Hook Reaktif**: `src/hooks/useAttendance.js` (`useAttendance`, `L26-L150`) — Menyatukan 3 listener `onSnapshot` sekaligus (daftar sesi, presensi sesi terpilih, dan status presensi user) beserta cleanup otomatis saat unmount.
  3. **Komponen Rekap**: `src/components/asisten/AttendanceRecapCard.js` — Menampilkan badge `LIVE`, ringkasan jumlah peserta, dan daftar mahasiswa secara real-time.

### `SRS-FT-05` — Pengajuan Izin Ketidakhadiran
- **User Story:** Praktikan mengajukan izin untuk sesi terbuka yang sesuai kelasnya.
- **Lokasi Kode & Fungsi Inti:**
  1. **Layar Pengajuan**: `src/screens/praktikan/LeaveRequestScreen.js` (`L38-L50`) — Memfilter sesi yang `open`/`DIBUKA` dan `item.kelas === userClass`.
  2. **Transaksi Anti-Duplikasi**: `src/services/permissionService.js` (`submitLeaveRequest`, `L39-L127`)
     - Validasi panjang alasan 10–1.000 karakter (`L66-L72`).
     - Menggunakan `runTransaction` pada `leave_requests/${sessionId}_${studentId}` (`L96-L106`) untuk menolak pengajuan ganda, lalu mengirim remote push ke Asprak via `dispatchRemotePushNotification({ type: 'new_leave_request', ... })` (`L109-L113`).

### `SRS-FT-06` — Klasifikasi Sentimen Lokal EDOM (AI)
- **User Story:** Alasan izin diklasifikasikan otomatis oleh model AI lokal tanpa API eksternal.
- **Lokasi Kode & Fungsi Inti:**
  1. **Model & Inferensi**: `ai/model-edom.json` & `ai/sentiment.js`.
  2. **Service AI**: `src/services/aiService.js` (`analyzeSentiment`, `L9-L19`) — Memanggil `classifySentiment(text)` dan mengembalikan `{ category, status, scores, scoreType, experimental }`.
  3. **Badge UI**: `src/components/common/AIBadge.js` — Menampilkan prediksi AI sebagai bahan pertimbangan asisten (keputusan tetap dilakukan manual oleh asisten).

### `SRS-FT-07` — Review Izin Transaksional & Status Real-Time
- **User Story:** Asisten menyetujui atau menolak pengajuan izin, dan hasilnya tampil live di layar praktikan.
- **Lokasi Kode & Fungsi Inti:**
  1. **Review Transaksional**: `src/services/permissionService.js` (`reviewLeaveRequest`, `L200-L266`)
     - Memastikan dalam `runTransaction` hanya status `'pending'` yang dapat diubah (`L236-L240`), menyimpan `status` (`'approved'` / `'rejected'`), `reviewedBy`, `reviewedByUid`, dan `reviewedAt: serverTimestamp()`.
     - Memicu notifikasi ke praktikan via `dispatchRemotePushNotification({ type: 'leave_decision', ... })` (`L251-L255`).
  2. **Layar Asisten & Praktikan**: `src/screens/asisten/LeaveReviewScreen.js` (`L50-L95`) & `src/screens/praktikan/LeaveStatusScreen.js`.

### `SRS-FT-08` — Validasi Profil Domain, Protected Routes, & Firestore Rules
- **User Story:** Isolasi peran dan validasi skema dijaga di client sekaligus di server Firestore.
- **Lokasi Kode & Fungsi Inti:**
  1. **Validasi Domain Auth**: `src/domain/auth.ts` (`normalizeProfileRoles` `L29-L39`, `selectActiveRole` `L41-L49`, `validateAuthProfile` `L51-L98`).
  2. **Guard Route Komponen**: `src/components/navigation/RoleRouteGuard.tsx` (`L11-L23`) — Me-redirect ke `/(tabs)` jika `role` aktif tidak cocok dengan `allowedRole`.
  3. **Security Rules Server**: `firestore.rules` (`isActiveUser` `L21`, `hasRole` `L25`, `validUserData` `L44-L91`, `match /users/{userId}` `L505-L533`).

---

## 3. Sprint 3 — Geofencing Presensi, Peta Interaktif, & Push Notification

### `SRS-FT-09` — Halaman Presensi Khusus Berbasis Lokasi
- **User Story:** Praktikan mengakses layar terpisah (`/presensi-lokasi`) yang menampilkan informasi sesi, kelas, status radius, grace period, dan mencegah presensi ganda.
- **Lokasi Kode & Fungsi Inti:**
  1. **Route Guarded**: `src/app/presensi-lokasi.tsx` (`L5-L11`) — `<RoleRouteGuard allowedRole="praktikan">`.
  2. **Layar Presensi Lokasi**: `src/screens/praktikan/AttendanceCheckScreen.js` (`L21-L358`)
     - `L41-L65`: Menghitung state `isSessionOpen`, `isClassMatched`, `isAlreadyAttended`, dan `isInsideRadius`.
     - `L158-L221` (`handleSubmitAttendance`): Memperbarui lokasi GPS terbaru (`refreshDeviceLocation()`), mengecek radius, memanggil `submitAttendance()`, dan menampilkan dialog hasil (termasuk tombol arah ke `/tagihan-denda` bila tercatat terlambat).
     - `L223-L232` (`disabledReason`): Mengunci tombol **"Konfirmasi Presensi"** dengan alasan spesifik bila sesi tutup, kelas beda, GPS kosong, di luar radius, atau sudah presensi.
  3. **Kartu Status Radius**: `src/components/attendance/RadiusStatusCard.js` (`L6-L100`) — Menampilkan koordinat, akurasi (`±X m`), dan perbandingan jarak terhadap radius lab.

### `SRS-FT-10` — Validasi Koordinat, Akurasi GPS, & Geofencing Haversine
- **User Story:** Sistem mengambil koordinat perangkat, menghitung jarak ke lab dengan rumus Haversine, serta memblokir presensi bila di luar radius atau akurasi > 50 meter (baik di client maupun `firestore.rules`).
- **Lokasi Kode & Fungsi Inti:**
  1. **Layanan Lokasi**: `src/services/locationService.js`
     - `L4`: `export const MAX_LOCATION_ACCURACY_METERS = 50;`
     - `L14-L55` (`validateCoordinates`): Validasi rentang Latitude (`-90..90`) & Longitude (`-180..180`).
     - `L57-L74` (`calculateDistanceMeters`): Implementasi rumus **Haversine** (`earthRadiusMeters = 6_371_000`) untuk menghitung jarak meter antar dua koordinat.
     - `L92-L150` (`getCurrentDeviceLocation`): Cek GPS menyala (`hasServicesEnabledAsync`), cek/minta izin lokasi, ambil posisi `Accuracy.High`, tolak jika lokasi > 60 detik (`LOCATION_MAX_AGE_MS`) atau akurasi > 50 m.
  2. **Validasi Bisnis Sebelum Write**: `src/services/firestoreService.js` (`submitAttendance`, `L434-L537`) — Cek sesi terbuka (`L462-L473`), kecocokan kelas (`L475-L482`), lab aktif (`L491-L497`), akurasi GPS (`L503-L513`), usia lokasi (`L514-L524`), jarak Haversine $\le$ `labRadiusMeters` (`L526-L536`), dan anti-duplikasi (`L539-L545`).
  3. **Validasi Server Anti-Bypass (`firestore.rules` `validAttendanceCreate`, `L261-L359`)**:
     ```javascript
     // L269, L325-L348: Server menghitung jarak ulang secara independen!
     let calculatedDistance = attendance.location.distance(lab.location);
     // Syarat wajib di server:
     attendance.locationAccuracyMeters <= 50 &&
     calculatedDistance <= lab.radiusMeters &&
     math.abs(attendance.distanceMeters - calculatedDistance) <= 2 &&
     attendance.studentClass == session.kelas
     ```

### `SRS-FT-11` — Pengelolaan Lokasi & Radius Laboratorium
- **User Story:** Pengelola lab menyimpan koordinat lintang/bujur & radius lab pada koleksi `labs` agar dijadikan acuan presensi & sesi.
- **Lokasi Kode & Fungsi Inti:**
  1. **Layanan CRUD Lab**: `src/services/labService.js` (`createLab`, `updateLab`, `setLabActiveState`, `subscribeToLabs`).
  2. **Layar Kelola Lab**: `src/screens/asisten/LabLocationManageScreen.js` (`L65-L140`) — Dilengkapi tombol *"Gunakan Lokasi Perangkat"* (`fillCurrentLocation`, `L89-L103`), auto-scroll + `[EDIT MODE]` saat klik *"Ubah"* (`startEditing`, `L65-L87`), dan dialog konfirmasi Aktifkan/Nonaktifkan (`toggleLabState`).
  3. **Route**: `src/app/lokasi-lab.tsx` (pada Sprint 4 dijaga oleh `allowedRole="aslab"`).

### `SRS-FT-12` — Peta Laboratorium Interaktif & Activity Sheet
- **User Story:** Pengguna melihat peta dengan marker seluruh lab aktif dan posisi live pengguna; saat lab dipilih, muncul sesi berlangsung & berikutnya.
- **Lokasi Kode & Fungsi Inti:**
  1. **Layar Peta**: `src/app/peta-lab.tsx` & `src/screens/maps/LabMapScreen.js`
     - `L23-L33`: Muat `MapView` & `Marker` dari `react-native-maps` di native (Android/iOS), atau fallback radar UI di web.
     - `L44-L57`: Hubungkan `useDevicePermissionsAndAlerts({ watchLocation: true })` untuk melacak pergerakan posisi user.
     - `L94-L114` (`currentSession`, `nextSession`): Memfilter sesi `DIBUKA` (berlangsung) dan `DITUTUP` (berikutnya) untuk lab yang dipilih.
     - `L201-L242`: Render marker biru posisi pengguna + marker hijau setiap lab aktif.
  2. **Sheet Detail Aktivitas Lab**: `src/components/maps/LabActivitySheet.js` (`L55-L115`) — Menampilkan card *"Sesi Berlangsung"* dan *"Sesi Berikutnya"* ketika marker/item lab diketuk.

### `SRS-FT-13` — Push Notification Aktivitas (Lokal + Remote FCM/Expo Push)
- **User Story:** Pengguna mendapat notifikasi saat sesi dibuka, jadwal berubah, pengajuan izin baru masuk (Asprak), atau keputusan izin diberikan (Praktikan), serta navigasi ke layar terkait saat notifikasi ditekan.
- **Lokasi Kode & Fungsi Inti:**
  1. **Service Notifikasi**: `src/services/notificationService.js`
     - `L67-L131` (`ensureNotificationPermission`): Buat channel Android `'praktikum'` & minta izin OS Android 13+/iOS.
     - `L134-L193` (`registerForPushNotifications`) & `syncUserPushToken`: Ambil `ExpoPushToken` dan simpan ke `users/{uid}/push_tokens`.
     - `L196-L230+` (`sendLocalNotification`, `notifySessionOpened`, `notifyScheduleChanged`, `notifyLeaveDecision`, `notifyNewLeaveRequest`).
  2. **Hook Global & Deep-Link**: `src/hooks/useActivityNotifications.js` (dipasang di `RootNavigator`, `src/app/_layout.tsx L15`)
     - `L44-L73` (`isSessionRelevantForStudent`): Memastikan notifikasi sesi/jadwal hanya dikirim ke praktikan dengan kelas yang cocok atau terdaftar di `daftarPeserta`.
     - `L99-L132` (`detectSessionNotificationEvents`): Mendeteksi transisi `DITUTUP -> DIBUKA` dan perubahan field jadwal (`hari`, `jamMulai`, `jamSelesai`, `ruangLab`, `labId`, `topikMateri`).
     - `L200-L222` (`resolveNotificationRoute`) & `L248-L272`: Membuka halaman tujuan saat notifikasi diketuk (baik saat aplikasi aktif maupun *cold-start* dari kondisi tertutup).
  3. **Remote Push Dispatcher (Client -> Backend -> Expo Push API)**:
     - `src/services/remotePushDispatch.js` (`dispatchRemotePushNotification`, `L20-L47`): Mengirim event terautentikasi (`Bearer <Firebase ID Token>`) ke `POST /api/notifications/dispatch`.
     - `backend/src/server.js` (`L348-L478`): Memvalidasi role pengirim di server lalu mem-broadcast push ke token perangkat target melalui Expo Push API (`sendPushToUsers`).

### `SRS-FT-14` — Penanganan Izin OS & Kondisi Perangkat
- **User Story:** Aplikasi meminta izin lokasi & notifikasi dengan benar serta menampilkan banner jelas saat izin ditolak/diblokir, GPS mati, koordinat kosong, atau internet terputus.
- **Lokasi Kode & Fungsi Inti:**
  1. **Hook Monitor Hardware & Izin**: `src/hooks/useDevicePermissionsAndAlerts.js` (`L8-L255`)
     - `L29-L70` (`checkLocationStatus`): Cek izin foreground, cek status GPS hardware (`Location.hasServicesEnabledAsync()`), dan ambil posisi terkini.
     - `L73-L136` (`requestLocationPermission`, `requestNotificationPermission`): Mendeteksi status `'granted'`, `'denied'`, hingga `'blocked'` (`canAskAgain === false`) dan memicu `openSettings()` (`Linking.openSettings()`).
     - Memantau `NetInfo` (status internet) dan `AppState` (otomatis refresh status saat user kembali dari Pengaturan HP).
  2. **Banner Peringatan UI**: `src/components/common/DeviceConditionBanner.js` (`L13-L116`) — Menampilkan 5 status (*Izin Lokasi*, *GPS*, *Koordinat*, *Internet*, *Notifikasi*) lengkap dengan tombol aksi perbaikan.

---

## 4. Sprint 4 — Aslab, Bulk/Transfer Lab, Denda Grace Period, & Xendit Payment

### `SRS-FT-15` — Peran Aslab, Route Guard, & Security Rules
- **User Story:** Menambahkan peran `'aslab'` secara resmi lengkap dengan validasi profil, route guard, dan pembatasan akses Firestore.
- **Lokasi Kode & Fungsi Inti:**
  1. **Tipe & Validasi Role**:
     - `src/types/index.ts`: Menambahkan `'aslab'` pada `PeranPengguna`.
     - `src/domain/auth.ts` (`L3`, `L29-L98`): `AUTH_ROLES = ['praktikan', 'asisten', 'aslab']`; mewajibkan `kelas` hanya jika `'praktikan'` ada di dalam `roles`.
  2. **Aturan Keamanan Server (`firestore.rules`)**:
     - `L32-L42`: `isAsisten()` (`hasRole('asisten') || hasRole('aslab')`), `isAslab()` (`hasRole('aslab')`), `isPraktikan()`.
     - `L535-L569`: Koleksi `labs` hanya boleh dibuat/diubah oleh `isAslab()`.
     - `L632-L651`: `fines` hanya bisa dibuat praktikan saat terlambat (update/delete `false`); `payment_transactions` hanya bisa dibaca pemilik/`aslab` dan dilarang ditulis dari client (`allow create, update, delete: if false`).

### `SRS-FT-16` — Kebijakan Laboratorium (Mata Kuliah, Grace Period, Nominal Denda)
- **User Story:** Aslab mengonfigurasi data lab termasuk `courseCode`, `courseName`, koordinat, `radiusMeters`, `gracePeriodMinutes`, dan `lateFineAmount`.
- **Lokasi Kode & Fungsi Inti:**
  - `src/services/labService.js` (`L25-L45`, `L110-L260`): Validasi nilai numerik positif untuk `radiusMeters`, minimal `0` untuk `gracePeriodMinutes` dan `lateFineAmount`, serta pemetaan field kebijakan lab.
  - `src/screens/asisten/LabLocationManageScreen.js` (`L174-L265`): Input form kebijakan lab dan daftar ringkasan kebijakan tiap lab.

### `SRS-FT-17` — 3 Jenis Bulk / Single Insert Terpisah + CSV Template + Staging ScrollView
- **User Story:** Aslab dapat menginput batch terpisah untuk (1) Lab per Matkul, (2) Praktikan ke Lab, dan (3) Asprak ke Lab, mengunduh template CSV, serta melakukan *accept/deny* & *edit inline* sebelum commit ke Firestore.
- **Lokasi Kode & Fungsi Inti:**
  1. **Template & Parser CSV**: `src/services/bulkTemplateService.js`
     - `L3-L27` (`BULK_FIELD_CONFIG`): Mendefinisikan skema kolom terpisah untuk `'labs'`, `'students'`, dan `'asprak'`.
     - `L62-L89` (`downloadBulkTemplate`): Unduh file `.csv` di Web atau buka share sheet di Android/iOS (`Share.share`).
     - `parseBulkCsvText` & `validateBulkRowData`: Parsing CSV dan validasi field wajib per baris.
  2. **Komponen Staging Interaktif**: `src/components/aslab/BulkStagingList.js` — Merender preview baris hasil parsing CSV di `ScrollView`, memungkinkan Aslab mengubah status **Terima / Tolak** (*accept/deny*) dan mengedit nilai sel yang kosong/invalid secara inline sebelum disimpan.
  3. **Transaksi Simpan ke Firestore**: `src/services/labService.js`
     - `bulkCreateLabsByCourse` (`L263-L313`): Menyimpan batch lab via `writeBatch` dengan proteksi kode lab unik dalam batch.
     - `bulkAssignStudentsToLab` & `bulkAssignAspraksToLab` (`L315-L365`): Memakai `runTransaction` + `mergeLabMembers` untuk menggabungkan anggota tanpa duplikasi `uid`/`nomorInduk`.
  4. **Layar Utama**: `src/screens/aslab/BulkInsertScreen.js` (`L25-L60`) & `src/app/bulk-insert.tsx`.

### `SRS-FT-18` — Transfer Anggota Antar Laboratorium Tanpa Ubah Jadwal
- **User Story:** Aslab memindahkan praktikan atau asprak/aslab dari lab asal ke lab tujuan tanpa mengubah jadwal praktikum.
- **Lokasi Kode & Fungsi Inti:**
  - `src/services/labService.js`:
    - `transferStudentBetweenLabs` (`L382-L435`): Di dalam `runTransaction`, membaca kedua lab secara atomik, menghapus praktikan dari `studentMembers` & `studentIds` lab asal, dan memindahkannya ke lab tujuan tanpa menyentuh `sessions`.
    - `transferAsprakBetweenLabs` (`L437-L499`): Memindahkan `asprakMembers`/`asprakIds` (atau `aslabId` penanggung jawab lab) ke lab tujuan.
  - `src/screens/aslab/LabTransferScreen.js` & `src/app/transfer-lab.tsx`.

### `SRS-FT-19` — Dashboard Keberlangsungan Lab & Keuangan Denda Aslab
- **User Story:** Aslab memantau 6 blok dashboard operasional lab dan keuangan denda dengan filter **Hari Ini**, **7 Hari**, dan **Bulan Ini**.
- **Lokasi Kode & Fungsi Inti:**
  1. **Layanan Agregasi**: `src/services/aslabDashboardService.js`
     - `filterByPeriod` (`L22-L67`): Filter murni data berdasarkan periode `'hari'`, `'minggu'` (7 hari inklusif), atau `'bulan'`.
     - `buildAslabDashboardMetrics` (`L84-L222`): Menggabungkan koleksi `labs`, `sessions`, `attendances`, dan `fines` menjadi KPI lab & praktikan unik, status tiap lab (`BERLANGSUNG`/`TERJADWAL`/`IDLE`), jadwal berlangsung/mendatang, riwayat kegiatan, dan ringkasan keuangan denda.
  2. **Komponen Kartu Dashboard**: `src/components/aslab/LabActivitySummaryCard.js` (`KpiMetricsCard`, `LabStatusCard`, `FineFinanceSummaryCard`).
  3. **Layar Dashboard**: `src/screens/aslab/AslabDashboardScreen.js` (`L45-L60`) & `src/app/dashboard-aslab.tsx`.

### `SRS-FT-20` — Pengelolaan Sesi & Presensi Terfokus Asprak
- **User Story:** Asprak hanya mengelola sesi dan presensi untuk laboratorium/sesi yang menjadi tanggung jawabnya.
- **Lokasi Kode & Fungsi Inti:**
  - `src/services/firestoreService.js`:
    - `canAsprakManageLab` (`L67-L75`) & `canAsprakModifySession` (`L87-L106`).
    - `filterSessionsForAsprak` (`L240-L258`): Menampilkan sesi milik Asprak (`asistenId === asprakUid`) atau sesi pada lab yang mencantumkan `asprakUid` di `lab.asprakIds`.
  - `src/app/sesi.tsx` (`L88-L93`, `L334-L345`): Memfilter `displayedSessions`, menampilkan banner *Pengelolaan Sesi Terfokus Asprak*, dan menampilkan badge ketepatan waktu (`TEPAT WAKTU` / `TERLAMBAT`) pada rekap peserta.
  - `firestore.rules` (`canManageSessionLab`, `L168-L175`): Menegakkan di sisi server bahwa hanya Asprak pada `asprakIds` (atau saat `asprakIds` masih kosong) yang boleh create/update/delete sesi lab tersebut.

### `SRS-FT-21` — Engine Grace Period, Denda Idempoten, & Excused Absence
- **User Story:** Keterlambatan dihitung terhadap `waktuBuka + gracePeriodMinutes`; presensi lewat batas menghasilkan tepat 1 dokumen denda (`fines/{sessionId}_{studentId}`) tanpa mengubah `statusKehadiran: 'HADIR'`; izin disetujui berstatus *Excused Absence* dan bebas denda.
- **Lokasi Kode & Fungsi Inti:**
  1. **Kalkulasi Ketepatan Waktu (`evaluateAttendanceLateness`)**: `src/services/fineService.js` (`L62-L88`)
     ```js
     // L71-L82: deadlineMs = startMs + graceMinutes * 60_000
     // Jika attendanceMs <= deadlineMs (termasuk tepat sama dengan deadline) -> ON_TIME (lateMinutes: 0)
     // Jika attendanceMs > deadlineMs -> LATE (lateMinutes: Math.max(1, Math.ceil(diffMs / 60_000)))
     ```
  2. **Pembuatan Denda Idempoten (`createLateFineIfNeeded`)**: `src/services/fineService.js` (`L104-L190`)
     - Menggunakan ID deterministik `${session.id}_${student.studentId}` (`L119`).
     - Cek apakah dokumen denda sudah ada (`L123-L132`) $\rightarrow$ tolak duplikasi.
     - Cek `leave_requests/${session.id}_${student.studentId}` (`L135-L151`) $\rightarrow$ jika `status === 'approved'`, bebaskan dari denda (*Excused Absence*).
     - Jika belum ada dan tidak izin, buat dokumen `fines` dengan `paymentStatus: 'pending'`.
  3. **Integrasi saat Presensi**: `src/services/firestoreService.js` (`submitAttendance`, `L557-L627`) — Tetap mencatat `statusKehadiran: 'HADIR'` (`L591`) meskipun terlambat.
  4. **Penegasan UI Izin**: `src/screens/asisten/LeaveReviewScreen.js` (`L68-L80`) — Menegaskan di dialog bahwa izin disetujui berstatus *"Tidak Hadir dengan Izin (Excused Absence)"* dan bebas denda.

### `SRS-FT-22` — Backend Pembayaran Xendit Test Mode & Webhook Verification
- **User Story:** Aplikasi mobile berkomunikasi dengan server backend Express untuk membuat invoice Xendit dan menerima callback webhook secara aman tanpa secret key di React Native.
- **Lokasi Kode & Fungsi Inti:**
  1. **Firebase Admin SDK**: `backend/src/firebaseAdmin.js` (`L1-L32`) — Menginisialisasi `adminAuth` dan `adminDb` dari `FIREBASE_SERVICE_ACCOUNT_JSON` / `applicationDefault()`.
  2. **Client & Verifikator Xendit**: `backend/src/xenditClient.js`
     - `createXenditInvoice` (`L43-L83`): Memanggil `POST https://api.xendit.co/v2/invoices` memakai Basic Auth `XENDIT_SECRET_KEY`.
     - `verifyXenditCallbackToken` (`L94-L112`): Membandingkan `x-callback-token` dengan `crypto.timingSafeEqual` agar aman dari timing attack.
     - `mapXenditStatusToPaymentStatus` (`L115-L127`): `PAID`/`SETTLED` $\rightarrow$ `'success'`, `PENDING` $\rightarrow$ `'pending'`, selainnya $\rightarrow$ `'failed'`.
  3. **Endpoint Express**: `backend/src/server.js`
     - `authenticate` (`L34-L55`): Memverifikasi `Bearer <Firebase ID Token>` lewat `adminAuth.verifyIdToken(...)`.
     - `POST /api/payments/create` (`L169-L256`): Memastikan hanya pemilik tagihan (`fine.studentId === req.user.uid`) dan belum lunas, lalu membaca `fine.amount` langsung dari Firestore, membuat invoice Xendit, dan menulis `payment_transactions/{externalId}` + update `fines/{fineId}`.
     - `POST /api/payments/webhook` (`L290-L318`) & `GET /api/payments/status/:externalId` (`L259-L287`): Memanggil `updatePayment()` (`L80-L166`) yang menjalankan `adminDb.runTransaction` untuk memperbarui `payment_transactions` dan `fines` secara sinkron (status `'success'` dikunci permanen di `L95-L97`), lalu mengirim remote push ke praktikan (`L137-L163`).

### `SRS-FT-23` — Tagihan Denda & Riwayat Pembayaran Persisten
- **User Story:** Praktikan melihat daftar tagihan denda, membuka halaman checkout Xendit, mengecek status real-time, dan melihat riwayat transaksi yang tetap tersimpan setelah aplikasi ditutup.
- **Lokasi Kode & Fungsi Inti:**
  1. **Service Pembayaran Client**: `src/services/paymentService.js`
     - `createFinePaymentTransaction` (`L48-L57`) & `syncPaymentStatus` (`L60-L68`): Menembak backend dengan `Authorization: Bearer ${token}`.
     - `subscribeStudentPaymentTransactions` (`L71-L99`) & `subscribeStudentFinesRealtime` (`L102-L124`): Listener Firestore `onSnapshot` milik `studentId`.
  2. **Rute & Layar Tagihan**: `src/app/tagihan-denda.tsx` (`handlePay` membuka `result.invoiceUrl` via `Linking.openURL` di `L68`; `handleCheckStatus` memanggil `syncPaymentStatus` di `L90`) & `src/screens/praktikan/FinePaymentScreen.js`.
  3. **Rute & Layar Riwayat**: `src/app/riwayat-pembayaran.tsx` & `src/screens/praktikan/PaymentHistoryScreen.js`.

### `SRS-FT-24` — Notifikasi Tagihan/Pembayaran & Finalisasi Antarmuka 3 Peran
- **User Story:** Praktikan menerima notifikasi otomatis ketika tagihan denda dibuat atau status pembayaran berubah, serta seluruh 3 peran memiliki navigasi terproteksi yang seragam.
- **Lokasi Kode & Fungsi Inti:**
  1. **Hook Notifikasi Denda & Pembayaran**: `src/hooks/useFinePaymentNotifications.js` (`L12-L89`, dipasang di `src/app/_layout.tsx L16`)
     - `L44-L51`: Jika dokumen `fine` baru terdeteksi pada snapshot, panggil `notifyFineCreated(...)`.
     - `L56-L75`: Jika `paymentStatus` berubah, panggil `notifyPaymentSuccess(...)` atau `notifyPaymentFailedOrPending(...)`.
  2. **Finalisasi Navigasi 3 Peran**:
     - `src/app/_layout.tsx` (`L50-L102`), `src/app/(tabs)/_layout.tsx`, `src/app/(tabs)/index.tsx`, `src/app/(tabs)/profil.tsx`, dan `src/components/AppHeader.tsx`.

---

## 5. Panduan Kilat Presentasi & Tanya Jawab (Q&A)

| Pertanyaan Penguji | Bagian Kode Bukti yang Ditunjukkan | Inti Jawaban |
|---|---|---|
| **Bagaimana mencegah presensi ganda atau denda ganda?** | `firestoreService.js L548-L606` (`${sessionId}_${studentId}`), `fineService.js L119`, `firestore.rules L607-L609, L641` | Memakai ID dokumen deterministik `${sessionId}_${studentId}` dan `firestore.rules` melarang `update`/`delete` pada `attendances` dan `fines`, sehingga duplikasi ditolak di level database. |
| **Bagaimana jika koordinat GPS dipalsukan dari HP?** | `locationService.js L57-L143`, `firestore.rules L267-L348` | Client memvalidasi akurasi $\le 50$ m & usia $\le 60$ detik, dan server `firestore.rules` menghitung ulang jarak langsung dari server via `attendance.location.distance(lab.location) <= lab.radiusMeters`. |
| **Mengapa pembayaran Xendit perlu backend Node.js terpisah?** | `backend/src/xenditClient.js L6-L18, L94-L112`, `backend/src/server.js L169-L256` | Agar `XENDIT_SECRET_KEY` dan `XENDIT_WEBHOOK_TOKEN` tidak pernah terekspos ke bundle React Native, nominal denda diambil dari Firestore oleh server (bukan input client), dan webhook diverifikasi dengan `crypto.timingSafeEqual`. |
| **Bagaimana cara kerja keterlambatan & status kehadiran?** | `fineService.js L62-L88`, `firestoreService.js L576-L627` | Batas waktu = `waktuBuka + gracePeriodMinutes`. Tepat di batas (`<=`) tetap `ON_TIME`. Jika lewat, terbuat 1 denda, namun `statusKehadiran` tetap `'HADIR'` dan tidak berubah setelah bayar. |
| **Bagaimana cara AI membaca alasan izin tanpa internet?** | `ai/sentiment.js`, `src/services/aiService.js L9-L19` | Menggunakan bobot model `LinearSVC` yang sudah dibundle ke JSON (`ai/model-edom.json`) dan dijalankan lokal secara sinkron; hasilnya hanya saran (`experimental: true`), bukan auto-approve. |
| **Bagaimana pembatasan akses 3 peran (`aslab`, `asisten`, `praktikan`)?** | `src/domain/auth.ts`, `src/app/_layout.tsx L50-L102`, `firestore.rules L25-L42` | Keamanan berlapis: UI menu menyesuaikan `role`, routing dilindungi `Stack.Protected`/`Tabs.Protected`/`RoleRouteGuard`, dan seluruh query/mutasi divalidasi di server oleh `firestore.rules` berdasarkan `users/{uid}.roles`. |
