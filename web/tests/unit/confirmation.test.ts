import { describe, expect, it } from 'vitest'
import {
  agreement,
  agreementTotals,
  depositRange,
  type Confirmation,
  type StoredItem,
} from '../../src/modules/orders/domain/confirmation'
import { defaultPolicies, OrderError } from '../../src/modules/orders/domain/types'

const today = '2028-02-27'
const item: StoredItem = {
  id: 'row-1',
  variantId: 'teh-medium',
  productName: 'Es Teh',
  size: 'medium',
  volumeMl: 540,
  unitPriceIdr: 5000,
  qty: 50,
  resolvedSize: null,
  resolvedUnitPriceIdr: null,
}
const event = {
  purpose: 'acara',
  delivery: 'antar',
  neededOn: '2028-02-29',
  neededTime: '09:30',
  policies: defaultPolicies,
  items: [
    item,
    {
      ...item,
      id: 'row-2',
      variantId: 'leci',
      productName: 'Leci',
      size: 'pending' as const,
      qty: 1,
      unitPriceIdr: null,
      volumeMl: null,
    },
  ],
} satisfies Parameters<typeof agreement>[0]
const input: Confirmation = {
  version: 1,
  shippingIdr: 10000,
  adjustmentIdr: -1000,
  adjustmentReason: ' Potongan acara ',
  resolutions: [{ itemId: 'row-2', size: 'besar', unitPriceIdr: 7001 }],
}

describe('Konfirmasi pesanan', () => {
  it.each([
    ['withShipping', 133000, 133001],
    ['withoutShipping', 128000, 128001],
  ] as const)(
    'memakai pembulatan DP yang sama dengan pratinjau untuk %s',
    (depositBasis, floor, ceil) => {
      const terms = { ...input, depositBasis }
      const preview = agreementTotals(event, terms, today)
      expect(preview).toMatchObject({ finalAmountIdr: 266001, adjustmentReason: 'Potongan acara' })
      expect(depositRange(event, terms, preview.finalAmountIdr)).toEqual({
        basis: depositBasis,
        floor,
        ceil,
      })
      for (const depositDueIdr of [floor, ceil]) {
        expect(agreement(event, { ...terms, depositDueIdr }, today)).toEqual({
          ...preview,
          depositBasis,
          depositDueIdr,
        })
      }
      for (const depositDueIdr of [floor - 1, ceil + 1, 0, null])
        expect(() => agreement(event, { ...terms, depositDueIdr }, today)).toThrow(OrderError)
    },
  )

  it('meminta dasar DP hanya saat ada ongkir dan memakai persentase saat dipesan', () => {
    const terms = { ...input, depositDueIdr: 128000 }
    expect(() => agreement(event, terms, today)).toThrow(/dasar/)
    const special = { ...event, policies: { ...defaultPolicies, depositPercent: 30 } }
    expect(
      agreement(special, { ...terms, shippingIdr: 0, depositDueIdr: 76800 }, today),
    ).toMatchObject({
      depositBasis: 'withoutShipping',
      depositDueIdr: 76800,
    })
  })

  it('menolak rincian tidak lengkap, penyesuaian tanpa alasan dan total di luar rincian', () => {
    for (const changes of [
      { resolutions: [] },
      { resolutions: [...input.resolutions, ...input.resolutions] },
      { adjustmentReason: ' ' },
      { adjustmentIdr: -257002 },
      { finalAmountIdr: 266000 },
      { shippingIdr: Number.MAX_SAFE_INTEGER },
    ]) {
      expect(() => agreementTotals(event, { ...input, ...changes }, today)).toThrow(OrderError)
    }
  })

  it('mempertahankan, mengganti, atau mengosongkan jam WIB sesuai kesepakatan', () => {
    expect(agreementTotals(event, input, today).neededTime).toBe('09:30')
    for (const neededTime of ['00:00', '23:59', null])
      expect(agreementTotals(event, { ...input, neededTime }, today).neededTime).toBe(neededTime)
    for (const neededTime of ['9:30', '24:00', '12:60', '07:30:00'])
      expect(() => agreementTotals(event, { ...input, neededTime }, today)).toThrow(OrderError)
  })

  it('mengizinkan pesanan biasa tanpa DP dan memeriksa batas DP serta ongkir ambil sendiri', () => {
    const regular = { ...event, purpose: 'biasa' as const, delivery: 'ambil' as const }
    const terms = { ...input, shippingIdr: 0 }
    expect(agreement(regular, terms, today)).toMatchObject({
      depositDueIdr: null,
      depositBasis: null,
    })
    expect(() => agreement(regular, input, today)).toThrow(/Ongkir/)
    for (const depositDueIdr of [-1, 0.5, 256002])
      expect(() => agreement(regular, { ...terms, depositDueIdr }, today)).toThrow(OrderError)
  })
})
