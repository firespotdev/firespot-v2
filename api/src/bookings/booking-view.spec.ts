import { Types } from "mongoose";
import {
  balancePayUrl,
  bookingView,
  checkInUrl,
  shopBookingView,
  balanceDue,
} from "./booking-view";

const id = new Types.ObjectId();
const shop = { id: "shop" };

function booking(extra: Record<string, unknown> = {}): any {
  return {
    _id: id,
    customerUserId: new Types.ObjectId(),
    customerPhone: "+2348000000101",
    status: "confirmed",
    services: [],
    startsAt: new Date("2026-11-19T09:00:00Z"),
    endsAt: new Date("2026-11-19T13:00:00Z"),
    total: 40_000,
    deposit: 10_000,
    depositPaidAt: new Date("2026-11-16T09:29:00Z"),
    pin: "7314",
    checkInToken: "a".repeat(32),
    balancePayments: [],
    ...extra,
  };
}

describe("booking views on the day", () => {
  beforeEach(() => {
    process.env.FRONTEND_URL = "https://lite.firespot.co/";
  });

  it("links the arrival QR to the shop's check-in page", () => {
    expect(checkInUrl(String(id), "tok")).toBe(
      `https://lite.firespot.co/bookings/${String(id)}/check-in?code=tok`,
    );
  });

  it("shows the customer their PIN and QR once the booking is confirmed", () => {
    expect(bookingView(booking(), shop).checkIn).toEqual({
      pin: "7314",
      qrUrl: checkInUrl(String(id), "a".repeat(32)),
    });
  });

  it("hides the PIN before the booking is confirmed and after check-in", () => {
    expect(
      bookingView(booking({ status: "requested" }), shop).checkIn,
    ).toBeNull();
    expect(
      bookingView(booking({ status: "in_progress" }), shop).checkIn,
    ).toBeNull();
  });

  it("never shows the shop the customer's PIN", () => {
    expect(shopBookingView(booking(), shop).checkIn).toBeNull();
  });

  it("counts what's left of the balance after what was paid on the day", () => {
    const paid = booking({
      balancePayments: [
        { amount: 20_000, method: "paystack", paidAt: new Date() },
      ],
    });
    expect(balanceDue(paid)).toBe(10_000);
    expect(bookingView(paid, shop)).toMatchObject({
      balance: 30_000,
      balancePaid: 20_000,
      balanceDue: 10_000,
    });
  });

  it("owes nothing more once the balance is paid", () => {
    const paid = booking({
      balancePayments: [{ amount: 30_000, method: "cash", paidAt: new Date() }],
    });
    expect(balanceDue(paid)).toBe(0);
  });

  it("shows what the shop asked for and where to pay it", () => {
    const requestedAt = new Date("2026-11-19T14:00:00Z");
    const view = bookingView(
      booking({
        status: "in_progress",
        balanceRequest: { amount: 30_000, requestedAt, reference: "BKB-1" },
      }),
      shop,
    );
    expect(view.balanceRequest).toEqual({
      amount: 30_000,
      requestedAt,
      payUrl: balancePayUrl(String(id)),
    });
    expect(balancePayUrl("x")).toBe(
      "https://lite.firespot.co/activity/bookings/x/balance",
    );
  });

  it("names the sale to rate once the visit is done", () => {
    const saleId = new Types.ObjectId();
    const balanceSale = new Types.ObjectId();
    expect(
      bookingView(booking({ status: "done", saleId }), shop).feedbackSaleId,
    ).toBe(String(saleId));
    expect(
      bookingView(
        booking({
          status: "done",
          deposit: 0,
          balancePayments: [
            {
              amount: 40_000,
              method: "cash",
              paidAt: new Date(),
              saleId: balanceSale,
            },
          ],
        }),
        shop,
      ).feedbackSaleId,
    ).toBe(String(balanceSale));
    expect(bookingView(booking({ saleId }), shop).feedbackSaleId).toBeNull();
  });
});
