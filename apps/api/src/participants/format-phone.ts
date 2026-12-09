/** 0527781234 -> 052-778-1234; 021234567 -> 02-123-4567. */
export function formatPhone(n: string): string {
  if (/^05\d{8}$/.test(n)) return `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}`;
  if (/^0\d{8}$/.test(n)) return `${n.slice(0, 2)}-${n.slice(2, 5)}-${n.slice(5)}`;
  return n;
}
