import { Types } from "mongoose";
import {
  HANDED_OVER_SHOWN_MS,
  isRiderLinkToken,
  newRiderLinkToken,
  riderLinkSms,
  riderLinkState,
  riderLinkUrl,
  toRiderView,
} from "./order-rider-link";

const NOW = new Date("2026-12-10T13:05:00.000Z");
const shop = { name: "Aliyah Bada Stores", phone: "+2348011112222" };

function order(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    sequence: 1,
    status: "on_the_way",
    customerName: "Omotola Adewale",
    customerPhone: "+2348033334444",
    items: [
      { name: "Shampoo", quantity: 1, unitPrice: 4000, imageUrl: "a.jpg" },
      { name: "Conditioner", quantity: 1, unitPrice: 4000 },
    ],
    fulfilment: {
      mode: "delivery",
      deliveredBy: "rider",
      areaName: "Victoria Island",
      address: "32 Ajose Adeogun Street, Victoria Island",
      rider: { name: "Tunde Bello", phone: "+2348023456789" },
    },
    total: 14400,
    ...overrides,
  } as never;
}

describe("rider link tokens", () => {
  it("makes long random tokens the link accepts", () => {
    const a = newRiderLinkToken();
    expect(a).not.toBe(newRiderLinkToken());
    expect(isRiderLinkToken(a)).toBe(true);
    expect(isRiderLinkToken("short")).toBe(false);
    expect(isRiderLinkToken("x".repeat(43) + "!")).toBe(false);
  });

  it("builds the page link on the site", () => {
    process.env.FRONTEND_URL = "https://lite.firespot.co/";
    expect(riderLinkUrl("abc")).toBe("https://lite.firespot.co/rider/abc");
  });
});

describe("riderLinkState", () => {
  it("is a delivery while the order is on the way", () => {
    expect(riderLinkState(order(), NOW)).toBe("delivery");
  });

  it("shows the handover for a while after the rider closes it", () => {
    const closed = order({
      status: "completed",
      completedAt: new Date(NOW.getTime() - 60_000),
      handover: { method: "qr", by: { kind: "rider" }, at: NOW },
    });
    expect(riderLinkState(closed, NOW)).toBe("handed_over");
    const later = new Date(NOW.getTime() + HANDED_OVER_SHOWN_MS);
    expect(riderLinkState(closed, later)).toBe("ended");
  });

  it("has ended once the shop closed it, it auto-completed or was cancelled", () => {
    const byShop = order({
      status: "completed",
      completedAt: NOW,
      handover: { method: "pin", by: { kind: "seller" }, at: NOW },
    });
    expect(riderLinkState(byShop, NOW)).toBe("ended");
    expect(riderLinkState(order({ status: "cancelled" }), NOW)).toBe("ended");
  });
});

describe("toRiderView", () => {
  it("shows what the rider needs and no prices", () => {
    const view = toRiderView(order(), shop, NOW);
    expect(view).toEqual(
      expect.objectContaining({
        state: "delivery",
        number: "#001",
        itemCount: 2,
        imageUrl: "a.jpg",
        address: "32 Ajose Adeogun Street, Victoria Island",
        customer: { name: "Omotola Adewale", phone: "+2348033334444" },
        shop,
      }),
    );
    expect(JSON.stringify(view)).not.toMatch(/4000|14400|total|unitPrice/);
  });

  it("keeps only the order number and the shop once the link has ended", () => {
    const view = toRiderView(order({ status: "cancelled" }), shop, NOW);
    expect(view).toEqual({ state: "ended", number: "#001", shop });
  });

  it("says when and how it was handed over", () => {
    const view = toRiderView(
      order({
        status: "completed",
        completedAt: NOW,
        handover: { method: "pin", by: { kind: "rider" }, at: NOW },
      }),
      shop,
      NOW,
    );
    expect(view).toEqual(
      expect.objectContaining({
        state: "handed_over",
        handover: { at: NOW, method: "pin" },
      }),
    );
  });
});

describe("riderLinkSms", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

  it("says what is known about the rider's text", () => {
    expect(riderLinkSms({}, now)).toBeUndefined();
    expect(riderLinkSms({ sentAt: ago(1) }, now)).toBe("sending");
    expect(riderLinkSms({ sentAt: ago(6) }, now)).toBe("unconfirmed");
    expect(riderLinkSms({ sentAt: ago(6), failedAt: ago(5) }, now)).toBe(
      "failed",
    );
    expect(riderLinkSms({ failedAt: ago(5), deliveredAt: ago(1) }, now)).toBe(
      "delivered",
    );
  });
});
