# Firestore Seeder (`seeder/`)

Folder ini berisi skrip seeding modular untuk seluruh koleksi Cloud Firestore pada proyek **Presensi Praktikum Mobile**. Seluruh dokumen seed mengikuti kontrak [firestore.rules](../firestore.rules) dan menggunakan prefix ID deterministik (`seed-*` / `${sessionId}_${uid}`) agar tidak bentrok dengan data asli.

## Daftar Skrip

| Skrip | Perintah npm | Koleksi Firestore | Isi Fixture Utama |
|---|---|---|---|
| `seeder/seed-users.mjs` | `npm run seed:users` | `users` *(+ Firebase Auth dengan `--with-auth`)* | 7 akun (1 Aslab, 1 Asprak, 3 Praktikan kelas A, 2 Praktikan kelas B) |
| `seeder/seed-labs.mjs` | `npm run seed:labs` | `labs` | 2 lab dengan `pertemuanPerMinggu: 2`, `totalPertemuan: 12`, dan `jadwalMingguan` |
| `seeder/seed-sessions.mjs` | `npm run seed:sessions` | `sessions` | 5 sesi multi-pertemuan lintas minggu lengkap dengan `jadwalMulaiAt`, `jadwalSelesaiAt`, dan `autoClosedAt` |
| `seeder/seed-attendances.mjs` | `npm run seed:attendances` | `attendances` | 5 catatan mencakup `HADIR (ON_TIME)`, `HADIR (LATE >15 mnt pasca mulai)`, dan `TIDAK_HADIR (ABSENT)` |
| `seeder/seed-leave-requests.mjs` | `npm run seed:leaves` | `leave_requests` | 3 pengajuan izin dengan `labId` (`pending`, `approved`, `rejected`) |
| `seeder/seed-fines.mjs` | `npm run seed:fines` | `fines` | 3 tagihan denda (`pending`, `success`, `failed`) |
| `seeder/seed-payment-transactions.mjs` | `npm run seed:payments` | `payment_transactions` | 3 transaksi Xendit Test Mode yang merujuk pada `fines` |
| `seeder/seed-push-tokens.mjs` | `npm run seed:push-tokens` | `users/{uid}/push_tokens` | 2 dokumen token perangkat privat |
| `seeder/seed-all.mjs` | `npm run seed:all` | Seluruh 8 kelompok koleksi berurutan | Total 30 dokumen terelasi |

Sebelum menerapkan Rules terbaru pada database lama, jalankan `npm run migrate:leave-lab-ids` untuk dry run lalu `npm run migrate:leave-lab-ids:apply` setelah hasilnya diperiksa.
| `seeder/seed-fsm-schedule.mjs` | `npm run seed:fsm-schedule` | `labs` & `sessions` *(+ `--reset-non-users`)* | 4 lab resmi (`Lab B`, `Lab C`, `Lab D`, `Lab AP`) & 36 jadwal sesi kelas tunggal (`A–F`, tanpa akhiran `2`) |
| `seeder/assign-random-practicums.mjs` | `npm run seed:assign-practicums` | `sessions`, `labs`, & `users` *(+ `--prune-unassigned`)* | Pembagian 7 praktikum per kelas sesuai `user.kelas` praktikan & 1 kelas penuh (`A/B/C/D`) per Asprak |
| `seeder/seed-weekly-attendances.mjs` | `npm run seed:weekly-attendances` | `sessions`, `attendances`, & `fines` *(default dry-run, `--apply` untuk menulis)* | Penjadwalan sesi minggu WIB berjalan & simulasi `ON_TIME`, `LATE`, `ABSENT` + laporan per praktikan |
| `seeder/seed-replacement-session.mjs` | `npm run seed:replacement` | `labs`, `sessions`, & `users` *(default dry-run, `--apply` untuk menulis)* | Sesi **Praktikum Pengganti** & **Praktikum Pengganti 2–6** (Jumat `17:00–20:00` WIB) pada `Lab D` (FSM UNDIP) dengan akses untuk seluruh Asprak & Praktikan |

## Flag CLI

Seluruh skrip mendukung flag berikut:

- **Default (tanpa flag)**: Mode **idempoten** — dokumen yang sudah ada dilewati (`skip`) dan tidak ditimpa.
- `--dry-run`: Menampilkan daftar path dokumen yang akan ditulis/dihapus tanpa menulis ke Firestore.
- `--overwrite`: Menimpa dokumen seed yang sudah ada dengan nilai fixture terbaru.
- `--cleanup`: Menghapus seluruh dokumen hasil seed (`seed-*`) tanpa menyentuh data asli.
- `--with-auth` *(khusus `seed-users.mjs` & `seed-all.mjs`)*: Membuat akun email/password di Firebase Authentication sekaligus memakai UID aslinya.

## Contoh Penggunaan

```bash
# Pratinjau seluruh dokumen yang akan di-seed (tanpa menulis ke Firestore)
npm run seed:all -- --dry-run

# Seed seluruh koleksi (idempoten, aman dijalankan berulang kali)
npm run seed:all

# Seed koleksi tertentu saja
npm run seed:labs
npm run seed:sessions -- --overwrite

# Hapus seluruh data seed dari Firestore
npm run seed:all -- --cleanup
```

## Command Pembagian Lab

```bash
# Wajib dijalankan pertama: tampilkan rencana pembagian tanpa write ke Firestore
npm run seed:assign-practicums:dry-run

# Terapkan pembagian kelas A-D ke sessions, labs, dan users
npm run seed:assign-practicums

# Preview pembagian sekaligus rencana penghapusan sesi E/F yang tidak terbagi
npm run seed:assign-practicums:dry-run:prune

# Terapkan pembagian dan hapus sesi yang tidak memperoleh Asprak/peserta
npm run seed:assign-practicums:prune
```

Pembagian otomatis menyinkronkan tiga tempat sekaligus: ownership/peserta pada `sessions`,
membership pada `labs`, dan `assignedLabIds` pada `users`. Gunakan mode dry-run sebelum write,
terutama ketika command diarahkan ke project Firebase non-development.

## Command Simulasi Presensi Minggu Berjalan

```bash
# Default selalu dry-run: tampilkan jadwal minggu WIB berjalan dan ringkasan per praktikan
npm run seed:weekly-attendances

# Gunakan seed acak kustom agar distribusi ON_TIME / LATE / ABSENT tetap reproducible
npm run seed:weekly-attendances -- --seed=minggu-1-wib

# Terapkan pembaruan jadwal sesi serta dokumen presensi & denda baru ke Firestore
npm run seed:weekly-attendances:apply

# Kombinasi apply dengan seed tertentu
npm run seed:weekly-attendances:apply -- --seed=minggu-1-wib
```

Karakteristik skrip mingguan:
- Menghitung rentang Senin–Minggu berdasarkan zona waktu **WIB** dan hanya membuat presensi untuk sesi yang jadwalnya sudah berakhir (`jadwalSelesaiAt <= waktu sekarang`); sesi mendatang ditandai `DITUTUP` tanpa data presensi palsu.
- Memastikan setiap praktikan dengan minimal 3 sesi selesai mendapat variasi `ON_TIME`, `LATE`, dan `ABSENT`, serta menerbitkan tagihan `fines` berstatus `pending` untuk hasil `LATE`.
- Idempoten dan non-destruktif: presensi, denda, maupun pengajuan izin berstatus `approved` yang sudah ada tidak ditimpa.
- Menampilkan laporan per praktikan berisi jumlah tepat waktu, terlambat, tidak hadir, serta daftar praktikum yang dilewatkan.

## Prasyarat Autentikasi

- Login Firebase CLI (`npx firebase-tools login`) dengan akun pemilik project `ppk-mobile-praktikum`, **atau**
- Set environment variable `FIRESTORE_EMULATOR_HOST` (mis. `127.0.0.1:8080`) untuk menargetkan Firestore Emulator lokal.
