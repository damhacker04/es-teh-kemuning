# Akses pemilik

Jalankan perintah dari `web/` pada komputer operator yang tepercaya. Alat ini mengelola daftar izin di D1. Atur akun yang diizinkan dan MFA juga di Cloudflare Access. Satu baris di D1 tidak memberikan akses tanpa sesi Access yang sah di host admin.

## Konfigurasi di staging dan produksi

1. Pisahkan aplikasi, host admin HTTPS, basis data dan rahasia per lingkungan. Pastikan `workers_dev` dan `preview_urls` tetap mati dan Worker selalu dijalankan sebelum aset statis. Gunakan domain admin yang berbeda dari host pelanggan.
2. Pasang [Google sebagai penyedia identitas](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/google/) dan lindungi **seluruh host admin** termasuk API dengan [aplikasi self-hosted](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/). Izinkan hanya alamat akun pemilik yang ditinjau melalui Google. Jangan buka jalur Bypass, akses seluruh domain email atau autentikasi mesin untuk dasbor.
3. Aktifkan [MFA independen di Access](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/independent-mfa/) dan [periksa kebijakan yang efektif](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/mfa-requirements/) pada organisasi, aplikasi dan aturan Allow. Uji dengan perangkat baru milik pemilik. Siapkan metode pemulihan. Rekomendasi awal durasi sesi aplikasi adalah satu jam. Sesuaikan juga durasi sesi global dan MFA di Access bersama pemilik.
4. Isi `ACCESS_ISSUER` dengan URL tim HTTPS tanpa garis miring akhir dan `ACCESS_AUD` dengan tag aplikasi yang tepat di konfigurasi privat. Pasang `CSRF_SECRET` dari setidaknya 32 byte acak sebagai secret Worker terpisah per lingkungan. Ikuti [verifikasi JWT](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) dan [kontrak sesi aplikasi](backend.md#sesi-dan-operasi-tulis).
5. Verifikasi ketersediaan waktu autentikasi tepercaya sebelum mengaktifkan perubahan nomor dan koreksi pembayaran. Penerusan [klaim khusus oleh Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/) bergantung pada penyedia identitas. Uji alur nyata dari Google sampai Worker. Bila `auth_time` atau `custom.auth_time` numerik tidak tersedia, kedua aksi tersebut tetap terkunci. Jangan mengganti bukti login baru dengan waktu penerbitan token.

## Sebelum menerapkan perubahan

1. Gunakan Node.js 24 dan dependensi dari `npm ci`. Terapkan migrasi D1 hingga `0009_admin_access.sql` atau yang lebih baru sebelum menjalankan operasi.
2. Pastikan binding `DB` menunjuk ke basis data yang dimaksud. Target `local` menggunakan `wrangler.local.jsonc` secara lokal. Target `staging` dan `production` menggunakan `wrangler.staging.jsonc` dan `wrangler.production.jsonc` pada akun Cloudflare yang terautentikasi. Simpan konfigurasi privat di luar Git.
3. Verifikasi klaim `sub` milik pemilik melalui administrator Access dari penerbit dan aplikasi yang benar. Gunakan nilai `sub` saja. Jangan masukkan JWT utuh, cookie atau email. Siapkan jalur pemulihan yang dapat menjalankan Wrangler jika semua sesi admin terputus.

Tanpa `--apply`, alat hanya memeriksa bentuk perintah dan masukan secara offline. Simulasi tidak memeriksa akun, keberadaan konfigurasi atau status D1.

## Mendaftarkan pemilik

Contoh PowerShell 7.1 atau lebih baru berikut meminta masukan tersamar. Nama dan identitas tidak muncul pada baris perintah. Contoh hanya melakukan simulasi.

```powershell
$env:OWNER_SUB = Read-Host -MaskInput 'Subjek Access terverifikasi'
$env:OWNER_DISPLAY_NAME = Read-Host -MaskInput 'Nama tampilan pemilik'
npm run owner -- provision --target staging
```

Setelah memeriksa target dan otorisasi operator, tambahkan `--apply` di akhir perintah untuk menulis. Contoh penerapan di staging menggunakan nilai sesi terminal yang sama.

```powershell
try {
    npm run owner -- provision --target staging --apply
} finally {
    Remove-Item Env:OWNER_SUB, Env:OWNER_DISPLAY_NAME -ErrorAction SilentlyContinue
}
```

Bersihkan kedua variabel juga bila berhenti setelah simulasi. Gunakan data fiktif di lingkungan lokal. Aplikasi lokal memakai identitas pengembangan tetap sehingga pendaftaran tambahan di D1 lokal tidak mengubah pengguna simulasi.

## Mengelola akses

| Aksi | Variabel lingkungan | Dampak |
|---|---|---|
| `provision` | `OWNER_SUB`, `OWNER_DISPLAY_NAME` | Membuat ID acak unik. Subjek lama tetap utuh dan pendaftaran ulang ditolak. |
| `disable` | `OWNER_SUB` | Menonaktifkan pemilik dan mencabut seluruh sesi akun tersebut. |
| `revoke` | `OWNER_SUB` | Mencabut seluruh sesi akun tersebut tanpa mengubah status aktifnya. |
| `reactivate` | `OWNER_SUB` | Mengaktifkan kembali pemilik yang dinonaktifkan dengan ID dan riwayat lama. |
| `revoke-all` | Kosongkan `OWNER_SUB` | Mencabut sesi seluruh pemilik pada target yang dipilih, tanpa mengaktifkan akun nonaktif. |

Gunakan pola `npm run owner -- AKSI --target TARGET` untuk memeriksa masukan. Contoh simulasi pencabutan seluruh sesi setelah menghapus variabel subjek adalah `npm run owner -- revoke-all --target staging`.

Server memeriksa status akun dan menolak token dengan waktu penerbitan `iat` yang sama atau lebih awal dari batas pencabutan. Setelah pendaftaran, pencabutan atau reaktivasi, masuk ulang agar token terbit setelah detik perubahan di D1. Bila ada dugaan penyalahgunaan, cabut akses juga di penyedia identitas dan Cloudflare Access agar pelaku tidak dapat memperoleh token baru.

## Pemeriksaan dan pemulihan

Di staging, pastikan pengunjung anonim diminta masuk dan akun lain ditolak. Verifikasi bahwa pemilik aktif melihat namanya, waktu akhir sesi WIB dan tombol **Keluar**. Periksa autentikasi baru untuk operasi sensitif, sesi kedaluwarsa, pemulihan setelah kegagalan jaringan dan tombol Kembali setelah logout. Pastikan toko tetap bisa menerima pesanan saat admin keluar.

Server memeriksa sesi saat setiap permintaan masuk. Saat tab aktif, dasbor memeriksa ulang sekitar satu menit sekali. Saat tab disembunyikan, data disembunyikan sampai sesi diverifikasi kembali. Pencabutan berlaku untuk permintaan berikutnya. Operasi yang sudah diproses mungkin selesai setelah pengguna keluar. Rekonsiliasi riwayat sebelum mengulangi transaksi yang hasilnya belum diketahui.

- Periksa peristiwa di `admin_access_events` melalui kanal administrasi privat. Verifikasi dengan sesi lama yang harus ditolak serta sesi baru yang hanya boleh berhasil pada akun aktif. Jika perintah gagal, periksa status D1 sebelum mengulang.
- Penerapan memakai Wrangler lokal dan berkas SQL sementara yang dihapus setelah perintah selesai. Import D1 jarak jauh dapat membuat database tidak tersedia sesaat. Pilih waktu yang sesuai dan pastikan direktori sementara komputer operator bersifat privat.
- Jalankan `npm run test:owner` untuk menguji aturan CLI dan SQL di SQLite dalam memori tanpa memanggil layanan eksternal.
