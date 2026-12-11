# User Flow, Role, dan Skema Auth

Dokumen ini menjadi kontrak operasional untuk autentikasi, otorisasi route, dan akses data aplikasi. Implementasi UI tidak boleh dianggap sebagai batas keamanan; keputusan akses akhir tetap berada pada Firestore Security Rules.

## Role dan Matriks Akses

| Area | Praktikan | Asisten/Asprak | Aslab | Tanpa Login |
|---|---:|---:|---:|---:|
| Login dan registrasi praktikan | Tidak | Tidak | Tidak | Ya |
| Dashboard, profil, peta lab | Ya | Ya | Ya | Tidak |
| Daftar sesi | Ya | Ya | Ya | Tidak |
| Presensi berbasis lokasi | Ya | Tidak | Tidak | Tidak |
| Pengajuan dan status izin | Ya | Tidak | Tidak | Tidak |
| Rekap seluruh presensi | Tidak | Ya | Ya | Tidak |
| Kelola laboratorium dan anggota | Tidak | Tidak | Ya | Tidak |
| Kelola dan buka/tutup sesi | Tidak | Ya | Tidak | Tidak |
| Review izin | Tidak | Ya | Tidak | Tidak |

Akun dapat memiliki lebih dari satu role. `roles` adalah hak akses yang diprovisikan, sedangkan role aktif adalah preferensi tampilan lokal dan harus selalu merupakan anggota `roles`.

## Skema `users/{uid}`

| Field | Tipe | Sumber | Dapat diubah pengguna | Aturan |
|---|---|---|---:|---|
| `uid` | string | Firebase Auth | Tidak | Sama dengan UID dokumen dan `request.auth.uid`. |
| `email` | string | Firebase Auth | Tidak | Sama dengan email token saat registrasi. |
| `nama` | string | Form/profil | Ya | Panjang 2–100 karakter. |
| `nomorInduk` | string | Form/provisioning | Tidak | Identitas akademik tetap. |
| `kelas` | string | Form/provisioning | Tidak | Wajib untuk akun yang memiliki role praktikan. |
| `role` | `praktikan \| asisten \| aslab` | Provisioning | Tidak | Role canonical/fallback dan harus ada di `roles`. |
| `roles` | array | Provisioning | Tidak | Satu sampai tiga role valid tanpa role lain. |
| `accountStatus` | `active \| suspended` | Provisioning | Tidak | Hanya akun aktif yang dapat memakai data aplikasi. |
| `createdAt` | timestamp | Server | Tidak | Tidak dapat diubah. |
| `updatedAt` | timestamp | Server | Otomatis | Harus sama dengan waktu request saat profil diperbarui. |

Registrasi publik hanya dapat membuat akun praktikan aktif dengan `role: "praktikan"` dan `roles: ["praktikan"]`. Pemberian role asisten, penambahan role kedua, perubahan kelas, dan suspensi akun harus dilakukan melalui Firebase Console atau backend administratif tepercaya.

## Alur Autentikasi dan Pemilihan Role

```mermaid
flowchart TD
  Start[Aplikasi dibuka] --> AuthState{Firebase Auth memiliki sesi?}
  AuthState -- Tidak --> Public[Route login dan registrasi]
  Public --> Login[Login atau registrasi praktikan]
  Login --> Profile[Ambil users/uid]
  AuthState -- Ya --> Profile
  Profile --> Validate{Profil lengkap, role valid, akun aktif?}
  Validate -- Tidak --> Reject[Hapus sesi dan tampilkan alasan]
  Validate -- Ya --> Roles[Normalisasi roles]
  Roles --> Stored{Role tersimpan masih diizinkan?}
  Stored -- Ya --> Restore[Pulihkan role aktif]
  Stored -- Tidak --> Default[Pilih role pertama]
  Restore --> Protected[Masuk route terlindungi]
  Default --> Protected
  Protected --> Switch{Pengguna mengganti role?}
  Switch -- Ya --> Allowed{Role ada dalam roles?}
  Allowed -- Ya --> Persist[Simpan preferensi lokal dan kembali ke dashboard]
  Allowed -- Tidak --> Protected
  Persist --> Protected
```

## User Flow Praktikan

```mermaid
flowchart TD
  Dashboard[Dashboard praktikan] --> Session[Melihat sesi]
  Session --> Open{Sesi terbuka dan kelas cocok?}
  Open -- Ya --> Choice{Tindakan}
  Open -- Tidak --> Wait[Menunggu sesi valid]
  Choice -->|Hadir| Permission[Minta izin lokasi]
  Permission --> Location[Ambil lokasi terbaru]
  Location --> Geo{Akurasi maksimal 50 m dan dalam radius?}
  Geo -- Ya --> Backend[Backend validasi identitas, sesi, lokasi, dan waktu]
  Backend --> Attendance[Transaksi attendance dan fine]
  Geo -- Tidak --> Retry[Tolak dan berikan petunjuk pemulihan]
  Choice -->|Izin| Reason[Isi alasan 10–1000 karakter]
  Reason --> Leave[Simpan leave_requests/sessionId_uid]
  Leave --> Status[Pantau keputusan asisten]
```

## User Flow Asisten

```mermaid
flowchart TD
  Dashboard[Dashboard Asprak] --> Create[Buat sesi pada lab yang ditugaskan]
  Create --> Open[Buka sesi]
  Open --> Monitor[Monitor rekap real-time]
  Monitor --> Review[Review izin pending]
  Review --> Decision[Setujui atau tolak dengan UID reviewer]
  Monitor --> Close[Tutup sesi menjadi selesai]
  Close --> Locked[Presensi dan izin baru ditolak]
```

## Proteksi Route

Proteksi diterapkan berlapis melalui `Stack.Protected` dan `Tabs.Protected`:

| Guard | Route |
|---|---|
| Publik | `/login`, `/register` |
| Semua akun aktif | `/(tabs)`, `/peta-lab` |
| Asisten | `/sesi`, `/review-izin`, tab Rekap |
| Aslab | `/dashboard-aslab`, `/lokasi-lab`, `/kelas`, `/bulk-insert`, `/transfer-lab`, tab Rekap |
| Praktikan | `/presensi-lokasi`, `/pengajuan-izin`, `/status-izin`, tab Presensi |

Perubahan role aktif menyebabkan route yang tidak lagi berhak diakses dilepas dari navigator dan pengguna dikembalikan ke dashboard.

## Kontrak Data Sensitif

- Presensi menggunakan ID deterministik `${sessionId}_${uid}` sehingga satu akun hanya dapat presensi sekali per sesi.
- Pengajuan izin menggunakan ID deterministik yang sama sehingga satu akun hanya dapat membuat satu pengajuan per sesi.
- Nama, NIM, kelas, dan UID pada presensi/izin diverifikasi terhadap profil server, bukan dipercaya dari input UI.
- Sesi baru menyimpan `classId` yang merujuk dokumen `classes` aktif serta kode `kelas` untuk kompatibilitas query lama.
- Presensi hanya diterima backend untuk sesi terbuka, assignment yang sesuai, lab aktif, lokasi maksimal berumur satu menit, akurasi maksimal 50 meter, bukan lokasi simulasi yang terdeteksi, dan jarak dalam radius lab.
- Attendance hadir dan fine tidak dapat dibuat langsung oleh client; keduanya ditulis atomik oleh Firebase Admin.
- Hanya asisten pemilik sesi yang dapat mengubah atau menghapus sesi tersebut.
- Keputusan izin menyimpan nama dan UID reviewer; pengajuan yang sudah diputuskan tidak dapat diproses ulang.

## Rekonsiliasi Ketidakhadiran Otomatis (Backend)

Selain fallback idempoten di aplikasi klien, backend menjalankan rekonsiliasi otoritatif via Firebase Admin SDK (`backend/src/attendanceReconciliation.js`) saat startup dan setiap interval periodik (`ATTENDANCE_RECONCILIATION_ENABLED=true`, default `ATTENDANCE_RECONCILIATION_INTERVAL_MS=60000`):

1. Memindai koleksi `sessions` pada lookback 7 hari terakhir yang telah melewati `jadwalSelesaiAt`.
2. Memeriksa setiap peserta aktif (`praktikan`) dalam `daftarPesertaIds` / `daftarPeserta` melalui transaksi Firestore per dokumen `${sessionId}_${studentId}`.
3. Melewati peserta yang sudah memiliki dokumen `attendances` atau dokumen `leave_requests` berstatus `approved`.
4. Membuat dokumen `attendances/{sessionId}_{studentId}` dengan status `TIDAK_HADIR` (`attendancePunctuality: "ABSENT"`, `recordedBy: "system_auto_close"`) secara atomik sehingga aman terhadap race condition saat presensi masuk bersamaan dengan penutupan sesi.
5. Menutup sesi menjadi `status: "closed"`, `statusSesi: "SELESAI"`, dan mengisi `autoClosedAt` apabila belum berstatus `SELESAI`.

## Provisioning dan Migrasi

1. Jalankan `npm run migrate:user-roles` untuk dry-run profil lama.
2. Tinjau profil tanpa role valid secara manual.
3. Jalankan `npm run migrate:user-roles -- --apply` menggunakan kredensial administratif.
4. Jalankan `npm run migrate:classes` untuk meninjau kelas/sesi lama, lalu `npm run migrate:classes:apply` setelah hasil dry-run disetujui.
4. Pastikan akun asisten memiliki `roles` yang memuat `asisten` dan `accountStatus: "active"`.
5. Deploy Rules dan indexes setelah migrasi data tervalidasi.

Perubahan role tidak disediakan melalui client mobile karena hak tersebut harus berada di administrative trust boundary.
