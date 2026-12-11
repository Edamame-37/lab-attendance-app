# Production Acceptance Checklist

## Automated Gate

- [ ] `npm run validate:config` lulus.
- [ ] `npm run lint` dan `npx tsc --noEmit` lulus.
- [ ] `npm run test:unit` dan `npm run test:rules` lulus.
- [ ] `npx expo install --check` dan `npx expo-doctor` lulus.
- [ ] `npm run audit:production` tidak menemukan high/critical vulnerability.
- [ ] `npm run validate:production` lulus setelah environment lengkap.

## Environment

- [ ] JDK 21 aktif dan `npm run test:rules` lulus.
- [ ] Firestore Rules dan indexes telah dideploy.
- [ ] Backend menggunakan Firebase Admin credential terpisah.
- [ ] Xendit Test Mode, callback token, dan webhook HTTPS telah dikonfigurasi.
- [ ] `EXPO_PUBLIC_BACKEND_API_URL` dapat diakses perangkat fisik.
- [ ] Environment EAS `development`, `preview`, dan `production` berisi konfigurasi yang sesuai.

## Role dan Data

- [ ] Registrasi publik hanya menghasilkan praktikan.
- [ ] Pergantian role hanya menawarkan role dari profil Firestore.
- [ ] Aslab dapat import dan transfer akun existing; akun tidak dikenal ditolak.
- [ ] Asprak hanya melihat dan mengelola lab/sesi assignment-nya.
- [ ] Aslab dapat membuat/nonaktifkan kelas; sesi baru hanya menggunakan kelas aktif.

## Presensi dan Izin

- [ ] Presensi tepat waktu tersimpan tanpa fine.
- [ ] Presensi terlambat membuat attendance dan fine atomik.
- [ ] Duplikasi, luar radius, GPS tidak akurat, lokasi lama, dan mock location ditolak.
- [ ] Pengajuan izin tetap tersimpan saat AI tidak mengenali alasan.
- [ ] Izin approved membebaskan fine sesuai kebijakan.

## Native Device

- [ ] Maps dan marker berjalan pada development build Android/iOS.
- [ ] Remote push diterima pada foreground, background, dan terminated state.
- [ ] Tap notifikasi membuka route yang sesuai role.
- [ ] Pergantian Expo Push Token tersinkron dan token lama dihapus.
- [ ] Tidak ada notifikasi ganda untuk satu `eventKey`.

## Pembayaran

- [ ] Invoice Xendit hanya dapat dibuat pemilik fine.
- [ ] Request paralel menggunakan kembali invoice pending.
- [ ] Webhook dengan token/ID/nominal salah ditolak.
- [ ] Status sukses tidak dapat kembali menjadi pending/failed.
- [ ] Riwayat dan remote push pembayaran terbarui setelah webhook.
