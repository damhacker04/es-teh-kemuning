import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { URL } from 'node:url'

function seed(db) {
  const dir = new URL('../migrations/', import.meta.url)
  db.exec('PRAGMA foreign_keys = ON')
  for (const name of readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(new URL(name, dir), 'utf8'))
  }
  db.exec(`
    INSERT INTO admins (id, access_subject, display_name, role)
      VALUES ('owner', 'pemilik-fiktif', 'Uji', 'owner');
    INSERT INTO orders (id, reference, idempotency_key, request_fingerprint,
      catalog_version, policy_version, purpose, delivery, needed_on)
      VALUES ('order', 'D17-TEST23', 'uji-order', 'uji-isi', 1, 1, 'biasa', 'ambil', '2099-01-01');
    INSERT INTO order_items (id, order_id, variant_id, product_name, size, volume_ml, unit_price_idr, qty)
      VALUES ('item', 'order', 'original-medium', 'Es Teh Original', 'medium', 540, 5000, 2);
    INSERT INTO order_events (id, order_id, version, status)
      VALUES ('awal', 'order', 1, 'requested');
    UPDATE orders SET version = 2, status = 'confirmed', shipping_idr = 0,
      final_amount_idr = 10000 WHERE id = 'order';
    INSERT INTO order_events (id, order_id, version, status, actor_id)
      VALUES ('setuju', 'order', 2, 'confirmed', 'owner');
    INSERT INTO payments (id, order_id, type, amount_idr, merchant_reference, actor_id, paid_at)
      VALUES ('dp', 'order', 'deposit', 5000, 'UJI-DP', 'owner', unixepoch());
    INSERT INTO operating_expenses (id, category, amount_idr, spent_at, note, operation_key, actor_id)
      VALUES ('biaya', 'packaging', 1500, unixepoch(), 'Kemasan uji', 'uji-biaya', 'owner');
    UPDATE admins SET active = 0 WHERE id = 'owner';
  `)
}

// Latihan SQLite lokal dengan data sintetis. D1 Time Travel dan pemulihan foto R2
// perlu diuji terpisah dalam lingkungan Cloudflare terisolasi.
test('salinan SQLite memulihkan pesanan, saldo, biaya dan status akses pada waktu pencadangan', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'd17-recovery-'))
  const file = join(dir, 'snapshot.sqlite')
  t.after(() => {
    rmSync(file, { force: true })
    rmdirSync(dir)
  })

  const source = new DatabaseSync(':memory:')
  try {
    seed(source)
    await backup(source, file)
    // Perubahan sesudah pencadangan hanya berlaku di sumber.
    source.exec("UPDATE admins SET active = 1 WHERE id = 'owner'")
    assert.equal(source.prepare("SELECT active FROM admins WHERE id = 'owner'").get().active, 1)
  } finally {
    source.close()
  }

  const copy = new DatabaseSync(file, { readOnly: true })
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(), [])
    const rows = copy
      .prepare(
        `
      SELECT o.reference, i.variant_id, i.qty * i.unit_price_idr AS subtotal,
        b.net_paid_idr, b.balance_idr, a.active
      FROM orders o
      JOIN order_items i ON i.order_id = o.id
      JOIN order_balances b ON b.order_id = o.id
      JOIN payments p ON p.order_id = o.id
      JOIN admins a ON a.id = p.actor_id
    `,
      )
      .all()
    assert.deepEqual(
      rows.map((row) => ({ ...row })),
      [
        {
          reference: 'D17-TEST23',
          variant_id: 'original-medium',
          subtotal: 10000,
          net_paid_idr: 5000,
          balance_idr: 5000,
          active: 0,
        },
      ],
    )
    const expense = copy
      .prepare("SELECT amount_idr, actor_id FROM operating_expenses WHERE id = 'biaya'")
      .get()
    assert.deepEqual({ ...expense }, { amount_idr: 1500, actor_id: 'owner' })
    const history = copy
      .prepare("SELECT status FROM order_events WHERE order_id = 'order' ORDER BY version")
      .all()
    assert.deepEqual(
      history.map((row) => row.status),
      ['requested', 'confirmed'],
    )
  } finally {
    copy.close()
  }
})
