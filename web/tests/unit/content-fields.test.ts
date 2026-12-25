import { describe, expect, it } from 'vitest'
import { policiesInput, type Policies, type Settings } from '../../src/contracts/management'
import { checkEligibility } from '../../src/modules/orders/domain/eligibility'
import { defaultPolicies } from '../../src/modules/orders/domain/types'
import { contentChanges, preview, ruleFields } from '../../src/ui/admin/content-fields'

const initial: Policies = { version: 1, policies: { ...defaultPolicies }, faq: [] }
const profile: Settings = {
  version: 1,
  name: 'Toko uji',
  opensAt: '08:00',
  closesAt: '17:30',
  orderCutoff: '15:00',
  location: null,
  whatsappNumber: null,
}

describe('Rancangan aturan toko dan pratinjau', () => {
  it('setiap batas kolom angka mengikuti kontrak yang digunakan Worker', () => {
    expect(ruleFields.map((f) => f.key).sort()).toEqual(Object.keys(initial.policies).sort())
    for (const { key, min, max } of ruleFields) {
      const valid = (value: number | null) =>
        policiesInput.safeParse({ ...initial, policies: { ...initial.policies, [key]: value } })
          .success
      expect(valid(min), key).toBe(true)
      expect(valid(max), key).toBe(true)
      expect(valid(null), key).toBe(key === 'leadDays51To200')
      for (const other of [min - 1, max + 1, min + 0.5]) expect(valid(other), key).toBe(false)
    }
  })
  it('membedakan jadwal tanpa tenggat dari pesanan yang boleh diambil hari itu', () => {
    const draft = {
      ...initial,
      policies: { ...initial.policies, settlementDaysBefore: 0, leadDays51To200: 0 },
    }
    expect(Object.fromEntries(preview(initial).lines)['51–200 cup']).toBe('Konfirmasi')
    expect(Object.fromEntries(preview(draft).lines)['51–200 cup']).toBe('Hari yang sama')
    const warnings = checkEligibility(
      { purpose: 'acara', delivery: 'ambil', neededOn: '2099-10-09' },
      { totalCups: 100, mediumCups: 100 },
      '2099-10-09',
      draft.policies,
    )
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('pelunasan paling lambat pada hari acara')
    expect(contentChanges(initial, draft)).toHaveLength(2)
  })
  it('menampilkan jam WIB, kontak kosong dan hanya kolom yang berubah', () => {
    const value = { ...profile, location: 'Samping pasar', opensAt: '09:30' }
    expect(Object.fromEntries(preview(value).lines)).toMatchObject({
      'Jam buka': '09.30–17.30 WIB',
      WhatsApp: 'Belum tersedia',
    })
    expect(contentChanges(value, { ...value, version: 2 })).toEqual([])
    expect(contentChanges(value, profile)).toEqual([
      ['Lokasi pengambilan', 'Samping pasar → Dihapus'],
      ['Buka', '09:30 → 08:00'],
    ])
  })
  it('membandingkan pertanyaan, jawaban dan penandanya sebagai kolom terpisah', () => {
    const a = { ...initial, faq: [{ question: 'Berapa · cup', answer: 'Medium', pending: false }] }
    const b = { ...initial, faq: [{ question: 'Berapa', answer: 'cup · Medium', pending: true }] }
    expect(contentChanges(a, b).map(([field]) => field)).toEqual([
      'Pertanyaan 1',
      'Jawaban 1',
      'Penanda 1',
    ])
    expect(contentChanges(a, initial)).toContainEqual(['Jawaban 1', 'Medium → Dihapus'])
  })
})
