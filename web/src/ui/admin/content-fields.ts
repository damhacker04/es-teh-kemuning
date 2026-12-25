import type { Policies, Settings } from '../../contracts/management'

export type Content = Settings | Policies
type Rule = keyof Policies['policies']
type RuleField = {
  key: Rule
  group: number
  title: string
  hint: string
  min: number
  max: number
  unit: string
}

export const ruleFields: RuleField[] = [
  {
    key: 'minimumMedium',
    group: 0,
    title: 'Minimum acara atau antar',
    hint: 'Hanya cup Medium yang dihitung.',
    min: 1,
    max: 9999,
    unit: 'cup',
  },
  {
    key: 'specialPriceAboveMedium',
    group: 0,
    title: 'Harga khusus di atas',
    hint: 'Sepakati harga Medium lewat WhatsApp.',
    min: 1,
    max: 9999,
    unit: 'cup',
  },
  {
    key: 'depositPercent',
    group: 0,
    title: 'Uang muka acara',
    hint: 'Persentase dari total yang disepakati.',
    min: 1,
    max: 100,
    unit: '%',
  },
  {
    key: 'settlementDaysBefore',
    group: 0,
    title: 'Batas pelunasan',
    hint: 'Jumlah hari sebelum acara.',
    min: 0,
    max: 365,
    unit: 'hari',
  },
  {
    key: 'leadDaysFor50',
    group: 1,
    title: 'Tepat 50 cup',
    hint: 'Isi 0 untuk pesanan pada hari yang sama.',
    min: 0,
    max: 365,
    unit: 'hari',
  },
  {
    key: 'leadDays51To200',
    group: 1,
    title: '51–200 cup',
    hint: 'Kosongkan bila jadwal perlu dikonfirmasi.',
    min: 0,
    max: 365,
    unit: 'hari',
  },
  {
    key: 'leadDaysOver200',
    group: 1,
    title: 'Lebih dari 200 cup',
    hint: 'Jumlah hari sebelum pesanan dibutuhkan.',
    min: 0,
    max: 365,
    unit: 'hari',
  },
]
export const profileFields = {
  name: 'Nama toko',
  location: 'Lokasi pengambilan',
  whatsappNumber: 'WhatsApp',
  opensAt: 'Buka',
  closesAt: 'Tutup',
  orderCutoff: 'Batas pesan',
} satisfies Record<Exclude<keyof Settings, 'version'>, string>
export const profileKeys = Object.keys(profileFields) as (keyof typeof profileFields)[]

export type Line = [string, string]
const clock = (time: string) => time.replace(':', '.') || '—'
const days = (n: number | null) =>
  n === null ? 'Konfirmasi' : n === 0 ? 'Hari yang sama' : 'H-' + n

export function preview(value: Content): { title: string; lines: Line[] } {
  if ('name' in value)
    return {
      title: value.name || 'Nama toko',
      lines: [
        ['Jam buka', clock(value.opensAt) + '–' + clock(value.closesAt) + ' WIB'],
        ['Batas pesan', clock(value.orderCutoff) + ' WIB'],
        ['Ambil di', value.location || 'Konfirmasi dengan toko'],
        ['WhatsApp', value.whatsappNumber || 'Belum tersedia'],
      ],
    }
  const p = value.policies
  return {
    title: 'Pesanan acara',
    lines: [
      ['Minimum', p.minimumMedium + ' cup Medium'],
      ['Uang muka', p.depositPercent + '%'],
      ['Pelunasan', days(p.settlementDaysBefore)],
      ['50 cup', days(p.leadDaysFor50)],
      ['51–200 cup', days(p.leadDays51To200)],
      ['Di atas 200 cup', days(p.leadDaysOver200)],
      ['Harga khusus', 'Di atas ' + p.specialPriceAboveMedium + ' cup Medium'],
      ['Pertanyaan tambahan', String(value.faq.length)],
    ],
  }
}

export function contentChanges(previous: Content, draft: Content): Line[] {
  const changes: Line[] = []
  const change = (label: string, before: string, after: string) => {
    if (before !== after) changes.push([label, (before || 'Kosong') + ' → ' + (after || 'Dihapus')])
  }
  if ('name' in previous && 'name' in draft) {
    for (const key of profileKeys) change(profileFields[key], previous[key] ?? '', draft[key] ?? '')
  } else if ('policies' in previous && 'policies' in draft) {
    for (const { key, title, unit } of ruleFields) {
      const display = (v: number | null) => (v === null ? 'Konfirmasi' : v + ' ' + unit)
      change(title, display(previous.policies[key]), display(draft.policies[key]))
    }
    for (let i = 0; i < Math.max(previous.faq.length, draft.faq.length); i++) {
      const before = previous.faq[i]
      const after = draft.faq[i]
      const n = i + 1
      change('Pertanyaan ' + n, before?.question ?? '', after?.question ?? '')
      change('Jawaban ' + n, before?.answer ?? '', after?.answer ?? '')
      const badge = (row?: Policies['faq'][number]) =>
        row ? (row.pending ? 'Menunggu konfirmasi' : 'Tanpa penanda') : ''
      change('Penanda ' + n, badge(before), badge(after))
    }
  }
  return changes
}
