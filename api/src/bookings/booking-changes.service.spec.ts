import { Types } from "mongoose";
import { BookingChangesService } from "./booking-changes.service";

const HOUR = 3_600_000;
const startsAt = new Date("2026-11-19T09:00:00Z");
const before = (hours: number) => new Date(startsAt.getTime() - hours * HOUR);
const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function booking(extra: Record<string, unknown> = {}): any {
  return {
    _id: new Types.ObjectId(),
    merchantId: new Types.ObjectId(),
    sequence: 1,
    status: "confirmed",
    customerName: "Ifeoma Nwosu",
    startsAt,
    endsAt: new Date(startsAt.getTime() + 5 * HOUR),
    deposit: 10_000,
    depositPaidAt: before(72),
    saleId: new Types.ObjectId(),
    services: [{ name: "Knotless braids" }],
    ...extra,
  };
}

function setup(
  found: any,
  opts: { freeCancellations?: boolean; moved?: boolean } = {},
) {
  const updates: any[] = [];
  const bookingModel = {
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      if (opts.moved === false) return exec(null);
      const set = update.$set ?? {};
      return exec({ ...found, ...set });
    }),
  };
  const shop = {
    merchant: { businessName: "Aliyah Bada Stores", fullName: "Aliyah Bada" },
    timeZone: "Africa/Lagos",
    setup: {
      freeCancellations: opts.freeCancellations ?? true,
      freeCancellationHours: 24,
    },
    staff: [{ key: "ada", name: "Ada" }],
  };
  const shops = {
    load: jest.fn(() => Promise.resolve(shop)),
    assertOpen: jest.fn(() => Promise.resolve()),
  };
  const newTimes = (at: Date) => ({
    startsAt: at,
    endsAt: new Date(at.getTime() + 5 * HOUR),
    blockEndsAt: new Date(at.getTime() + 5.5 * HOUR),
  });
  const decisions = {
    freeTimes: jest.fn((_shop: any, _b: any, at: Date) =>
      Promise.resolve(newTimes(at)),
    ),
  };
  const money = {
    giveBack: jest.fn(() => Promise.resolve()),
    refundKept: jest.fn(() => Promise.resolve()),
  };
  const notifier = { bookingChanged: jest.fn(() => Promise.resolve()) };
  const service = new BookingChangesService(
    bookingModel as any,
    shops as any,
    decisions as any,
    money as any,
    notifier as any,
  );
  return { service, updates, shops, decisions, money, notifier };
}

describe("BookingChangesService: the customer cancels", () => {
  it("gets the deposit back outside the free window", async () => {
    const { service, updates, money } = setup(booking());

    const cancelled = await service.customerCancel(booking(), before(30));

    expect(updates[0].filter).toMatchObject({ status: "confirmed" });
    expect(updates[0].update.$set).toMatchObject({
      status: "cancelled",
      closedBy: "customer",
      depositKept: false,
    });
    expect(money.giveBack).toHaveBeenCalledWith(cancelled);
  });

  it("leaves the deposit with the shop inside the window", async () => {
    const { service, updates, money, notifier } = setup(booking());

    await service.customerCancel(booking(), before(3));

    expect(updates[0].update.$set.depositKept).toBe(true);
    expect(money.giveBack).not.toHaveBeenCalled();
    expect(notifier.bookingChanged).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ shop: expect.any(Array) }),
    );
  });

  it("always keeps it when the shop has no free cancellations", async () => {
    const { service, updates } = setup(booking(), { freeCancellations: false });

    await service.customerCancel(booking(), before(200));

    expect(updates[0].update.$set.depositKept).toBe(true);
  });

  it("refuses a booking that isn't confirmed any more", async () => {
    const { service } = setup(booking(), { moved: false });

    await expect(service.customerCancel(booking(), before(30))).rejects.toThrow(
      "This booking can't be changed now",
    );
  });
});

describe("BookingChangesService: the customer changes the time", () => {
  const later = new Date("2026-11-21T09:00:00Z");

  it("moves it at once outside the window, so reminders start again", async () => {
    const { service, updates, decisions } = setup(booking());

    await service.customerChangeTime(booking(), later, before(30));

    expect(decisions.freeTimes).toHaveBeenCalled();
    expect(updates[0].update.$set).toMatchObject({ startsAt: later });
    expect(updates[0].update.$unset).toMatchObject({
      remindedDayAt: 1,
      remindedSoonAt: 1,
      timeChange: 1,
    });
  });

  it("asks the shop inside the window and keeps the current time", async () => {
    const { service, updates } = setup(booking());

    await service.customerChangeTime(booking(), later, before(3));

    expect(updates[0].update.$set.startsAt).toBeUndefined();
    expect(updates[0].update.$set.timeChange).toMatchObject({
      startsAt: later,
    });
  });

  it("refuses the time it already has", async () => {
    const { service } = setup(booking());

    await expect(
      service.customerChangeTime(booking(), startsAt, before(30)),
    ).rejects.toThrow("Pick a different time");
  });
});

describe("BookingChangesService: the shop answers a time change", () => {
  const asked = {
    startsAt: new Date("2026-11-21T09:00:00Z"),
    endsAt: new Date("2026-11-21T14:00:00Z"),
    blockEndsAt: new Date("2026-11-21T14:30:00Z"),
    requestedAt: before(4),
  };

  it("moves the booking to the asked time once it's still free", async () => {
    const found = booking({ timeChange: asked });
    const { service, updates, decisions } = setup(found);

    await service.answerTimeChange(found, true);

    expect(decisions.freeTimes).toHaveBeenCalledWith(
      expect.anything(),
      found,
      asked.startsAt,
    );
    expect(updates[0].filter).toMatchObject({
      "timeChange.requestedAt": asked.requestedAt,
    });
    expect(updates[0].update.$set.startsAt).toEqual(asked.startsAt);
  });

  it("keeps the time and drops the request", async () => {
    const found = booking({ timeChange: asked });
    const { service, updates } = setup(found);

    await service.answerTimeChange(found, false);

    expect(updates[0].update).toEqual({ $unset: { timeChange: 1 } });
  });

  it("refuses when nothing was asked", async () => {
    const { service } = setup(booking());

    await expect(service.answerTimeChange(booking(), true)).rejects.toThrow(
      "There's no new time to answer",
    );
  });
});

describe("BookingChangesService: the shop cancels", () => {
  it("closes it with the reason and gives the deposit back", async () => {
    const { service, updates, money } = setup(booking());

    const cancelled = await service.shopCancel(booking(), "not_available");

    expect(updates[0].update.$set).toMatchObject({
      status: "cancelled",
      closedBy: "shop",
      cancelReason: "not_available",
    });
    expect(money.giveBack).toHaveBeenCalledWith(cancelled);
  });
});

describe("BookingChangesService: the shop refunds a kept deposit", () => {
  it("sends back the amount asked for", async () => {
    const kept = booking({ status: "cancelled", depositKept: true });
    const { service, money } = setup(kept);

    await service.refundKept(kept, 6_000);

    expect(money.refundKept).toHaveBeenCalledWith(kept, 6_000);
  });

  it("works after a no-show too", async () => {
    const kept = booking({ status: "no_show" });
    const { service, money } = setup(kept);

    await service.refundKept(kept, 10_000);

    expect(money.refundKept).toHaveBeenCalled();
  });

  it("refuses more than the deposit, a second refund, or a deposit not kept", async () => {
    const kept = booking({ status: "cancelled", depositKept: true });
    const { service } = setup(kept);

    await expect(service.refundKept(kept, 12_000)).rejects.toThrow(
      "Enter an amount up to",
    );
    await expect(
      service.refundKept(
        { ...kept, depositRefund: { amount: 1 } } as any,
        1_000,
      ),
    ).rejects.toThrow("already refunded");
    await expect(service.refundKept(booking(), 1_000)).rejects.toThrow(
      "Only a deposit you kept can be refunded",
    );
  });
});

describe("BookingChangesService: who attends", () => {
  it("gives the booking to someone free then", async () => {
    const { service, updates, shops } = setup(booking());

    await service.reassign(booking(), { key: "ada", name: "Ada" });

    expect(shops.assertOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      startsAt,
      { key: "ada", name: "Ada" },
      expect.anything(),
    );
    expect(updates[0].update.$set).toMatchObject({
      staffKey: "ada",
      staffName: "Ada",
    });
  });

  it("leaves it to anyone free", async () => {
    const { service, updates } = setup(booking({ staffKey: "ada" }));

    await service.reassign(booking({ staffKey: "ada" }), null);

    expect(updates[0].update).toEqual({
      $unset: { staffKey: 1, staffName: 1 },
    });
  });
});
