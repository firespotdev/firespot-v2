/** VAT on order items. The handover's default until shops get tax settings. */
export const VAT_RATE = 0.075;

export interface OrderLine {
  unitPrice: number;
  quantity: number;
}

export interface OrderTotals {
  subtotal: number;
  vatRate: number;
  vat: number;
  deliveryFee: number;
  total: number;
}

const toKobo = (naira: number) => Math.round(naira * 100);
const toNaira = (kobo: number) => kobo / 100;

/**
 * Subtotal plus VAT on the items plus the delivery fee, in naira, worked out
 * in kobo so totals never drift.
 */
export function orderTotals(input: {
  items: OrderLine[];
  deliveryFee: number;
  vatRate?: number;
}): OrderTotals {
  if (input.items.length === 0) {
    throw new Error("An order needs at least one item");
  }
  if (
    input.items.some(
      (line) => !Number.isInteger(line.quantity) || line.quantity < 1,
    )
  ) {
    throw new Error("Each item needs a quantity of at least 1");
  }
  if (input.deliveryFee < 0 || input.items.some((line) => line.unitPrice < 0)) {
    throw new Error("Prices can't be negative");
  }
  const vatRate = input.vatRate ?? VAT_RATE;
  const subtotalKobo = input.items.reduce(
    (sum, line) => sum + toKobo(line.unitPrice) * line.quantity,
    0,
  );
  const vatKobo = Math.round(subtotalKobo * vatRate);
  const feeKobo = toKobo(input.deliveryFee);
  return {
    subtotal: toNaira(subtotalKobo),
    vatRate,
    vat: toNaira(vatKobo),
    deliveryFee: toNaira(feeKobo),
    total: toNaira(subtotalKobo + vatKobo + feeKobo),
  };
}

/** Shop order numbers read #001, #002 … #999, #1000. */
export function formatOrderNumber(sequence: number): string {
  return `#${String(sequence).padStart(3, "0")}`;
}
