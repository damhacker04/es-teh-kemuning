import { describe, expect, it } from 'vitest'
import {
  paymentInput,
  PaymentFieldError,
  previewPayment,
} from '../../src/ui/admin/payments/form-values'

const order = {
  id: 'pesanan-1',
  version: 5,
  status: 'confirmed',
  finalAmountIdr: 250000,
  netPaidIdr: 80000,
} as const

// DP semula 125 ribu, kemudian dikoreksi ke 120 ribu dan dikembalikan 40 ribu.
const receipt = {
  id: 'dp',
  orderId: order.id,
  type: 'deposit',
  paidAt: Date.UTC(2026, 11, 30) / 1000,
  correctedIdr: 120000,
  availableIdr: 80000,
  merchantReference: 'QR-3012',
} as const
const refund = {
  ...receipt,
  id: 'kembali',
  type: 'refund',
  correctedIdr: -40000,
  merchantReference: null,
} as const
const now = Date.UTC(2026, 11, 31, 17, 0, 13) / 1000
const form = {
  amount: '125.000',
  reference: ' qr-0201 ',
  time: '2027-01-01T00:00:13',
  verified: true,
  reason: '',
}

describe('Isian pembayaran pemilik', () => {
  it('menyimpan referensi normal, nominal bulat serta detik WIB tepat di pergantian tahun', () => {
    expect(paymentInput(order, 'deposit', null, form, now)).toEqual({
      version: 5,
      amountIdr: 125000,
      merchantReference: 'QR-0201',
      merchantVerified: true,
      type: 'deposit',
      paidAt: now,
    })
  })
  it('menolak masukan nominal yang ambigu dan di luar batas aman', () => {
    for (const amount of [
      '',
      '0',
      '-10',
      '1e3',
      '12,50',
      '01.200',
      '1.00',
      '1.2.345',
      '125.000,5',
      '9007199254740992',
      String(Number.MAX_SAFE_INTEGER),
    ])
      expect(() => previewPayment(order, 'settlement', null, amount)).toThrow(PaymentFieldError)
  })
  it('mewajibkan waktu valid, referensi dan pemeriksaan merchant', () => {
    for (const invalid of [
      { time: '2027-01-01T00:00:14' },
      { time: '2026-02-29T11:02' },
      { time: '' },
      { reference: '   ' },
      { reference: 'qr 123' },
      { reference: 'q'.repeat(121) },
      { verified: false },
    ])
      expect(() => paymentInput(order, 'settlement', null, { ...form, ...invalid }, now)).toThrow(
        PaymentFieldError,
      )
  })
  it('menampilkan kelebihan pembayaran dan menutup tagihan pada pesanan batal', () => {
    expect(previewPayment(order, 'settlement', null, '180000')).toMatchObject({
      balanceIdr: -10000,
      paymentStatus: 'review',
    })
    const cancelled = { ...order, status: 'cancelled' } as const
    expect(() => previewPayment(cancelled, 'deposit', null, '1000')).toThrow(PaymentFieldError)
    expect(previewPayment(cancelled, 'refund', receipt, '80.000')).toMatchObject({
      balanceIdr: null,
      netPaidIdr: 0,
    })
  })
  it('mencatat pengembalian bertanda negatif dan mengabaikan referensi baru yang kosong', () => {
    expect(
      paymentInput(
        order,
        'refund',
        receipt,
        { ...form, amount: '50.000', reason: '  Dana kembali ', reference: '' },
        now,
      ),
    ).toEqual({
      version: 5,
      type: 'refund',
      amountIdr: -50000,
      relatedPaymentId: receipt.id,
      merchantVerified: true,
      paidAt: now,
      reason: 'Dana kembali',
    })
  })
  it('menghitung koreksi berturut-turut dari nilai terakhir dan membatasi dana asal', () => {
    expect(previewPayment(order, 'adjustment', receipt, '115.000')).toMatchObject({
      delta: -5000,
      balanceIdr: 175000,
    })
    expect(previewPayment(order, 'adjustment', receipt, '130.000')).toMatchObject({
      delta: 10000,
      balanceIdr: 160000,
    })
    expect(() => previewPayment(order, 'adjustment', receipt, '39999')).toThrow(PaymentFieldError)
  })
  it('membalik arah koreksi pengembalian, termasuk pembatalan nominal salah', () => {
    expect(previewPayment(order, 'adjustment', refund, '0')).toMatchObject({
      delta: 40000,
      netPaidIdr: 120000,
    })
    expect(previewPayment(order, 'adjustment', refund, '45000')).toMatchObject({
      delta: -5000,
      netPaidIdr: 75000,
    })
    expect(() => previewPayment(order, 'adjustment', refund, '120001')).toThrow(PaymentFieldError)
  })
  it('memeriksa waktu dan alasan perubahan serta transaksi asal pada pesanan yang sama', () => {
    const fields = { ...form, reason: 'Salah ketik' }
    for (const invalid of [
      { time: '2026-12-30T06:59:59' },
      { reason: ' ' },
      { reference: ' qr-3012 ' },
      { amount: '120000' },
    ])
      expect(() =>
        paymentInput(order, 'adjustment', receipt, { ...fields, ...invalid }, now),
      ).toThrow(PaymentFieldError)
    expect(() => previewPayment(order, 'refund', refund, '1000')).toThrow(PaymentFieldError)
    expect(() =>
      previewPayment(order, 'refund', { ...receipt, orderId: 'pesanan-2' }, '1000'),
    ).toThrow(PaymentFieldError)
    expect(() => previewPayment(order, 'refund', receipt, '80001')).toThrow(PaymentFieldError)
    expect(() =>
      previewPayment(order, 'adjustment', { ...receipt, type: 'adjustment' }, '1000'),
    ).toThrow(PaymentFieldError)
  })
})
