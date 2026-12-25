// Contoh lokal. Tidak ada koneksi Cloudflare atau data pelanggan asli.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

const schema = readFileSync(new URL('../docs/model-data.sql', import.meta.url), 'utf8')
const january = Date.parse('2028-01-31T16:59:59Z') / 1000
const february = january + 1 // pukul 00.00 WIB

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(schema)
  db.exec(`
    INSERT INTO admins (id, access_subject, display_name, role) VALUES ('a', 'contoh', 'Pemilik', 'owner');
    INSERT INTO products (id, slug, name) VALUES ('p1','original','Original'), ('p2','leci','Leci');
    INSERT INTO product_variants (id, product_id, size, volume_ml, unit_price_idr)
    VALUES ('m','p1','medium',540,5000), ('b','p1','besar',660,7000), ('l','p2','pending',NULL,NULL);
  `)
  function order(id = 'o', key = id, reference = id, date = '2028-02-29') {
    db.prepare(`INSERT INTO orders (id, reference, idempotency_key, request_fingerprint,
      catalog_version, policy_version, purpose, delivery, needed_on, created_at)
      VALUES (?, ?, ?, ?, 1, 1, 'biasa', 'ambil', ?, ?)`).run(id, reference, key, 'payload-' + id, date, january)
  }
  function item(variant, qty = 1, id = 'o') {
    db.prepare(`INSERT INTO order_items (id, order_id, variant_id, product_name, size, volume_ml, unit_price_idr, qty)
      SELECT ?, ?, v.id, p.name, v.size, v.volume_ml, v.unit_price_idr, ?
      FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?`)
      .run(id + '-' + variant, id, qty, variant)
  }
  function confirm(amount, id = 'o') {
    db.prepare(`UPDATE orders SET status = 'confirmed', version = 2,
      shipping_idr = 0, final_amount_idr = ? WHERE id = ?`).run(amount, id)
  }
  function payment(id, type, amount, when, related = null, orderId = 'o', reference = id) {
    db.prepare(`INSERT INTO payments (id, order_id, type, amount_idr, paid_at, actor_id,
      merchant_reference, related_payment_id, reason) VALUES (?, ?, ?, ?, ?, 'a', ?, ?, ?)`)
      .run(id, orderId, type, amount, when, reference, related, related ? 'Koreksi disepakati' : null)
  }
  return { db, order, item, confirm, payment }
}

// Simulasi atomisitas D1 batch di SQLite lokal. Transaksi eksplisit hanya untuk tes.
function batch(db, operation) {
  db.exec('BEGIN')
  try {
    operation()
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

test('Tolak tanggal mustahil, kunci idempotensi dan kode pesanan ganda', t => {
  const { db, order } = fixture(t)
  assert.throws(() => order('x', 'x', 'x', '2028-02-31'), /CHECK constraint/)
  order()
  assert.throws(() => order('baru', 'o'), /orders.idempotency_key/)
  assert.throws(() => order('lain', 'lain', 'o'), /orders.reference/)
  assert.equal(db.prepare('SELECT request_fingerprint FROM orders').get().request_fingerprint, 'payload-o')
})

test('Baris tidak valid membatalkan seluruh permintaan dan item sebelumnya', t => {
  const { db, order, item } = fixture(t)
  assert.throws(() => batch(db, () => {
    order()
    item('m')
    item('b', 0)
  }), /CHECK constraint/)
  assert.equal(db.prepare('SELECT count(*) AS n FROM orders').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM order_items').get().n, 0)
})

test('Pesanan harus dimulai sebagai permintaan dan tidak boleh melompati tahap', t => {
  const { db, order, item, confirm } = fixture(t)
  assert.throws(() => db.exec(`INSERT INTO orders
    (id, reference, idempotency_key, request_fingerprint, catalog_version, policy_version,
     purpose, delivery, needed_on, status, final_amount_idr, completed_at)
    VALUES ('x','x','x','x',1,1,'biasa','ambil','2028-02-29','completed',5000,unixepoch())`),
    /dimulai sebagai permintaan/)
  order()
  item('m')
  assert.throws(() => db.exec("UPDATE orders SET version = 2, status = 'ready'"), /Perubahan status/)
  confirm(5000)
  assert.throws(() => db.exec("UPDATE orders SET version = 3, status = 'completed', completed_at = unixepoch()"),
    /Perubahan status/)
  db.exec("UPDATE orders SET version = 3, status = 'cancelled'")
  assert.throws(() => db.exec("UPDATE orders SET version = 4, status = 'confirmed'"), /Perubahan status/)
})

test('Permintaan baru, ditolak, dibatalkan atau kedaluwarsa tidak menerima DP dan pelunasan', t => {
  const { db, order, payment } = fixture(t)
  for (const status of ['requested', 'rejected', 'cancelled', 'expired']) {
    order(status)
    if (status !== 'requested') {
      db.prepare('UPDATE orders SET status = ?, version = 2 WHERE id = ?').run(status, status)
    }
    for (const type of ['deposit', 'settlement']) {
      assert.throws(() => payment(type, type, 5000, january, null, status), /tidak menerima pembayaran/)
    }
  }
  assert.deepEqual(db.prepare('SELECT * FROM monthly_cashflow').all(), [])
})

test('Harga lama bertahan saat katalog diarsipkan dan Leci perlu disepakati', t => {
  const { db, order, item, confirm } = fixture(t)
  order()
  item('m', 2)
  item('l')
  db.exec(`UPDATE product_variants SET unit_price_idr = 6000 WHERE id = 'm';
           UPDATE products SET name = 'Baru', archived_at = unixepoch() WHERE id = 'p1'`)
  assert.equal(db.prepare("SELECT unit_price_idr FROM order_items WHERE variant_id = 'm'").get().unit_price_idr, 5000)
  assert.throws(() => db.exec('UPDATE order_items SET unit_price_idr = 1'), /Rincian awal/)
  assert.throws(() => confirm(10000), /belum sesuai/)
  db.exec("UPDATE order_items SET resolved_size = 'medium', resolved_unit_price_idr = 6500 WHERE variant_id = 'l'")
  assert.equal(db.prepare("SELECT unit_price_idr FROM order_items WHERE variant_id = 'l'").get().unit_price_idr, null)
  assert.throws(() => confirm(18500), /belum sesuai/)
  confirm(16500)
  assert.equal(db.prepare('SELECT balance_idr FROM order_balances').get().balance_idr, 16500)
})

test('Dua item, DP dan pelunasan lintas bulan WIB tetap satu penjualan', t => {
  const { db, order, item, payment, confirm } = fixture(t)
  order()
  item('m', 2)
  item('b', 3)
  confirm(31000)
  payment('dp', 'deposit', 15500, january)
  assert.equal(db.prepare('SELECT payment_status FROM order_balances').get().payment_status, 'partial')
  payment('sisa', 'settlement', 15500, february)
  assert.equal(db.prepare('SELECT payment_status FROM order_balances').get().payment_status, 'paid')
  db.exec(`UPDATE orders SET version = 3, status = 'preparing';
           UPDATE orders SET version = 4, status = 'ready'`)
  assert.deepEqual(db.prepare('SELECT * FROM monthly_sales').all(), [])
  db.prepare("UPDATE orders SET version = 5, status = 'completed', completed_at = ?").run(february)
  assert.deepEqual({ ...db.prepare('SELECT * FROM monthly_sales').get() },
    { month_wib: '2028-02', completed_orders: 1, sales_idr: 31000 })
  assert.deepEqual(db.prepare('SELECT * FROM monthly_cashflow ORDER BY month_wib').all()
    .map(r => [r.month_wib, r.net_cash_idr]), [['2028-01', 15500], ['2028-02', 15500]])
})

test('Tab lama tidak dapat menulis transaksi atau menimpa perubahan admin', t => {
  const { db, order, item, confirm, payment } = fixture(t)
  order()
  item('m')
  confirm(5000)
  assert.throws(() => batch(db, () => {
    payment('duplikat', 'settlement', 5000, january)
    db.exec("UPDATE orders SET version = 2, status = 'cancelled' WHERE id = 'o'")
  }), /Versi pesanan/)
  assert.equal(db.prepare('SELECT net_paid_idr FROM order_balances').get().net_paid_idr, 0)
  assert.equal(db.prepare('SELECT status FROM orders').get().status, 'confirmed')
})

test('Pembatalan tidak menghapus DP. Pengembalian dan koreksi punya jejak', t => {
  const { db, order, item, confirm, payment } = fixture(t)
  order()
  item('m')
  confirm(5000)
  payment('dp', 'deposit', 2600, january)
  assert.throws(() => payment('lain', 'deposit', 2600, january, null, 'o', 'dp'), /merchant_reference/)
  assert.throws(() => db.exec('INSERT OR REPLACE INTO payments SELECT * FROM payments'), /merchant_reference/)
  assert.throws(() => db.exec('DELETE FROM payments'), /Riwayat/)
  assert.throws(() => db.exec('UPDATE payments SET amount_idr = 2500'), /koreksi/)
  batch(db, () => db.exec(`
    UPDATE orders SET status = 'cancelled', version = 3 WHERE id = 'o';
    INSERT INTO order_events (id, order_id, version, status, actor_id, reason)
    VALUES ('batal', 'o', 3, 'cancelled', 'a', 'Kesepakatan dengan pelanggan');
  `))
  assert.equal(db.prepare('SELECT net_paid_idr FROM order_balances').get().net_paid_idr, 2600)
  assert.equal(db.prepare('SELECT balance_idr FROM order_balances').get().balance_idr, null)
  order('o2')
  assert.throws(() => payment('salah', 'refund', -2500, february, 'dp', 'o2'), /FOREIGN KEY/)
  assert.throws(() => payment('salah', 'refund', 2500, february, 'dp'), /CHECK constraint/)
  payment('koreksi', 'adjustment', -100, january, 'dp', 'o', null)
  payment('kembali', 'refund', -2500, february, 'dp')
  assert.equal(db.prepare('SELECT net_cash_idr FROM monthly_cashflow ORDER BY month_wib').get().net_cash_idr, 2500)
  assert.equal(db.prepare('SELECT sum(net_cash_idr) AS net FROM monthly_cashflow').get().net, 0)
  assert.deepEqual(db.prepare('SELECT * FROM monthly_sales').all(), [])
})
