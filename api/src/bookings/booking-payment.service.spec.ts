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
          ...opts.booking,
        };
  const updates: Array<{ filter: any; update: any }> = [];
  const bookingModel = {
    findOne: jest.fn(() => exec(booking)),
    findById: jest.fn(() => exec(booking)),
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      if (filter.depositPaidAt === null && filter.status?.$in) {
        return exec(opts.claimed === false ? null : { ...booking, ...update.$set });
      }
      if (filter.sequence === null) {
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
  const sales = { releaseOrderCollection: jest.fn(() => Promise.resolve()) };
  const service = new BookingPaymentService(
    bookingModel as any,
    counterModel as any,
    userModel as any,
    sales as any,
  );
  jest.spyOn((service as any).logger, "error").mockImplementation(() => {});
  return { service, bookingModel, counterModel, updates };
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
    const { service } = setup({ instant: true });
    const sent = await service.confirmPayment("BKG-1", paid());
    expect(sent).toMatchObject({ status: "confirmed" });
    expect(sent?.respondBy).toBeUndefined();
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
    expect(updates[0].filter.status).toEqual({ $in: ["held", "expired"] });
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
    const set = updates[0].update.$set;
    expect(set.failureReason).toBe("Card declined");
    expect(set.holdExpiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 10 * 60_000,
    );
  });
});
