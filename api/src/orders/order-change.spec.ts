import {
  applyChange,
  buildChange,
  CHANGE_WINDOW_MS,
  OrderChangeError,
} from "./order-change";

const NOW = new Date("2026-12-10T10:35:00.000Z");

const order = {
  items: [
    {
      name: "MMG Homme Perfume",
      quantity: 2,
      unitPrice: 4000,
      lineTotal: 8000,
    },
    { name: "La flame cologne", quantity: 1, unitPrice: 4000, lineTotal: 4000 },
  ],
  vatRate: 0.075,
  deliveryFee: 1500,
  total: 14400,
};

describe("buildChange", () => {
  it("removes an item and works out the new total and the refund", () => {
    const change = buildChange(order, [{ index: 1, quantity: 0 }], NOW);
    expect(change).toEqual({
      status: "pending",
      requestedAt: NOW,
      deadline: new Date(NOW.getTime() + CHANGE_WINDOW_MS),
      lines: [
        { index: 0, name: "MMG Homme Perfume", from: 2, to: 2 },
        { index: 1, name: "La flame cologne", from: 1, to: 0 },
      ],
      subtotal: 8000,
      vat: 600,
      deliveryFee: 1500,
      total: 10100,
      refund: 4300,
    });
  });

  it("refunds a lowered quantity with its VAT", () => {
    const change = buildChange(order, [{ index: 0, quantity: 1 }], NOW);
    expect(change.total).toBe(10100);
    expect(change.refund).toBe(4300);
  });

  it("keeps the reason for the customer", () => {
    const change = buildChange(
      order,
      [{ index: 1, quantity: 0 }],
      NOW,
      "out_of_stock",
    );
    expect(change.reason).toBe("out_of_stock");
  });

  it.each([
    ["nothing changed", [{ index: 0, quantity: 2 }]],
    ["no edits", []],
    ["more than ordered", [{ index: 0, quantity: 3 }]],
    ["a negative quantity", [{ index: 0, quantity: -1 }]],
    ["a part quantity", [{ index: 0, quantity: 1.5 }]],
    ["an item that isn't there", [{ index: 5, quantity: 0 }]],
    [
      "the same item twice",
      [
        { index: 1, quantity: 0 },
        { index: 1, quantity: 0 },
      ],
    ],
    [
      "every item removed",
      [
        { index: 0, quantity: 0 },
        { index: 1, quantity: 0 },
      ],
    ],
  ])("refuses %s", (_label, edits) => {
    expect(() => buildChange(order, edits, NOW)).toThrow(OrderChangeError);
  });
});

describe("applyChange", () => {
  it("drops removed lines and resizes the rest", () => {
    const change = buildChange(order, [{ index: 0, quantity: 1 }], NOW);
    expect(applyChange(order.items, change)).toEqual([
      {
        name: "MMG Homme Perfume",
        quantity: 1,
        unitPrice: 4000,
        lineTotal: 4000,
      },
      {
        name: "La flame cologne",
        quantity: 1,
        unitPrice: 4000,
        lineTotal: 4000,
      },
    ]);
    const removal = buildChange(order, [{ index: 1, quantity: 0 }], NOW);
    expect(applyChange(order.items, removal)).toEqual([order.items[0]]);
  });

  it("doesn't change the items it was given", () => {
    const before = JSON.stringify(order.items);
    applyChange(
      order.items,
      buildChange(order, [{ index: 0, quantity: 1 }], NOW),
    );
    expect(JSON.stringify(order.items)).toBe(before);
  });
});
