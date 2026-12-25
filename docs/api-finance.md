# API keuangan pengelola

Seluruh alamat di bawah memakai host admin dan sesi pemilik aktif. Untuk pencatatan, kirim JSON dari origin admin dengan `X-CSRF-Token` dari `GET /api/session` dan `Idempotency-Key` berupa UUID v4 baru per operasi. Saat jaringan terputus, gunakan ulang kunci dan isi semula. Jangan menyimpan data merchant di penyimpanan browser permanen.

## Riwayat dan pencatatan

[Panduan layar pengelola](pembayaran.md) menjelaskan alur dari daftar tagihan sampai pemeriksaan mutasi merchant.

`GET /api/orders/:id/payments` memakai ID internal pesanan. Hasilnya memuat `version`, `status`, `reference`, `finalAmountIdr`, `depositDueIdr`, `netPaidIdr`, `balanceIdr`, `paymentStatus` dan daftar `payments`. Gunakan `refundableIdr` pada entri penerimaan sebagai batas dana yang masih bisa dikembalikan. Setelah pembatalan, tagihan bernilai `null` dan dana yang belum dikembalikan tetap dicatat.

Ringkasan riwayat mencakup semua halaman. `receivedCount` menghitung penerimaan awal termasuk yang kemudian dikoreksi. `total` menghitung semua entri termasuk koreksi dan pengembalian. `monthWib` menyatakan bulan server saat permintaan dibaca. `monthNetIdr` menjumlahkan mutasi bertanda pesanan ini selama bulan tersebut.

| Kolom entri | Penggunaan |
|---|---|
| `amountIdr` | Nominal asli bertanda. Nilai ini tetap tersimpan. |
| `correctedIdr` | Nominal setelah koreksi langsung atas entri ini. Gunakan sebagai dasar selisih saat mengoreksi lagi. |
| `relatedReference` | Referensi merchant transaksi induk jika tersedia. Tetap gunakan `relatedPaymentId` sebagai identitas induk. |
| `availableIdr` | Sisa dana pada penerimaan asal, termasuk untuk koreksi pengembalian dana. Bernilai `null` untuk entri koreksi. |

Endpoint sesi menyertakan batas waktu `correctionUntil` dalam detik Unix. Nilai nol berarti bukti waktu masuk tidak tersedia. Server memeriksa ulang setiap penulisan sensitif. HTTP 403 dengan header `X-Admin-Reauth: required` meminta autentikasi baru. Pengelola harus memeriksa riwayat setelah masuk kembali.

`POST /api/orders/:id/payments` mencatat hasil pemeriksaan manual pemilik terhadap mutasi merchant. Endpoint ini tidak memindahkan dana. Semua nominal dalam rupiah bulat. `paidAt` adalah waktu transaksi sebenarnya dalam detik Unix, paling lambat saat ini. Contoh fiktif berikut menggambarkan pencatatan uang muka setelah pemilik memeriksa penerimaan.

```json
{
  "version": 2,
  "type": "deposit",
  "amountIdr": 125000,
  "paidAt": 1767200399,
  "merchantReference": "CONTOH-001",
  "merchantVerified": true
}
```

| Jenis | Nilai | Syarat |
|---|---|---|
| `deposit` atau `settlement` | Positif | Pesanan sudah dikonfirmasi dan masih dapat menerima pembayaran. Gunakan referensi merchant unik. |
| `refund` | Negatif | Cantumkan `relatedPaymentId` dari penerimaan asli dan `reason`. Gunakan saat dana benar-benar dikembalikan. |
| `adjustment` | Positif atau negatif | Cantumkan `relatedPaymentId` dari penerimaan atau pengembalian asli, serta `reason`. Pemilik harus baru masuk dalam 10 menit terakhir. |

Bila merchant menerbitkan referensi khusus pengembalian, isi `merchantReference` dengan referensi baru tersebut. Jika tidak ada, hilangkan kolom itu. Referensi unik di seluruh pesanan dan jenis mutasi, setelah spasi tepi dibuang dan huruf diubah menjadi kapital. Koreksi berikutnya tetap mengacu pada transaksi asli. Pemeriksaan dana memperhitungkan pengembalian dan semua koreksi terkait. Riwayat yang telah tersimpan tidak dapat ditimpa. Pencatatan, kenaikan versi pesanan, peristiwa dan audit terjadi dalam satu transaksi.

Respons sukses memuat `id`, `orderId`, `version`, `type` dan `amountIdr`. Status 201 berarti entri baru. Status 200 mengembalikan hasil operasi sama yang pernah berhasil. Muat ulang riwayat untuk memperoleh versi dan saldo terakhir. Status 409 menandakan konflik versi, referensi atau kunci operasi. Periksa riwayat sebelum mencoba lagi. Status 422 berarti data perlu diperbaiki.

## Laporan

Semua daftar memakai `page` mulai 1 dan `limit` 1–100 dengan nilai awal 25. Respons memuat `total`, `page`, `limit` dan rincian `rows` atau `payments`. Ringkasan mencakup seluruh periode sekalipun rincian sedang dipaginasi.

- `GET /api/reports/sales?month=2026-01` menghitung jumlah pesanan selesai dan nilai final termasuk ongkir pada bulan penyelesaian.
- `GET /api/reports/cashflow?month=2026-01` memisahkan `receivedIdr`, `refundsIdr`, `adjustmentsIdr` dan `netCashIdr` berdasarkan waktu transaksi merchant.
- `GET /api/reports/balances` memisahkan tagihan aktif, kelebihan pembayaran dan dana tersisa pada pesanan batal untuk seluruh periode. Filter `kind=due`, `kind=overpaid` atau `kind=cancelled` membatasi rincian dan `total`. Ringkasan tiga kelompok tetap tersedia.

Tanpa parameter `month`, penjualan dan arus kas memakai bulan berjalan di WIB. Rentangnya dari awal bulan hingga sebelum awal bulan berikutnya. Server membatalkan transaksi baru yang menghasilkan saldo atau angka laporan bulanan di luar ketelitian bilangan bulat aman. Jika data lama sudah melampaui batas, API laporan merespons 503 agar angka yang tidak presisi tidak ditampilkan.
