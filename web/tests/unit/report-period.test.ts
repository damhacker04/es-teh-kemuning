import { describe, expect, it } from 'vitest'
import { isReportPeriod, reportKeys, reportRange } from '../../src/modules/reports/domain/period'
import { summarize } from '../../src/modules/reports/domain/totals'

describe('Periode dan nilai laporan', () => {
  it('memakai awal periode berikutnya sebagai batas eksklusif WIB termasuk tahun kabisat', () => {
    const start = Date.parse('2024-02-28T17:00:00Z') / 1000
    expect(reportRange('2024-02-29')).toEqual({ start, end: start + 86400 })
    expect(reportRange('2024-02').end).toBe(reportRange('2024-03').start)
    expect(reportRange('2025').end).toBe(reportRange('2026-01-01').start)
    expect(reportKeys('2024-02')).toHaveLength(29)
    expect(reportKeys('2100-02')).toHaveLength(28)
    expect(reportKeys('2024-02-29')).toEqual(
      Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0')),
    )
    expect(reportKeys('1970')[0]).toBe('1970-01')
    expect(reportKeys('9999').at(-1)).toBe('9999-12')
    expect(reportRange('9999-12-31').end).toBe(reportRange('9999').end)
  })

  it('menolak format longgar, tanggal mustahil dan tahun di luar rentang', () => {
    for (const input of [
      '',
      '1969',
      '0020',
      '10000',
      '2026-00',
      '2026-13',
      '2025-02-29',
      '2025-04-31',
      '2026-01-00',
      '2026-1',
      '2026-1-1',
      '2026-12-31Z',
      '2026-01 ',
      ' 2026',
      '2026\n',
    ]) {
      expect(isReportPeriod(input), input).toBe(false)
      expect(() => reportRange(input)).toThrow(RangeError)
    }
  })

  it('membedakan koreksi dari pengeluaran dan tetap presisi saat menjumlahkan nominal bertanda', () => {
    const limit = Number.MAX_SAFE_INTEGER
    const activity = (key: string, adjustmentsIdr: number) => ({
      key,
      receipts: 0,
      receivedIdr: 0,
      refundsIdr: 0,
      adjustmentsIdr,
    })
    const { totals } = summarize('2026', [
      activity('2026-01', limit),
      activity('2026-02', 2),
      activity('2026-03', -limit),
    ])
    expect(totals).toMatchObject({ outflowsIdr: 0, netCashIdr: 2, adjustmentsIdr: 2 })
    expect(() => summarize('2026', [activity('2026-01', limit), activity('2026-02', 2)])).toThrow(
      'ketelitian',
    )
    expect(() => summarize('2026', [activity('2025-12', 1)])).toThrow('periode')
    expect(() => summarize('2026', [activity('2026-01', 0.5)])).toThrow('tidak valid')
    expect(() =>
      summarize('2026', [
        { ...activity('2026-01', 0), refundsIdr: -limit },
        { key: '2026-01', expenseCount: 1, expensesIdr: 1 },
      ]),
    ).toThrow('ketelitian')
  })
})
