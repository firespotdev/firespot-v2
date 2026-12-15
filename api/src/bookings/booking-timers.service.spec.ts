import { Types } from "mongoose";
import { BookingTimersService } from "./booking-timers.service";

const now = new Date("2026-11-16T10:00:00Z");
const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(lapsed: any[], verify: jest.Mock) {
  const bookingModel = {
    find: jest.fn(() => ({ limit: () => exec(lapsed) })),
  };
  const decisions = { closeUnanswered: jest.fn(() => Promise.resolve()) };
  const money = {
    retryMissingSales: jest.fn(() => Promise.resolve()),
    releaseHold: jest.fn(() => Promise.resolve()),
  };
  const refunder = { retryFailed: jest.fn(() => Promise.resolve()) };
  const payments = { confirmPayment: jest.fn(() => Promise.resolve()) };
  const reminders = { run: jest.fn(() => Promise.resolve()) };
  const balance = { retryMissingSales: jest.fn(() => Promise.resolve()) };
  const service = new BookingTimersService(
    bookingModel as any,
    decisions as any,
    money as any,
    refunder as any,
    payments as any,
    { verifyTransaction: verify } as any,
    reminders as any,
    balance as any,
  );
  return {
    service,
    bookingModel,
    decisions,
    money,
    refunder,
    payments,
    reminders,
    balance,
  };
}

const hold = () => ({
  _id: new Types.ObjectId(),
  paystackReference: "BKG-1",
});

describe("BookingTimersService.tick", () => {
  it("closes unanswered bookings and retries sales and refunds", async () => {
    const { service, decisions, money, refunder } = setup([], jest.fn());
    await service.tick(now);
    expect(decisions.closeUnanswered).toHaveBeenCalledWith(now);
    expect(money.retryMissingSales).toHaveBeenCalled();
    expect(refunder.retryFailed).toHaveBeenCalled();
  });

  it("sends reminders and retries balance sales", async () => {
    const { service, reminders, balance } = setup([], jest.fn());
    await service.tick(now);
    expect(reminders.run).toHaveBeenCalledWith(now);
    expect(balance.retryMissingSales).toHaveBeenCalled();
  });
});

describe("BookingTimersService.lapseUnpaidHolds", () => {
  it("looks only at holds that ran out a while ago", async () => {
    const { service, bookingModel } = setup([], jest.fn());
    await service.lapseUnpaidHolds(now);
    expect(bookingModel.find).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "held",
        capReservationStatus: "active",
        holdExpiresAt: { $lte: new Date("2026-11-16T09:45:00Z") },
      }),
    );
  });

  it("frees the limit hold of a deposit Paystack says wasn't paid", async () => {
    const verify = jest.fn(() => Promise.resolve({ status: "abandoned" }));
    const { service, money, payments } = setup([hold()], verify);
    await service.lapseUnpaidHolds(now);
    expect(money.releaseHold).toHaveBeenCalled();
    expect(payments.confirmPayment).not.toHaveBeenCalled();
  });

  it("sends a booking whose deposit was paid after all", async () => {
    const verify = jest.fn(() =>
      Promise.resolve({ status: "success", reference: "BKG-1" }),
    );
    const { service, money, payments } = setup([hold()], verify);
    await service.lapseUnpaidHolds(now);
    expect(payments.confirmPayment).toHaveBeenCalledWith(
      "BKG-1",
      expect.objectContaining({ status: "success" }),
    );
    expect(money.releaseHold).not.toHaveBeenCalled();
  });

  it("waits for the next tick when Paystack can't be reached", async () => {
    const verify = jest.fn(() => Promise.reject(new Error("down")));
    const { service, money, payments } = setup([hold()], verify);
    await service.lapseUnpaidHolds(now);
    expect(money.releaseHold).not.toHaveBeenCalled();
    expect(payments.confirmPayment).not.toHaveBeenCalled();
  });
});
