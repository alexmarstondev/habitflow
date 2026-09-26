const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

/** Latin digits to Persian digits, for display only. */
export function toFaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)])
}
