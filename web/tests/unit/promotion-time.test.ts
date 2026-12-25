import { describe, expect, it } from 'vitest'
import { promotionEpoch, promotionPhase, promotionTime } from '../../src/ui/admin/promotion-time'

describe('Jadwal promo dalam WIB', () => {
  it('mempertahankan waktu sampai detik walau berganti hari, bulan atau tahun', () => {
    for (const [wib, utc] of [
      ['1970-01-01T07:00', '1970-01-01T00:00:00Z'],
      ['2027-01-01T00:00', '2026-12-31T17:00:00Z'],
      ['2028-02-29T05:10:42', '2028-02-28T22:10:42Z'],
    ] as const) {
      const epoch = Date.parse(utc) / 1000
      expect(promotionTime(epoch)).toBe(wib)
      expect(promotionEpoch(wib)).toBe(epoch)
    }
    expect(promotionEpoch('1970-01-01T07:00:00')).toBe(0)
  })
  it('menolak tanggal atau waktu di luar batas', () => {
    for (const value of ['', '2027-02-29T12:00', '2027-04-04T24:00', '1970-01-01T06:59']) {
      expect(promotionEpoch(value)).toBeNull()
    }
  })
  it('menayangkan promo mulai tepat pada jam mulai dan berhenti tepat pada jam akhir', () => {
    const promo = { published: true, startsAt: 100, endsAt: 200 }
    expect(promotionPhase(promo, 99)).toBe('Terjadwal')
    expect(promotionPhase(promo, 100)).toBe('Tayang')
    expect(promotionPhase(promo, 199)).toBe('Tayang')
    expect(promotionPhase(promo, 200)).toBe('Berakhir')
    expect(promotionPhase({ ...promo, published: false }, 130)).toBe('Draf')
  })
})
