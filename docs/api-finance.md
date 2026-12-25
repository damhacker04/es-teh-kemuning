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

## Laporan gabungan dan pengeluaran

Terapkan migrasi `0012_operating_expenses.sql` pada D1 sebelum mengaktifkan Worker baru. Endpoint `/api/reports/cashflow` tetap khusus QRIS. Nilai `cashIdr` di `/api/dashboard` sekarang mengikuti kas bersih harian sesudah biaya usaha. Lihat [panduan laporan](laporan.md) untuk contoh perhitungan lintas periode dan batasan estimasi laba.

`GET /api/reports/overview?period=2026-01&page=1&limit=5` memerlukan izin `reports:read`. Pilih tahun `YYYY`, bulan `YYYY-MM`, atau tanggal `YYYY-MM-DD` sejak 1970. Tanpa `period`, server menggunakan bulan berjalan. Semua rentang memakai tengah malam WIB hingga awal periode berikutnya secara eksklusif. Server membaca ringkasan dan halaman pesanan dalam satu batch D1.

| Isi respons | Arti |
|---|---|
| `totals` | `completedOrders`, `cups`, `salesIdr`, `receipts`, `receivedIdr`, `refundsIdr` negatif, `adjustmentsIdr` bertanda, `expenseCount`, `expensesIdr` positif, `outflowsIdr`, `netCashIdr` dan `estimatedProfitIdr`. |
| `trend` | Angka yang sama per `key` jam, tanggal atau bulan. Slot kosong bernilai nol. Grafik dan CSV mengabaikan waktu mendatang. |
| `rows`, `total`, `page`, `limit` | Pesanan selesai beserta jumlah cup, ongkir, saldo terkini, jumlah mutasi dan paling banyak sepuluh mutasi terbaru per pesanan. Ukuran halaman awal 5, maksimum 100. |
| `categories` | Jumlah catatan dan nominal biaya yang masih aktif per kategori. |
| `balances` | Tagihan aktif, kelebihan bayar dan dana pesanan batal saat ini untuk semua periode. |

`outflowsIdr = expensesIdr - refundsIdr`. Kas bersih dihitung dengan `receivedIdr + adjustmentsIdr - outflowsIdr`. Estimasi laba dihitung dengan `salesIdr - expensesIdr`. Nilai rupiah yang melampaui batas aman tidak disajikan sebagai hasil pembulatan.

### Riwayat biaya

- `GET /api/expenses?period=2026-01&page=1&limit=10` memerlukan `expenses:read` dan periode eksplisit. Respons berisi `period`, `page`, `limit`, `total` dan `rows` termasuk entri yang dibatalkan. Ukuran halaman awal 25 dan maksimum 100.
- `POST /api/expenses` memerlukan `expenses:write`. Contoh payload fiktif adalah `{"category":"ingredients","amountIdr":45000,"spentAt":1767234600,"note":"Teh dan gula pasir"}`. Pilih `ingredients`, `packaging`, `transport`, `wages`, `utilities`, `fees` atau `other`. Gunakan rupiah bulat positif dan detik Unix positif hingga waktu server.
- `POST /api/expenses/:id/void` memerlukan `expenses:write` dan alasan seperti `{"reason":"Tercatat dua kali"}`. Keterangan dan alasan harus berisi 1–240 karakter setelah spasi tepi dibuang. Pembatalan hanya sekali dan berlaku pada periode asal. Entri tetap memiliki `id`, `voidedAt` dan `voidReason`, dua kolom terakhir bernilai `null` ketika aktif.

Kedua POST menggunakan sesi, origin, CSRF dan kunci UUID v4 seperti pencatatan pembayaran. Perubahan serta audit disimpan dalam satu transaksi. Respons 201 memuat entri yang disimpan. Pengulangan yang cocok mengembalikan keadaan entri terkini dengan status 200. Kunci milik aktor berbeda, isi berubah atau pembatalan kedua dengan kunci baru menghasilkan 409.
