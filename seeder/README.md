# Firestore Seeder (`seeder/`)

Folder ini berisi skrip seeding modular untuk seluruh koleksi Cloud Firestore pada proyek **Presensi Praktikum Mobile**. Seluruh dokumen seed mengikuti kontrak [firestore.rules](../firestore.rules) dan menggunakan prefix ID deterministik (`seed-*` / `${sessionId}_${uid}`) agar tidak bentrok dengan data asli.

## Daftar Skrip

| Skrip | Perintah npm | Koleksi Firestore |
|---|---|---|
| `seeder/seed-users.mjs` | `npm run seed:users` | `users` *(+ Firebase Auth dengan `--with-auth`)* |
| `seeder/seed-labs.mjs` | `npm run seed:labs` | `labs` |
| `seeder/seed-sessions.mjs` | `npm run seed:sessions` | `sessions` |
| `seeder/seed-attendances.mjs` | `npm run seed:attendances` | `attendances` |
| `seeder/seed-leave-requests.mjs` | `npm run seed:leaves` | `leave_requests` |
| `seeder/seed-fines.mjs` | `npm run seed:fines` | `fines` |
| `seeder/seed-payment-transactions.mjs` | `npm run seed:payments` | `payment_transactions` |
| `seeder/seed-push-tokens.mjs` | `npm run seed:push-tokens` | `users/{uid}/push_tokens` & `device_push_tokens` |
| `seeder/seed-all.mjs` | `npm run seed:all` | Seluruh 8 kelompok koleksi berurutan |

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

## Prasyarat Autentikasi

- Login Firebase CLI (`npx firebase-tools login`) dengan akun pemilik project `ppk-mobile-praktikum`, **atau**
- Set environment variable `FIRESTORE_EMULATOR_HOST` (mis. `127.0.0.1:8080`) untuk menargetkan Firestore Emulator lokal.
