// Saldo piutang selalu mencakup semua periode, termasuk saat laporan difilter.
export const reconciliation = `WITH balances AS (
  SELECT b.*,CASE WHEN b.status='cancelled' AND b.net_paid_idr<>0 THEN 'cancelled'
         WHEN b.balance_idr>0 THEN 'due' WHEN b.balance_idr<0 THEN 'overpaid' END AS kind
  FROM order_balances b
)`

export const balanceTotals =
  reconciliation +
  `
  SELECT count(*) FILTER (WHERE kind='due') AS openOrders,
    coalesce(sum(balance_idr) FILTER (WHERE kind='due'),0) AS outstandingIdr,
    count(*) FILTER (WHERE kind='overpaid') AS overpaidOrders,
    coalesce(sum(-balance_idr) FILTER (WHERE kind='overpaid'),0) AS overpaidIdr,
    count(*) FILTER (WHERE kind='cancelled') AS cancelledOrders,
    coalesce(sum(net_paid_idr) FILTER (WHERE kind='cancelled'),0) AS cancelledIdr`

export function checked<T extends object>(result: T | null) {
  if (
    !result ||
    Object.values(result).some((v) => typeof v === 'number' && !Number.isSafeInteger(v))
  ) {
    throw new Error('Ringkasan keuangan tidak tersedia atau melampaui presisi.')
  }
  return result
}
