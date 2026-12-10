import { Types } from "mongoose";
import { showsHandoverCode, toCustomerOrder } from "./order-view";

const base = {
  _id: new Types.ObjectId(),
  sequence: 7,
  items: [{ name: "Spritz", quantity: 2, unitPrice: 6000, lineTotal: 12000 }],
  subtotal: 12000,
  vatRate: 0.075,
  vat: 900,
  deliveryFee: 1500,
  total: 14400,
  changePending: false,
  timeline: [],
  pin: "4821",
  handoverToken: "tok",
};

const order = (
  status: string,
  mode: "delivery" | "pickup",
  deliveredBy: string | null = "self",
) => ({ ...base, status, fulfilment: { mode, deliveredBy } }) as never;

describe("showsHandoverCode", () => {
  it.each([
    ["on_the_way", "delivery", true],
    ["ready", "delivery", false],
    ["preparing", "delivery", false],
    ["ready", "pickup", true],
    ["completed", "pickup", false],
  ] as const)("%s %s → %s", (status, mode, expected) => {
    expect(showsHandoverCode(order(status, mode))).toBe(expected);
  });

  it("never shows a code on a courier order", () => {
    expect(showsHandoverCode(order("on_the_way", "delivery", "courier"))).toBe(
      false,
    );
  });
});

describe("toCustomerOrder", () => {
  const shop = { id: "s1", name: "Aliyah Stores" };
  const savedUrl = process.env.FRONTEND_URL;
  beforeEach(() => {
    process.env.FRONTEND_URL = "https://app.test/";
  });
  afterAll(() => {
    process.env.FRONTEND_URL = savedUrl;
  });

  it("gives the PIN and QR only while they're needed", () => {
    expect(
      toCustomerOrder(order("on_the_way", "delivery"), {}, shop).handoverCode,
    ).toEqual({
      pin: "4821",
      qrUrl: `https://app.test/orders/${String(base._id)}/hand-over?code=tok`,
    });
    expect(
      toCustomerOrder(order("preparing", "delivery"), {}, shop).handoverCode,
    ).toBeUndefined();
  });

  it("never carries the shop's payout", () => {
    expect(
      toCustomerOrder(order("new", "pickup"), {}, shop),
    ).not.toHaveProperty("payout");
  });
});
