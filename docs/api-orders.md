# Dapoer Ibu17 · API pesanan

Gunakan alamat relatif pada masing-masing host. Lihat juga [alur transaksi](transaksi.md), [skema input admin](../web/src/contracts/order-admin.ts) dan [pengujian integrasi](../web/tests/integration/order-management.test.ts).

## Pelanggan

1. Baca `GET /api/storefront` untuk mendapatkan varian terbit, `catalogVersion`, `policyVersion` dan aturan saat ini.
2. Setelah pengguna menyetujui penyimpanan, kirim `POST /api/orders?summary=1` dari situs publik dengan `Content-Type: application/json`, header `Idempotency-Key` berisi UUID v4 baru dan badan berikut. Ganti tanggal, revisi, dan token dengan nilai saat itu.

```json
{
  "items": [{ "variantId": "original-medium", "qty": 50 }],
  "purpose": "acara",
  "delivery": "ambil",
  "neededOn": "2099-01-01",
  "notes": "",
  "catalogVersion": 1,
  "policyVersion": 1,
  "turnstileToken": "<token dari widget>"
}
```

3. HTTP 201 memberi `reference` untuk chat. Jika `summary=1`, respons juga berisi `summary` dengan `totalCups`, `mediumCups`, `pendingCups`, `subtotalIdr`, `purpose`, `delivery`, `neededOn`. Harga seluruhnya tertunda menghasilkan subtotal `null`. Ringkasan memakai data awal saat disimpan, termasuk jika harga katalog atau jadwal akhir berubah. Tidak ada akses publik untuk melihat pesanan memakai kode.
4. Bila respons hilang, gunakan kembali kunci dan isi yang sama dengan token Turnstile baru. HTTP 200 menandakan pengulangan. HTTP 409 dengan `code: "catalogChanged"` meminta peninjauan ulang setelah memuat katalog dan kebijakan terbaru. HTTP 409 dengan `code: "keyConflict"` berarti kunci sudah dipakai dengan rincian berbeda. Pertahankan kunci saat pengguna memperbaiki rincian asli. Mulai permintaan terpisah hanya setelah konfirmasi eksplisit. Lihat [pemulihan di sisi pelanggan](pelanggan.md).

## Pemilik

Semua rute berikut berada pada host admin dengan akun aktif. Kirim JSON dengan token `X-CSRF-Token` dari `GET /api/session` pada setiap mutasi. Untuk mengubah pesanan, salin `version` yang sedang ditampilkan. Jika versi berselisih, muat ulang detail dan tinjau perubahan sebelum mencoba lagi.

| Metode dan rute | Kontrak |
|---|---|
| `GET /api/orders` | Filter opsional `reference`, `status`, dan `date` atau rentang inklusif `from` dan `to` untuk tanggal kebutuhan WIB. Paginasi `page` mulai 1 dan `limit` 1–100, bawaan 20. Mengembalikan `{orders, page, limit, total}`. |
| `POST /api/orders` | Pesanan manual memakai UUID v4 dan bentuk input publik tanpa `turnstileToken`. Kunci dipisahkan per akun pemilik dan dari situs publik. Cari kode chat terlebih dahulu. Respons berisi `{id, reference, version, status}`. |
| `GET /api/orders/:id` | Pakai ID internal dari daftar. Mengembalikan rincian, `items`, `policies` saat diterima, nominal, status, sisa tagihan dan `history` versi terbaru dahulu. |
| `POST /api/orders/:id/confirm` | Konfirmasi permintaan baru setelah ada kesepakatan. Server memeriksa harga, ukuran dan total terhadap rincian awal. |
| `POST /api/orders/:id/transitions` | Contoh badan `{"version":2,"status":"preparing"}`. Urutan berikutnya `ready` lalu `completed`. Permintaan baru dapat ditolak atau ditutup dengan `rejected` atau `expired`. Pembatalan `cancelled` tersedia hingga tahap siap. Tiga cara penutupan tersebut mewajibkan `reason`. |

### Contoh konfirmasi

```json
{
  "version": 1,
  "shippingIdr": 0,
  "finalAmountIdr": 250000,
  "depositDueIdr": 125000,
  "depositBasis": "withoutShipping",
  "resolutions": []
}
```

- Kirim `neededOn` jika tanggal baru disepakati. Ongkir nol wajib untuk ambil sendiri. Gunakan `adjustmentIdr` bertanda dan `adjustmentReason` bila ada perubahan harga. Jika `finalAmountIdr` dikirim, nilainya harus cocok dengan hitungan server.
- Sertakan tepat satu `{"itemId":"<id baris>","size":"medium","unitPriceIdr":5000}` dalam `resolutions` untuk setiap baris tertunda. ID merujuk ke `items[].id`, bukan ID katalog. Ukuran yang diterima ialah `kecil`, `medium` atau `besar`.
- Untuk acara, tetapkan nominal DP berdasarkan persentase pada `policies.depositPercent`. Jika ongkir positif, pilih eksplisit `withShipping` atau `withoutShipping`. Bila ada pecahan rupiah, masukkan hasil pembulatan ke bawah atau ke atas sesuai kesepakatan. DP dan pelunasan yang diterima dicatat melalui API pembayaran terpisah.
- Perubahan menyimpan riwayat dan audit dalam transaksi yang sama. HTTP 422 menunjukkan input bermasalah. HTTP 409 menunjukkan versi atau tahap sudah tidak sesuai. Pembatalan tidak membalik transaksi kas.

## Migrasi dan kompatibilitas

Migrasi `0005_order_management.sql` menyimpan tanggal awal dan salinan kebijakan untuk pesanan baru. Pesanan lama tanpa salinan tersebut menggunakan aturan katalog awal. UUID permintaan dinormalisasi ke huruf kecil sejak versi ini. Pencarian data web lama mengabaikan kapitalisasi. Jika beberapa kunci lama hanya berbeda kapitalisasi, server memeriksa yang paling awal. Tinjau duplikat sebelum penerapan dengan kueri berikut tanpa mengubah riwayat otomatis.

```sql
SELECT count(*) AS jumlah
FROM orders WHERE source = 'web'
GROUP BY lower(idempotency_key) HAVING count(*) > 1;
```
