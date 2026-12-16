import { Types } from "mongoose";
import { BookingPaymentService } from "./booking-payment.service";

const merchantId = new Types.ObjectId();
const bookingId = new Types.ObjectId();
const startsAt = new Date("2026-11-19T09:00:00Z");
const paidAt = "2026-11-16T09:29:00Z";

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(
  opts: {
    booking?: Record<string, unknown> | null;
    instant?: boolean;
    claimed?: boolean;
  } = {},
) {
  const booking =
    opts.booking === null
      ? null
      : {
          _id: bookingId,
          merchantId,
          startsAt,
          deposit: 10_000,
          status: "held",
          customerName: "Ifeoma",
          services: [{ name: "Knotless braids" }],
          ...opts.booking,
        };
  const updates: Array<{ filter: any; update: any }> = [];
  const bookingModel = {
    findOne: jest.fn(() => exec(booking)),
    findById: jest.fn(() => exec(booking)),
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      if (filter.depositPaidAt === null && filter.status?.$in) {
        return exec(
          opts.claimed === false ? null : { ...booking, ...update.$set },
        );
      }
      if (filter.status?.$in?.includes("quoted") && !filter.depositPaidAt) {
        return exec({ ...booking, ...update.$set });
      }
      return exec(filter.capReservationStatus ? null : booking);
    }),
  };
  const counterModel = {
    findOneAndUpdate: jest.fn(() => Promise.resolve({ seq: 123 })),
  };
  const userModel = {
    findById: () => ({
      select: () => ({
        lean: () =>
          exec({
            activeHoursSetup: {
              appointmentAndReservation: {
                instantConfirmation: Boolean(opts.instant),
              },
            },
          }),
      }),
    }),
  };
  const money = {
    keep: jest.fn(() => Promise.resolve()),
    releaseHold: jest.fn(() => Promise.resolve()),
  };
  const notifier = {
    bookingChanged: jest.fn(() => Promise.resolve()),
    newRequest: jest.fn(() => Promise.resolve()),
  };
  const service = new BookingPaymentService(
    bookingModel as any,
    counterModel as any,
    userModel as any,
    money as any,
    notifier as any,
  );
  jest.spyOn((service as any).logger, "error").mockImplementation(() => {});
  return { service, bookingModel, counterModel, updates, money, notifier };
}

const paid = (amount = 1_000_000) => ({
  status: "success",
  reference: "BKG-1",
  amount,
  currency: "NGN",
  paid_at: paidAt,
});

describe("BookingPaymentService.confirmPayment", () => {
  it("sends a paid booking to the shop with a number and a reply deadline", async () => {
    const { service } = setup();
    const sent = await service.confirmPayment("BKG-1", paid());
    expect(sent).toMatchObject({
      sequence: 123,
      status: "requested",
      requestedAt: new Date(paidAt),
      respondBy: new Date("2026-11-16T13:29:00Z"),
    });
  });

  it("confirms at once when the shop confirms bookings itself", async () => {
    const { service, money } = setup({ instant: true });
    const sent = await service.confirmPayment("BKG-1", paid());
    expect(sent).toMatchObject({ status: "confirmed" });
    expect(sent?.respondBy).toBeUndefined();
    expect(money.keep).toHaveBeenCalledWith(sent);
  });

  it("keeps a quote's number and confirms it at once", async () => {
    const { service, counterModel } = setup({
      booking: {
        status: "quoted",
        sequence: 40,
        quote: { total: 95_000 },
        answerBy: new Date(),
      },
    });
    const sent = await service.confirmPayment("BKG-1", paid());
    expect(sent).toMatchObject({ status: "confirmed", sequence: 40 });
    expect(counterModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("takes payment on a quote", async () => {
    const { service, updates } = setup({ booking: { status: "quoted" } });
    await service.confirmPayment("BKG-1", paid());
    expect(updates[0].filter.status.$in).toContain("quoted");
  });

  it("confirms at once a booking the shop made itself", async () => {
    const { service } = setup({ booking: { bookedByShop: true } });
    const sent = await service.confirmPayment("BKG-1", paid());
    expect(sent).toMatchObject({ status: "confirmed" });
  });

  it("keeps the deposit's limit hold and tells the shop about the request", async () => {
    const { service, money, notifier, updates } = setup();
    const sent = await service.confirmPayment("BKG-1", {
      ...paid(),
      id: 99,
      fees: 15_000,
      channel: "card",
    });
    expect(updates[0].update.$set).toMatchObject({
      paystackTransactionId: 99,
      paystackFee: 150,
      paymentChannel: "card",
    });
    expect(money.releaseHold).not.toHaveBeenCalled();
    expect(money.keep).not.toHaveBeenCalled();
    expect(notifier.bookingChanged).toHaveBeenCalledWith(
      sent,
      expect.objectContaining({
        shop: ["New booking request", expect.stringContaining("Accept")],
      }),
    );
  });

  it("shows the shop the new request alert", async () => {
    const { service, notifier } = setup();
    const sent = await service.confirmPayment("BKG-1", paid());
    expect(notifier.newRequest).toHaveBeenCalledWith(
      sent,
      expect.stringMatching(/^1 service \. [A-Z][a-z]{2} \d{1,2}:\d{2} [AP]M$/),
    );
  });

  it("shows no request alert for a booking confirmed at once", async () => {
    const { service, notifier } = setup({ booking: { bookedByShop: true } });
    await service.confirmPayment("BKG-1", paid());
    expect(notifier.newRequest).not.toHaveBeenCalled();
  });

  it("gives the shop only until the start when that's sooner", async () => {
    const soon = new Date("2026-11-16T11:00:00Z");
    const { service } = setup({ booking: { startsAt: soon } });
    const sent = await service.confirmPayment("BKG-1", paid());
    expect(sent?.respondBy).toEqual(soon);
  });

  it("still sends a booking whose hold ran out before the money came", async () => {
    const { service, updates } = setup({ booking: { status: "expired" } });
    await service.confirmPayment("BKG-1", paid());
    expect(updates[0].filter.status.$in).toContain("expired");
  });

  it("ignores a payment for the wrong amount", async () => {
    const { service, counterModel } = setup();
    expect(await service.confirmPayment("BKG-1", paid(500_000))).toBeNull();
    expect(counterModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does nothing more for a deposit already recorded", async () => {
    const { service, counterModel } = setup({
      booking: { depositPaidAt: new Date(), status: "requested" },
    });
    await service.confirmPayment("BKG-1", paid());
    expect(counterModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does nothing when another delivery already claimed the payment", async () => {
    const { service, counterModel } = setup({ claimed: false });
    await service.confirmPayment("BKG-1", paid());
    expect(counterModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("logs and skips an unknown reference", async () => {
    const { service } = setup({ booking: null });
    expect(await service.confirmPayment("BKG-X", paid())).toBeNull();
  });
});

describe("BookingPaymentService.failPayment", () => {
  it("keeps the slot for ten more minutes and records why", async () => {
    const { service, updates } = setup();
    const before = Date.now();
    await service.failPayment("BKG-1", "Card declined");
    const { $set, $max } = updates[0].update;
    expect($set.failureReason).toBe("Card declined");
    expect($max.holdExpiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 10 * 60_000,
    );
  });

  it("never shortens a longer hold, such as a shop's deposit link", async () => {
    const { service, updates } = setup();
    await service.failPayment("BKG-1", "Card declined");
    expect(updates[0].update.$set.holdExpiresAt).toBeUndefined();
  });

  it("gives back the failed attempt's share of the daily limit", async () => {
    const { service, money } = setup();
    await service.failPayment("BKG-1", "Card declined");
    expect(money.releaseHold).toHaveBeenCalled();
  });
});
