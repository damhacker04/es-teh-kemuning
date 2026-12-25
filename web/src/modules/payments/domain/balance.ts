export interface Balance {
  finalAmountIdr: number | null
  netPaidIdr: number
  balanceIdr: number | null
  paymentStatus: 'review' | 'pending_total' | 'unpaid' | 'partial' | 'paid'
}

// Saldo kas memakai jumlah bersih buku pembayaran, termasuk koreksi dan pengembalian.
// Penutupan pesanan tanpa pemenuhan menghentikan penagihan, tanpa menghapus kas.
export function paymentBalance(
  finalAmountIdr: number | null,
  netPaidIdr: number,
  billable = true,
): Balance {
  if (finalAmountIdr !== null && (!Number.isSafeInteger(finalAmountIdr) || finalAmountIdr <= 0)) {
    throw new RangeError('Total final harus berupa rupiah bulat positif')
  }
  if (!Number.isSafeInteger(netPaidIdr)) throw new RangeError('Penerimaan bersih tidak valid')
  const balanceIdr = billable && finalAmountIdr !== null ? finalAmountIdr - netPaidIdr : null
  if (balanceIdr !== null && !Number.isSafeInteger(balanceIdr)) {
    throw new RangeError('Saldo di luar batas aman')
  }

  let paymentStatus: Balance['paymentStatus']
  if (netPaidIdr < 0 || (finalAmountIdr !== null && netPaidIdr > finalAmountIdr)) {
    paymentStatus = 'review'
  } else if (finalAmountIdr === null) {
    paymentStatus = 'pending_total'
  } else if (netPaidIdr === 0) {
    paymentStatus = 'unpaid'
  } else {
    paymentStatus = finalAmountIdr === netPaidIdr ? 'paid' : 'partial'
  }
  return { finalAmountIdr, netPaidIdr, balanceIdr, paymentStatus }
}
