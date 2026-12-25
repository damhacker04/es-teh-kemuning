# Melaporkan masalah keamanan

Gunakan [laporan keamanan privat](https://github.com/damhacker04/es-teh-kemuning/security/advisories/new) untuk temuan pada versi terbaru di cabang `main`. Cantumkan komponen, dampak dan cara mereproduksi dengan data fiktif di lingkungan lokal. Hindari mengirim detail kerentanan lewat issue atau pull request publik.

Hapus data pelanggan, alamat email, cookie, token, kunci dan isi database dari setiap contoh. Jika kredensial sudah terpublikasi, segera cabut atau rotasi di layanan penerbit. Menghapus berkas dari commit terbaru masih menyisakan salinannya di riwayat.

## Pengembangan

- Gunakan data uji dan server loopback. Identitas admin di `wrangler.local.jsonc` hanya untuk simulasi lokal.
- Simpan rahasia produksi melalui Cloudflare Workers Secrets. Gunakan GitHub Actions Secrets hanya untuk pekerjaan yang memerlukan akses tersebut. CI saat ini tidak memerlukan kredensial produksi.
- Simpan catatan pemilik, rincian biaya dan tautan desain di luar Git. Folder `docs/internal/` diabaikan saat bekerja lokal.
- Periksa perubahan pada workflow dan skrip instalasi sebelum menyetujui eksekusi pull request eksternal. Semua perubahan menuju `main` melewati pull request dan pemeriksaan `verify`.
