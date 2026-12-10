import { Types } from "mongoose";
import {
  isPayLinkToken,
  newPayLinkToken,
  payLinkState,
  payLinkUrl,
  toPayLinkView,
} from "./order-pay-link";

const NOW = new Date("2026-12-10T12:00:00Z");
const later = new Date(NOW.getTime() + 60_000);
const earlier = new Date(NOW.getTime() - 60_000);
const shop = { id: "shop", name: "Theatre of Dreams" };

function draft(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    sequence: 12,
    spotId: new Types.ObjectId(),
    status: "draft",
    payLink: { sentAt: earlier, expiresAt: later, customerChooses: false },
    items: [
      {
        productId: new Types.ObjectId(),
        name: "Fresh Milk 1L",
        selectedVariant: { label: "Large", valueIds: ["v1"] },
        quantity: 2,
        unitPrice: 2500,
        lineTotal: 5000,
      },
    ],
    fulfilment: { mode: "pickup", deliveredBy: null },
    subtotal: 5000,
    vatRate: 0.075,
    vat: 375,
    deliveryFee: 0,
    total: 5375,
    ...overrides,
  } as never;
}

describe("pay link tokens", () => {
  it("makes URL-safe secrets the link page accepts", () => {
    const token = newPayLinkToken();
    expect(isPayLinkToken(token)).toBe(true);
    expect(isPayLinkToken("short")).toBe(false);
    expect(payLinkUrl(token)).toMatch(new RegExp(`/order-link/${token}$`));
  });
});

describe("payLinkState", () => {
  it("is open until the link expires", () => {
    expect(payLinkState(draft(), NOW)).toBe("open");
    expect(
      payLinkState(
        draft({ payLink: { sentAt: earlier, expiresAt: earlier } }),
        NOW,
      ),
    ).toBe("expired");
  });

  it("is closed once archived and paid once the order moves on", () => {
    expect(payLinkState(draft({ status: "archived" }), NOW)).toBe("closed");
    expect(payLinkState(draft({ status: "new" }), NOW)).toBe("paid");
  });
});

describe("toPayLinkView", () => {
  it("shows the items, totals and the seller's pickup", () => {
    const view = toPayLinkView(draft(), shop, { spotName: "Wuse" }, NOW);
    expect(view).toMatchObject({
      state: "open",
      number: "#012",
      itemCount: 2,
      total: 5375,
      fulfilment: { mode: "pickup", spotName: "Wuse" },
      items: [{ valueIds: ["v1"], variantLabel: "Large", quantity: 2 }],
    });
  });

  it("leaves the choice open when the customer chooses", () => {
    const view = toPayLinkView(
      draft({
        payLink: { sentAt: earlier, expiresAt: later, customerChooses: true },
        fulfilment: { deliveredBy: null },
      }),
      shop,
      {},
      NOW,
    );
    expect(view).toMatchObject({ fulfilment: null });
  });

  it("shows nothing but the state once paid or archived", () => {
    expect(toPayLinkView(draft({ status: "new" }), shop, {}, NOW)).toEqual({
      state: "paid",
      number: "#012",
      shop,
    });
  });
});
