# Case Project — Sistem Presensi Praktikum Laboratorium

Dokumen ini memetakan fitur aplikasi berdasarkan role, merumuskan user story untuk setiap role, dan menjelaskan hubungan antarfitur maupun antar-user story. Cakupan berasal dari Sprint 1 sampai Sprint 4 dan menggambarkan pembagian kewenangan akhir setelah role Asisten Laboratorium diperkenalkan.

## 1. Tujuan dan Ruang Lingkup

Sistem mendukung pengelolaan kegiatan praktikum dari persiapan laboratorium sampai pemantauan pembayaran denda. Alur utama melibatkan tiga role pengguna:

1. **Praktikan** mengikuti jadwal, melakukan presensi, mengajukan izin, dan menyelesaikan tagihan denda.
2. **Asisten Praktikum (Asprak)** menjalankan sesi praktikum, memantau presensi, dan meninjau izin pada laboratorium yang ditugaskan.
3. **Asisten Laboratorium (Aslab)** mengelola konfigurasi dan distribusi anggota laboratorium serta memantau operasional dan keuangan denda.

Firebase, model EDOM, layanan perangkat, dan backend pembayaran bertindak sebagai sistem pendukung. Komponen tersebut bukan role yang dapat dipilih pengguna.

## 2. Aktor dan Batas Kewenangan

| Aktor | Tanggung Jawab Utama | Batas Kewenangan |
|---|---|---|
| Praktikan | Mengikuti sesi, melakukan presensi, mengajukan izin, melihat tagihan, membayar denda, dan memantau riwayat pribadi. | Hanya dapat membuat atau membaca data miliknya sendiri dan tidak dapat mengubah status pembayaran. |
| Asprak (`asisten`) | Mengelola sesi, membuka atau menutup sesi, memantau rekap, dan memutuskan pengajuan izin. | Hanya mengelola sesi pada lab yang ditugaskan dan tidak dapat mengubah konfigurasi maupun distribusi anggota lab. |
| Aslab (`aslab`) | Mengelola konfigurasi lab, anggota, transfer, dashboard kegiatan, dan agregasi keuangan denda. | Tidak menggantikan kewenangan Asprak dalam pelaksanaan sesi dan tidak memproses pembayaran atas nama Praktikan. |
| Sistem/Backend | Menegakkan autentikasi, sinkronisasi data, analisis EDOM, perhitungan keterlambatan, pembuatan denda, pembayaran, dan notifikasi. | Operasi sensitif harus mengikuti Firebase Security Rules atau dijalankan backend tepercaya. |

### Notasi Hubungan

| Hubungan | Makna |
|---|---|
| `bergantung pada` | User story tidak dapat berjalan sebelum user story tujuan menyediakan data atau kondisi awal. |
| `menghasilkan untuk` | Hasil user story menjadi input atau informasi bagi user story lain. |
| `memicu` | Kejadian pada satu user story menjalankan proses lanjutan. |
| `menggunakan data dari` | User story membaca data yang dikelola atau dihasilkan user story lain. |

## 3. Ringkasan Fitur Berdasarkan Role

| Area Fitur | Praktikan | Asprak | Aslab |
|---|---:|---:|---:|
| Autentikasi, profil, tema, dan navigasi | Ya | Ya | Ya |
| Melihat jadwal dan sesi | Ya | Ya | Ya, melalui dashboard |
| Konfigurasi laboratorium | Tidak | Tidak | Ya |
| Bulk insert dan transfer anggota lab | Tidak | Tidak | Ya |
| Membuat dan membuka/menutup sesi | Tidak | Ya, pada lab yang ditugaskan | Tidak |
| Presensi berbasis lokasi | Ya | Memantau | Memantau agregasi |
| Rekap kehadiran | Data pribadi | Ya, per sesi | Ringkasan operasional |
| Pengajuan izin | Mengajukan dan memantau | Meninjau dan memutuskan | Tidak |
| Denda keterlambatan | Melihat dan membayar | Melihat dampak pada presensi | Memantau agregasi keuangan |
| Riwayat pembayaran | Riwayat pribadi | Tidak | Riwayat agregat |
| Peta dan informasi lab | Ya | Ya | Ya |
| Notifikasi | Sesi, izin, denda, pembayaran | Informasi kegiatan terkait | Informasi kegiatan terkait |

## 4. User Story Praktikan

| ID | Referensi | Fitur | User Story | Prasyarat | Hasil | Keterhubungan |
|---|---|---|---|---|---|---|
| `US-PRA-01` | `FT-01`, `FT-08`, `FT-15` | Autentikasi dan akses Praktikan | Sebagai Praktikan, saya ingin mendaftar, login, dan menggunakan role Praktikan yang diberikan kepada akun saya agar hanya dapat mengakses data dan fitur yang sesuai. | Akun Firebase tersedia dan profil `users/{uid}` aktif. | Sesi autentikasi dan role aktif Praktikan. | `bergantung pada US-SYS-01`; `menghasilkan untuk US-PRA-02` sampai `US-PRA-10`. |
| `US-PRA-02` | `S1-01`, `S1-02`, `FT-02`, `FT-04` | Dashboard dan jadwal | Sebagai Praktikan, saya ingin melihat jadwal, status sesi, dan pintasan fitur agar mengetahui kegiatan yang harus diikuti. | `US-PRA-01`; Asprak telah membuat sesi. | Daftar sesi dan statusnya tampil secara real-time. | `menggunakan data dari US-ASP-03`; `bergantung pada US-SYS-02`; `menghasilkan untuk US-PRA-04` dan `US-PRA-06`. |
| `US-PRA-03` | `FT-12`, `FT-14` | Peta dan kondisi perangkat | Sebagai Praktikan, saya ingin melihat lokasi lab, posisi perangkat, jarak, serta kondisi GPS dan jaringan agar dapat menyiapkan perangkat sebelum presensi. | Izin lokasi diberikan dan data lab tersedia. | Marker lab, lokasi pengguna, jarak, dan peringatan perangkat. | `menggunakan data dari US-ASL-02`; `bergantung pada US-SYS-06`; `menghasilkan untuk US-PRA-04`. |
| `US-PRA-04` | `S1-03`, `FT-03`, `FT-09`, `FT-10` | Presensi berbasis lokasi | Sebagai Praktikan, saya ingin melakukan presensi satu kali pada sesi terbuka ketika berada dalam radius lab agar kehadiran saya tercatat secara sah. | `US-PRA-02`, `US-PRA-03`; sesi berstatus terbuka; lokasi memenuhi akurasi dan radius. | Dokumen presensi deterministik `${sessionId}_${studentId}`. | `bergantung pada US-ASP-04` dan `US-ASL-02`; `memicu US-SYS-04`; `menghasilkan untuk US-ASP-05`. |
| `US-PRA-05` | `FT-04`, `FT-13` | Status presensi real-time | Sebagai Praktikan, saya ingin melihat status presensi dan perubahan sesi secara real-time agar mendapat kepastian bahwa kehadiran telah tercatat. | Presensi atau sesi tersedia. | Status sesi dan presensi pribadi terbaru. | `menggunakan data dari US-PRA-04` dan `US-ASP-04`; `bergantung pada US-SYS-02`. |
| `US-PRA-06` | `FT-05`, `FT-06` | Pengajuan izin | Sebagai Praktikan, saya ingin mengirim alasan izin untuk sesi tertentu dan melihat label analisis EDOM sebagai informasi pendukung agar ketidakhadiran dapat ditinjau Asprak. | `US-PRA-01`; sesi tersedia; alasan valid. | Pengajuan `pending` yang terhubung ke Praktikan dan sesi. | `bergantung pada US-PRA-02`; `memicu US-SYS-03`; `menghasilkan untuk US-ASP-06`. |
| `US-PRA-07` | `FT-07`, `FT-13` | Status izin | Sebagai Praktikan, saya ingin memantau keputusan izin secara real-time dan menerima notifikasi agar mengetahui apakah pengajuan disetujui atau ditolak. | `US-PRA-06`; Asprak telah melakukan review. | Status `approved` atau `rejected` beserta informasi keputusan. | `menggunakan data dari US-ASP-06`; `bergantung pada US-SYS-02` dan `US-SYS-06`; jika disetujui `memicu US-SYS-04` untuk pembebasan denda. |
| `US-PRA-08` | `FT-21` | Tagihan denda keterlambatan | Sebagai Praktikan, saya ingin melihat tagihan yang dibuat ketika presensi melewati grace period agar mengetahui nominal dan sesi yang menyebabkan denda. | `US-PRA-04` menghasilkan presensi terlambat dan tidak ada izin disetujui. | Satu tagihan denda `pending` untuk sesi terkait. | `bergantung pada US-SYS-04`; `menghasilkan untuk US-PRA-09` dan `US-ASL-08`. |
| `US-PRA-09` | `FT-22`, `FT-23` | Pembayaran Xendit | Sebagai Praktikan, saya ingin membuka checkout Xendit untuk tagihan milik saya agar dapat menyelesaikan pembayaran secara aman. | `US-PRA-08`; backend dan Xendit Test Mode terkonfigurasi. | Invoice, URL checkout, dan transaksi pembayaran `pending`. | `bergantung pada US-SYS-05`; `memicu US-PRA-10`; `menghasilkan untuk US-ASL-08`. |
| `US-PRA-10` | `FT-23`, `FT-24` | Status dan riwayat pembayaran | Sebagai Praktikan, saya ingin melihat status pembayaran, riwayat persisten, dan notifikasi hasil transaksi agar mengetahui penyelesaian tagihan. | `US-PRA-09`; webhook atau sinkronisasi status telah diproses. | Status `pending`, `success`, atau `failed` dan riwayat transaksi. | `menggunakan data dari US-SYS-05`; `bergantung pada US-SYS-02` dan `US-SYS-06`; `menghasilkan untuk US-ASL-08`. |

## 5. User Story Asisten Praktikum (Asprak)

| ID | Referensi | Fitur | User Story | Prasyarat | Hasil | Keterhubungan |
|---|---|---|---|---|---|---|
| `US-ASP-01` | `FT-01`, `FT-08`, `FT-15` | Autentikasi dan akses Asprak | Sebagai Asprak, saya ingin login menggunakan role Asprak agar hanya dapat mengelola pelaksanaan praktikum pada lab yang ditugaskan. | Akun memiliki role `asisten` dan status aktif. | Sesi autentikasi dan akses route Asprak. | `bergantung pada US-SYS-01`; `menghasilkan untuk US-ASP-02` sampai `US-ASP-07`. |
| `US-ASP-02` | `FT-18`, `FT-20` | Penugasan laboratorium | Sebagai Asprak, saya ingin melihat laboratorium dan kelas yang ditugaskan kepada saya agar tidak mengelola sesi di luar tanggung jawab. | Aslab telah memasukkan atau memindahkan penugasan Asprak. | Daftar lab yang dapat dikelola oleh Asprak. | `menggunakan data dari US-ASL-05` dan `US-ASL-06`; `menghasilkan untuk US-ASP-03`. |
| `US-ASP-03` | `FT-02`, `FT-20` | Pengelolaan sesi | Sebagai Asprak, saya ingin membuat dan mengubah jadwal sesi pada lab yang ditugaskan agar kegiatan praktikum memiliki waktu, kelas, dan konfigurasi yang jelas. | `US-ASP-02`; konfigurasi lab aktif. | Dokumen sesi yang terhubung ke lab dan pemilik Asprak. | `bergantung pada US-ASL-02`; `menghasilkan untuk US-PRA-02`, `US-ASP-04`, dan `US-ASL-07`. |
| `US-ASP-04` | `FT-04`, `FT-13`, `FT-20` | Buka dan tutup sesi | Sebagai Asprak, saya ingin membuka atau menutup sesi milik saya agar periode presensi terkendali dan perubahan langsung diterima pengguna terkait. | `US-ASP-03`; waktu dan kondisi sesi valid. | Status sesi berubah secara real-time. | `memicu US-PRA-04` dan `US-SYS-06`; `menghasilkan untuk US-ASP-05`. |
| `US-ASP-05` | `S1-04`, `FT-04`, `FT-20` | Rekap presensi | Sebagai Asprak, saya ingin melihat daftar dan statistik presensi per sesi secara real-time agar dapat memantau kehadiran Praktikan. | Sesi tersedia dan Praktikan telah melakukan presensi. | Daftar kehadiran, waktu presensi, dan ringkasan sesi. | `menggunakan data dari US-PRA-04`; `bergantung pada US-SYS-02`; `menghasilkan untuk US-ASL-07`. |
| `US-ASP-06` | `FT-07`, `FT-21` | Review izin | Sebagai Asprak, saya ingin meninjau alasan dan label EDOM lalu menyetujui atau menolak pengajuan agar status ketidakhadiran Praktikan tercatat dengan benar. | `US-PRA-06`; Asprak berwenang pada sesi terkait. | Keputusan izin dengan reviewer dan waktu review. | `menggunakan data dari US-SYS-03`; `menghasilkan untuk US-PRA-07`; keputusan disetujui `memicu US-SYS-04` untuk status `excused_absence` dan bebas denda. |
| `US-ASP-07` | `FT-12`, `FT-14` | Peta dan kondisi perangkat | Sebagai Asprak, saya ingin melihat lokasi lab dan kondisi perangkat agar dapat memastikan konteks lokasi kegiatan dan memahami kendala teknis presensi. | Data lab tersedia dan permission perangkat diproses. | Peta lab dan informasi kondisi perangkat. | `menggunakan data dari US-ASL-02`; `bergantung pada US-SYS-06`. |

## 6. User Story Asisten Laboratorium (Aslab)

| ID | Referensi | Fitur | User Story | Prasyarat | Hasil | Keterhubungan |
|---|---|---|---|---|---|---|
| `US-ASL-01` | `FT-15` | Role dan akses Aslab | Sebagai Aslab, saya ingin memiliki role dan route terpisah agar dapat mengelola laboratorium tanpa mengambil kewenangan Asprak atau Praktikan. | Role `aslab` diprovisikan secara administratif. | Akses terproteksi ke fitur Aslab. | `bergantung pada US-SYS-01`; `menghasilkan untuk US-ASL-02` sampai `US-ASL-09`. |
| `US-ASL-02` | `FT-11`, `FT-16` | Konfigurasi laboratorium | Sebagai Aslab, saya ingin mengelola identitas, mata kuliah, lokasi, radius, grace period, nominal denda, dan status lab agar seluruh kegiatan menggunakan konfigurasi yang konsisten. | `US-ASL-01`. | Dokumen lab aktif dan tervalidasi. | `menghasilkan untuk US-ASP-03`, `US-PRA-03`, `US-PRA-04`, dan `US-SYS-04`; `digunakan oleh US-ASL-07`. |
| `US-ASL-03` | `FT-17` | Bulk/single insert laboratorium | Sebagai Aslab, saya ingin membuat satu atau banyak lab berdasarkan mata kuliah melalui template dan staging agar pemasukan data lab lebih efisien dan tetap dapat ditinjau. | `US-ASL-01`; data template valid. | Lab yang diterima pada staging disimpan ke Firestore. | `menghasilkan untuk US-ASL-02` dan `US-ASL-07`. |
| `US-ASL-04` | `FT-17` | Bulk/single insert Praktikan | Sebagai Aslab, saya ingin memasukkan Praktikan ke lab tertentu melalui template dan staging agar distribusi peserta terdokumentasi. | Lab tujuan tersedia; data anggota valid. | `studentIds` dan `studentMembers` lab diperbarui. | `bergantung pada US-ASL-02`; `menghasilkan untuk US-PRA-02`, `US-PRA-04`, dan `US-ASL-07`. |
| `US-ASL-05` | `FT-17` | Bulk/single insert Asprak | Sebagai Aslab, saya ingin memasukkan Asprak ke lab tertentu melalui template dan staging agar penanggung jawab pelaksanaan praktikum terdefinisi. | Lab tujuan tersedia; data Asprak valid. | `asprakIds` dan `asprakMembers` lab diperbarui. | `bergantung pada US-ASL-02`; `menghasilkan untuk US-ASP-02` dan `US-ASP-03`. |
| `US-ASL-06` | `FT-18` | Transfer anggota lab | Sebagai Aslab, saya ingin memindahkan Praktikan, Asprak, atau Aslab antar-lab tanpa mengubah jadwal agar distribusi anggota dapat disesuaikan secara aman. | Lab sumber dan tujuan tersedia; anggota tercatat pada lab sumber. | Keanggotaan lab sumber dan tujuan diperbarui secara konsisten. | `menggunakan data dari US-ASL-04` atau `US-ASL-05`; `menghasilkan untuk US-ASP-02`, `US-PRA-02`, dan `US-ASL-07`. |
| `US-ASL-07` | `FT-19` | Dashboard keberlangsungan lab | Sebagai Aslab, saya ingin memantau jumlah lab dan Praktikan, status kegiatan, jadwal, lokasi, serta riwayat dengan filter hari, minggu, dan bulan agar operasional seluruh lab dapat diawasi. | Data lab, anggota, sesi, dan presensi tersedia. | Metrik dan aktivitas lab teragregasi. | `menggunakan data dari US-ASL-02`, `US-ASL-04`, `US-ASL-06`, `US-ASP-03`, dan `US-ASP-05`. |
| `US-ASL-08` | `FT-19`, `FT-21`, `FT-23` | Dashboard keuangan denda | Sebagai Aslab, saya ingin melihat agregasi tagihan dan pembayaran denda agar dapat memantau riwayat keuangan praktikum tanpa mengubah transaksi Praktikan. | Tagihan atau transaksi pembayaran tersedia. | Total dan riwayat denda berdasarkan status pembayaran. | `menggunakan data dari US-PRA-08`, `US-PRA-09`, dan `US-PRA-10`; `bergantung pada US-SYS-02` dan `US-SYS-05`. |
| `US-ASL-09` | `FT-12`, `FT-14` | Peta dan kondisi perangkat | Sebagai Aslab, saya ingin melihat lokasi lab dan informasi aktivitasnya agar konfigurasi lokasi dapat diverifikasi terhadap kegiatan yang berjalan. | Data lab tersedia dan permission perangkat diproses. | Peta lab, lokasi pengguna, dan aktivitas sesi. | `menggunakan data dari US-ASL-02` dan `US-ASP-03`; `bergantung pada US-SYS-06`. |

## 7. User Story Sistem dan Backend Pendukung

User story berikut menjelaskan perilaku otomatis yang menghubungkan ketiga role.

| ID | Referensi | Fitur Sistem | User Story Sistem | Input | Output | Keterhubungan |
|---|---|---|---|---|---|---|
| `US-SYS-01` | `FT-01`, `FT-08`, `FT-15` | Auth, role, route guard, dan Rules | Sebagai sistem, saya ingin memverifikasi identitas, status akun, role resmi, dan hak akses setiap operasi agar pengguna tidak melampaui kewenangannya. | Firebase ID Token dan profil `users/{uid}`. | Sesi valid atau penolakan akses. | Menjadi prasyarat seluruh user story pengguna. |
| `US-SYS-02` | `FT-04` | Sinkronisasi Firestore real-time | Sebagai sistem, saya ingin mengirim perubahan sesi, presensi, izin, tagihan, dan pembayaran secara real-time agar setiap role melihat data terbaru. | Perubahan dokumen Firestore. | Pembaruan UI tanpa reload manual. | Digunakan oleh `US-PRA-02`, `US-PRA-05`, `US-PRA-07`, `US-PRA-10`, `US-ASP-05`, `US-ASL-07`, dan `US-ASL-08`. |
| `US-SYS-03` | `FT-06` | Analisis EDOM | Sebagai sistem, saya ingin menganalisis teks alasan izin secara lokal agar Asprak memperoleh label pendukung tanpa menjadikannya keputusan otomatis. | Alasan izin dari `US-PRA-06`. | Label positif, netral, atau negatif. | `dipicu oleh US-PRA-06`; `menghasilkan untuk US-ASP-06`. |
| `US-SYS-04` | `FT-21` | Grace period dan denda idempoten | Sebagai sistem, saya ingin membandingkan waktu presensi dengan batas grace period dan membuat paling banyak satu denda agar keterlambatan dihitung konsisten. | Presensi, waktu mulai sesi, konfigurasi lab, dan status izin. | Status tepat waktu/terlambat dan opsional tagihan denda deterministik. | `dipicu oleh US-PRA-04`; `menggunakan data dari US-ASL-02` dan `US-ASP-06`; `menghasilkan untuk US-PRA-08`. |
| `US-SYS-05` | `FT-22`, `FT-23` | Backend dan webhook Xendit | Sebagai sistem, saya ingin memverifikasi Firebase ID Token, membaca nominal denda dari Firestore, membuat invoice, dan memverifikasi webhook agar status pembayaran tidak dapat dimanipulasi client. | Permintaan pembayaran atau webhook Xendit. | Transaksi dan status denda `pending`, `success`, atau `failed`. | `dipicu oleh US-PRA-09`; `menghasilkan untuk US-PRA-10` dan `US-ASL-08`. |
| `US-SYS-06` | `FT-13`, `FT-14`, `FT-24` | Permission, kondisi perangkat, dan notifikasi | Sebagai sistem, saya ingin menangani permission lokasi/notifikasi, kondisi GPS/jaringan, dan event kegiatan agar pengguna memperoleh konteks perangkat serta informasi perubahan penting. | Status perangkat dan event sesi, izin, denda, atau pembayaran. | Banner kondisi dan notifikasi lokal. | Dipicu oleh `US-ASP-04`, `US-ASP-06`, `US-PRA-08`, dan `US-SYS-05`; mendukung user story peta dan status. |

## 8. Matriks Keterhubungan Antar-User Story

| Sumber | Hubungan | Tujuan | Penjelasan |
|---|---|---|---|
| `US-ASL-02` | menghasilkan untuk | `US-ASP-03` | Konfigurasi lab menyediakan lokasi, radius, grace period, dan nominal denda yang diwariskan sesi. |
| `US-ASL-04` | menghasilkan untuk | `US-PRA-02` | Distribusi Praktikan menentukan keterkaitan Praktikan dengan lab dan kegiatan. |
| `US-ASL-05` | menghasilkan untuk | `US-ASP-02` | Penugasan Asprak menentukan lab yang boleh dikelola. |
| `US-ASL-06` | memperbarui konteks | `US-PRA-02`, `US-ASP-02` | Transfer anggota mengubah lab yang terkait dengan Praktikan atau Asprak tanpa mengubah jadwal. |
| `US-ASP-03` | menghasilkan untuk | `US-PRA-02` | Sesi yang dibuat Asprak tampil sebagai jadwal Praktikan. |
| `US-ASP-04` | memicu | `US-PRA-04` | Praktikan hanya dapat melakukan presensi ketika sesi dibuka. |
| `US-PRA-04` | menghasilkan untuk | `US-ASP-05` | Catatan presensi Praktikan menjadi data rekap Asprak. |
| `US-PRA-04` | memicu | `US-SYS-04` | Waktu presensi diperiksa terhadap grace period. |
| `US-PRA-06` | menghasilkan untuk | `US-ASP-06` | Pengajuan izin masuk ke daftar review Asprak. |
| `US-ASP-06` | menghasilkan untuk | `US-PRA-07` | Keputusan Asprak diperlihatkan kepada pemilik pengajuan. |
| `US-ASP-06` | memengaruhi | `US-SYS-04` | Izin disetujui menghasilkan `excused_absence` dan membebaskan Praktikan dari denda. |
| `US-SYS-04` | menghasilkan untuk | `US-PRA-08` | Presensi terlambat menghasilkan satu tagihan denda. |
| `US-PRA-08` | menghasilkan untuk | `US-PRA-09` | Tagihan menjadi dasar pembuatan invoice dengan nominal dari Firestore. |
| `US-PRA-09` | memicu | `US-SYS-05` | Backend membuat invoice dan menunggu status pembayaran Xendit. |
| `US-SYS-05` | menghasilkan untuk | `US-PRA-10` | Webhook atau sinkronisasi menghasilkan status dan riwayat pembayaran terbaru. |
| `US-PRA-10` | menghasilkan untuk | `US-ASL-08` | Status transaksi menjadi bagian agregasi keuangan Aslab. |
| `US-ASP-03`, `US-ASP-05` | menghasilkan untuk | `US-ASL-07` | Jadwal, status sesi, dan rekap menjadi sumber dashboard operasional Aslab. |

## 9. Diagram Keterhubungan Fitur

```mermaid
flowchart LR
  subgraph Aslab
    ASL02[US-ASL-02 Konfigurasi Lab]
    ASL04[US-ASL-04 Distribusi Praktikan]
    ASL05[US-ASL-05 Penugasan Asprak]
    ASL07[US-ASL-07 Dashboard Operasional]
    ASL08[US-ASL-08 Dashboard Keuangan]
  end

  subgraph Asprak
    ASP03[US-ASP-03 Kelola Sesi]
    ASP04[US-ASP-04 Buka atau Tutup Sesi]
    ASP05[US-ASP-05 Rekap Presensi]
    ASP06[US-ASP-06 Review Izin]
  end

  subgraph Praktikan
    PRA02[US-PRA-02 Jadwal]
    PRA04[US-PRA-04 Presensi]
    PRA06[US-PRA-06 Pengajuan Izin]
    PRA08[US-PRA-08 Tagihan Denda]
    PRA09[US-PRA-09 Pembayaran]
    PRA10[US-PRA-10 Riwayat Pembayaran]
  end

  subgraph Sistem
    SYS04[US-SYS-04 Grace Period dan Denda]
    SYS05[US-SYS-05 Backend Xendit]
    SYS06[US-SYS-06 Notifikasi]
  end

  ASL02 --> ASP03
  ASL04 --> PRA02
  ASL05 --> ASP03
  ASP03 --> PRA02
  ASP03 --> ASP04
  ASP04 --> PRA04
  PRA04 --> ASP05
  PRA04 --> SYS04
  PRA06 --> ASP06
  ASP06 --> SYS04
  SYS04 --> PRA08
  PRA08 --> PRA09
  PRA09 --> SYS05
  SYS05 --> PRA10
  PRA10 --> ASL08
  ASP03 --> ASL07
  ASP05 --> ASL07
  ASP04 --> SYS06
  ASP06 --> SYS06
  SYS04 --> SYS06
  SYS05 --> SYS06
```

## 10. Skenario End-to-End

### 10.1 Persiapan Lab sampai Sesi Dibuka

1. Aslab membuat atau memperbarui konfigurasi lab melalui `US-ASL-02` atau `US-ASL-03`.
2. Aslab mendistribusikan Praktikan dan Asprak melalui `US-ASL-04` dan `US-ASL-05`.
3. Asprak memperoleh lab yang ditugaskan melalui `US-ASP-02`.
4. Asprak membuat sesi melalui `US-ASP-03`.
5. Jadwal muncul pada dashboard Praktikan melalui `US-PRA-02`.
6. Asprak membuka sesi melalui `US-ASP-04` dan sistem mengirim pembaruan real-time serta notifikasi.

### 10.2 Presensi Tepat Waktu

1. Praktikan memeriksa peta dan kondisi perangkat melalui `US-PRA-03`.
2. Praktikan melakukan presensi melalui `US-PRA-04` saat sesi terbuka dan berada dalam radius.
3. `US-SYS-04` membandingkan waktu presensi dengan grace period.
4. Presensi dikategorikan tepat waktu tanpa membuat denda.
5. Status tampil pada `US-PRA-05` dan rekap Asprak `US-ASP-05`.
6. Aktivitas sesi masuk ke dashboard Aslab `US-ASL-07`.

### 10.3 Presensi Terlambat sampai Pembayaran

1. Praktikan melakukan presensi melalui `US-PRA-04` setelah batas grace period.
2. `US-SYS-04` mencatat keterlambatan dan membuat tepat satu tagihan.
3. Praktikan melihat tagihan melalui `US-PRA-08`.
4. Praktikan memulai checkout melalui `US-PRA-09`.
5. `US-SYS-05` membuat invoice, memverifikasi webhook, dan memperbarui Firestore.
6. Praktikan melihat hasil serta riwayat melalui `US-PRA-10`.
7. Aslab melihat transaksi pada dashboard keuangan `US-ASL-08`.
8. Pembayaran tidak mengubah status kehadiran yang telah tercatat.

### 10.4 Pengajuan Izin sampai Pembebasan Denda

1. Praktikan memilih sesi dan mengirim pengajuan melalui `US-PRA-06`.
2. `US-SYS-03` menghasilkan label EDOM sebagai informasi pendukung.
3. Asprak meninjau pengajuan melalui `US-ASP-06`.
4. Jika disetujui, ketidakhadiran dicatat sebagai `excused_absence`.
5. `US-SYS-04` membebaskan Praktikan dari denda untuk sesi tersebut.
6. Praktikan menerima status terbaru melalui `US-PRA-07` dan notifikasi dari `US-SYS-06`.

## 11. Batasan dan Status Implementasi

- Fitur Xendit menggunakan Test Mode dan memerlukan backend, Firebase Admin, secret key sandbox, serta endpoint webhook publik yang terkonfigurasi.
- Pengiriman notifikasi remote lintas perangkat belum tersedia secara end-to-end. Implementasi saat ini berfokus pada permission, listener, dan notifikasi lokal untuk pengguna aktif.
- Model EDOM bersifat eksperimental dan hanya menjadi informasi pendukung review izin, bukan penentu keputusan otomatis.
- Firestore Security Rules dan composite indexes harus dideploy agar pembatasan akses dan query berjalan pada project target.
- Pembayaran denda tidak mengubah status kehadiran Praktikan.
- Validasi radius mengurangi presensi dari lokasi tidak sesuai, tetapi tidak menjamin perangkat bebas dari location spoofing.

## 12. Referensi

- [README.md](./README.md) — Ringkasan implementasi dan status fitur.
- [PRAKMOBILE1.md](./PRAKMOBILE1.md) — Antarmuka, kebutuhan berdasarkan role, dan alur dasar.
- [PRAKMOBILE2.md](./PRAKMOBILE2.md) — Firebase, presensi real-time, izin, dan EDOM.
- [PRAKMOBILE3.md](./PRAKMOBILE3.md) — Lokasi, peta, notifikasi, dan kondisi perangkat.
- [PRAKMOBILE4.md](./PRAKMOBILE4.md) — Role Aslab, pengelolaan lab, denda, dan pembayaran Xendit.
