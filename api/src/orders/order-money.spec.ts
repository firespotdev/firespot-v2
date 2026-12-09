import { formatOrderNumber, orderTotals, VAT_RATE } from "./order-money";

describe("orderTotals", () => {
  it("adds VAT on the items and then the delivery fee", () => {
    expect(
      orderTotals({
        items: [
          { unitPrice: 4000, quantity: 2 },
          { unitPrice: 1250.5, quantity: 1 },
        ],
        deliveryFee: 1500,
      }),
    ).toEqual({
      subtotal: 9250.5,
      vatRate: 0.075,
      vat: 693.79,
      deliveryFee: 1500,
      total: 11444.29,
    });
    expect(VAT_RATE).toBe(0.075);
  });

  it("treats pickup as no delivery fee", () => {
    expect(
      orderTotals({
        items: [{ unitPrice: 1000, quantity: 1 }],
        deliveryFee: 0,
      }),
    ).toMatchObject({ subtotal: 1000, vat: 75, total: 1075 });
  });

  it("rejects an order with no items or a bad line", () => {
    expect(() => orderTotals({ items: [], deliveryFee: 0 })).toThrow(
      "An order needs at least one item",
    );
    expect(() =>
      orderTotals({ items: [{ unitPrice: 100, quantity: 0 }], deliveryFee: 0 }),
    ).toThrow("Each item needs a quantity of at least 1");
    expect(() =>
      orderTotals({ items: [{ unitPrice: -1, quantity: 1 }], deliveryFee: 0 }),
    ).toThrow("Prices can't be negative");
  });
});

describe("formatOrderNumber", () => {
  it.each([
    [1, "#001"],
    [42, "#042"],
    [999, "#999"],
    [1000, "#1000"],
  ])("formats %i as %s", (n, text) => {
    expect(formatOrderNumber(n)).toBe(text);
  });
});
