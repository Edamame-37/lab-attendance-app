# Security Notes

## Transitive `minimatch` advisory

`npm audit --omit=dev` melaporkan advisory tingkat moderate pada jalur:

```text
expo@58.1.1 -> @expo/fingerprint@0.22.0 -> minimatch@10.2.6
```

Paket tersebut digunakan oleh tooling Expo fingerprint saat build dan bukan untuk memproses input pengguna di runtime aplikasi. Versi `@expo/fingerprint` yang kompatibel dengan Expo SDK 58 masih mendeklarasikan `minimatch ^10.2.6`, sedangkan perbaikan advisory tersedia pada major berikutnya. Override lintas-major tidak diterapkan karena berada di luar kontrak dependency Expo SDK 58.

Mitigasi saat ini:

- CI menggagalkan kerentanan production berlevel high atau critical melalui `npm run audit:production`.
- Input pola fingerprint hanya berasal dari repository tepercaya.
- `npm audit fix --force` dilarang karena menurunkan Expo ke SDK yang tidak kompatibel.
- Dependency diperiksa kembali ketika patch Expo SDK 58 atau upgrade SDK resmi tersedia.

## Security boundary

- Attendance `HADIR`, fine, assignment anggota, dan transfer lab hanya ditulis melalui backend Firebase Admin terautentikasi.
- Client hanya dapat menulis operasi yang secara eksplisit diizinkan Firestore Rules.
- Secrets Xendit dan Firebase Admin tidak boleh memakai prefix `EXPO_PUBLIC_` atau disimpan dalam repository.
