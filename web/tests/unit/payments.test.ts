import { describe, expect, it } from 'vitest'
import { paymentBalance } from '../../src/modules/payments/domain/balance'

describe('Saldo pembayaran QRIS', () => {
  it('membedakan total yang belum disepakati dari tagihan belum dibayar', () => {
    expect(paymentBalance(null, 0)).toMatchObject({
      paymentStatus: 'pending_total',
      balanceIdr: null,
    })
    expect(paymentBalance(250000, 0)).toMatchObject({ paymentStatus: 'unpaid', balanceIdr: 250000 })
  })

  it('memperhitungkan uang muka dan pelunasan lintas bulan', () => {
    const deposit = 125000
    const settlement = 125000
    expect(paymentBalance(250000, deposit)).toMatchObject({
      paymentStatus: 'partial',
      balanceIdr: 125000,
    })
    expect(paymentBalance(250000, deposit + settlement)).toMatchObject({
      paymentStatus: 'paid',
      balanceIdr: 0,
    })
  })

  it('mempertahankan uang muka saat pesanan dibatalkan dan meniadakan tagihannya', () => {
    expect(paymentBalance(250000, 125000, false)).toMatchObject({
      netPaidIdr: 125000,
      balanceIdr: null,
    })
    expect(paymentBalance(250000, 0, false)).toMatchObject({ netPaidIdr: 0, balanceIdr: null })
  })

  it('menandai kelebihan bayar dan kas negatif untuk ditinjau', () => {
    expect(paymentBalance(250000, 255000)).toMatchObject({
      paymentStatus: 'review',
      balanceIdr: -5000,
    })
    expect(paymentBalance(250000, -5000).paymentStatus).toBe('review')
  })

  it('menolak pecahan, nominal tidak aman dan saldo yang melampaui presisi', () => {
    expect(() => paymentBalance(0, 0)).toThrow(RangeError)
    expect(() => paymentBalance(5000, 0.5)).toThrow(RangeError)
    expect(() => paymentBalance(5000, Number.NaN)).toThrow(RangeError)
    expect(() => paymentBalance(Number.MAX_SAFE_INTEGER, -1)).toThrow(RangeError)
  })
})
