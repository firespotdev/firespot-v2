import { Types } from "mongoose";
import { BookingMoneyService } from "./booking-money.service";
import { BookingRefunder } from "./booking-refunder";

const bookingId = new Types.ObjectId();
const merchantId = new Types.ObjectId();
const paidAt = new Date("2026-11-16T09:29:00Z");

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

const paidBooking = (extra: Record<string, unknown> = {}): any => ({
  _id: bookingId,
  merchantId,
  sequence: 1,
  deposit: 10_000,
  depositPaidAt: paidAt,
  paystackReference: "BKG-1",
  paystackFee: 150,
  capReservationDay: "2026-11-16",
  capReservationAmount: 10_000,
  capReservationStatus: "active",
  services: [{ name: "Knotless braids" }, { name: "Silk press" }],
  ...extra,
});

function moneySetup(opts: { held?: boolean; saleFails?: boolean } = {}) {
  const bookingModel = {
    updateOne: jest.fn(() => Promise.resolve()),
    findOneAndUpdate: jest.fn(() => exec(opts.held === false ? null : {})),
    find: jest.fn(() => ({ limit: () => exec([]) })),
  };
  const sales = {
    recordBookingSale: jest.fn(() =>
      opts.saleFails
        ? Promise.reject(new Error("db down"))
        : Promise.resolve({ _id: new Types.ObjectId() }),
    ),
    releaseOrderCollection: jest.fn(() => Promise.resolve()),
  };
  const refunder = { full: jest.fn(() => Promise.resolve()) };
  const service = new BookingMoneyService(
    bookingModel as any,
    sales as any,
    refunder as any,
  );
  jest.spyOn((service as any).logger, "error").mockImplementation(() => {});
  return { service, bookingModel, sales, refunder };
}

describe("BookingMoneyService.keep", () => {
  it("writes the deposit as a sale dated when it was paid, then frees the limit hold", async () => {
    const { service, sales, bookingModel } = moneySetup();
    await service.keep(paidBooking());
    expect(sales.recordBookingSale).toHaveBeenCalledWith(
      expect.objectContaining({
        id: bookingId,
        total: 10_000,
        description: "Booking BK01 deposit",
        completedAt: paidAt,
        paystackFee: 150,
        items: [
          expect.objectContaining({
            productName: "Deposit for Knotless braids, Silk press",
            price: 10_000,
            quantity: 1,
          }),
        ],
      }),
    );
    expect(bookingModel.updateOne).toHaveBeenCalled();
    expect(sales.releaseOrderCollection).toHaveBeenCalledWith(
      merchantId,
      "2026-11-16",
      10_000,
    );
  });

  it("does nothing for a booking with no deposit or a sale already", async () => {
    const { service, sales } = moneySetup();
    await service.keep(paidBooking({ deposit: 0 }));
    await service.keep(paidBooking({ saleId: new Types.ObjectId() }));
    expect(sales.recordBookingSale).not.toHaveBeenCalled();
  });

  it("keeps the limit hold when the sale couldn't be written", async () => {
    const { service, sales } = moneySetup({ saleFails: true });
    await service.keep(paidBooking());
    expect(sales.releaseOrderCollection).not.toHaveBeenCalled();
  });
});

describe("BookingMoneyService.giveBack", () => {
  it("refunds the deposit and frees the limit hold once", async () => {
    const { service, sales, refunder } = moneySetup();
    await service.giveBack(paidBooking());
    expect(refunder.full).toHaveBeenCalled();
    expect(sales.releaseOrderCollection).toHaveBeenCalledTimes(1);
  });

  it("doesn't free a hold that was already freed", async () => {
    const { service, sales } = moneySetup({ held: false });
    await service.giveBack(paidBooking());
    expect(sales.releaseOrderCollection).not.toHaveBeenCalled();
  });
});

function refunderSetup(createRefund: jest.Mock) {
  const bookingModel = { updateOne: jest.fn(() => Promise.resolve()) };
  const refunder = new BookingRefunder(
    bookingModel as any,
    {
      createRefund,
    } as any,
  );
  jest.spyOn((refunder as any).logger, "error").mockImplementation(() => {});
  return { refunder, bookingModel };
}

describe("BookingRefunder.full", () => {
  it("sends the whole deposit back in kobo and records it", async () => {
    const createRefund = jest.fn(() =>
      Promise.resolve({ id: 7, status: "pending" }),
    );
    const { refunder, bookingModel } = refunderSetup(createRefund);
    await refunder.full(paidBooking());
    expect(createRefund).toHaveBeenCalledWith(
      expect.objectContaining({ transaction: "BKG-1", amount: 1_000_000 }),
    );
    expect(bookingModel.updateOne).toHaveBeenCalledWith(
      { _id: bookingId },
      {
        $set: {
          refund: expect.objectContaining({
            status: "pending",
            amount: 10_000,
            paystackRefundId: 7,
            tries: 1,
          }),
        },
      },
    );
  });

  it("never sends a refund twice", async () => {
    const createRefund = jest.fn();
    const { refunder } = refunderSetup(createRefund);
    await refunder.full(
      paidBooking({ refund: { status: "pending", paystackRefundId: 7 } }),
    );
    await refunder.full(paidBooking({ refund: { status: "processed" } }));
    await refunder.full(paidBooking({ depositPaidAt: undefined }));
    expect(createRefund).not.toHaveBeenCalled();
  });

  it("records a failure so the timer tries again", async () => {
    const createRefund = jest.fn(() => Promise.reject(new Error("timeout")));
    const { refunder, bookingModel } = refunderSetup(createRefund);
    await refunder.full(paidBooking());
    expect(bookingModel.updateOne).toHaveBeenCalledWith(
      { _id: bookingId },
      {
        $set: {
          refund: expect.objectContaining({
            status: "failed",
            error: "timeout",
          }),
        },
      },
    );
  });
});
