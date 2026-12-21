import { ConflictException } from "@nestjs/common";
import { Types } from "mongoose";
import { BookingDecisionsService } from "./booking-decisions.service";

const merchantId = new Types.ObjectId();
const bookingId = new Types.ObjectId();
const now = new Date("2026-11-16T10:00:00Z");
const startsAt = new Date("2026-11-19T09:00:00Z");

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

function setup(
  opts: {
    booking?: Record<string, unknown>;
    moved?: boolean;
    due?: any[];
  } = {},
) {
  const booking: any = {
    _id: bookingId,
    merchantId,
    customerUserId: new Types.ObjectId(),
    customerName: "Ifeoma",
    sequence: 1,
    status: "requested",
    startsAt,
    respondBy: new Date("2026-11-16T13:29:00Z"),
    deposit: 10_000,
    depositPaidAt: new Date("2026-11-16T09:29:00Z"),
    services: [
      {
        productId: new Types.ObjectId(),
        name: "Knotless braids",
        price: 40_000,
        durationMinutes: 240,
        gapMinutes: 30,
      },
    ],
    ...opts.booking,
  };
  const updates: Array<{ filter: any; update: any }> = [];
  const bookingModel = {
    findOneAndUpdate: jest.fn((filter: any, update: any) => {
      updates.push({ filter, update });
      return exec(
        opts.moved === false
          ? null
          : { ...booking, ...update.$set, status: update.$set.status },
      );
    }),
    find: jest.fn(() => ({ limit: () => exec(opts.due ?? []) })),
  };
  const userModel = {
    findById: () => ({
      select: () => ({ lean: () => exec({ businessName: "Firespor" }) }),
    }),
  };
  const shop = {
    merchant: { _id: merchantId, businessName: "Firespor" },
    timeZone: "Africa/Lagos",
  };
  const shops = {
    load: jest.fn(() => Promise.resolve(shop)),
    assertOpen: jest.fn(() => Promise.resolve()),
  };
  const money = {
    keep: jest.fn(() => Promise.resolve()),
    giveBack: jest.fn(() => Promise.resolve()),
  };
  const notifier = { bookingChanged: jest.fn(() => Promise.resolve()) };
  const service = new BookingDecisionsService(
    bookingModel as any,
    userModel as any,
    shops as any,
    money as any,
    notifier as any,
  );
  return { service, booking, updates, money, notifier, shops, bookingModel };
}

describe("BookingDecisionsService.accept", () => {
  it("confirms a request still in time and keeps the deposit as a sale", async () => {
    const { service, booking, updates, money, notifier } = setup();
    const accepted = await service.accept(booking, now);
    expect(updates[0].filter).toMatchObject({
      status: "requested",
      respondBy: { $gt: now },
    });
    expect(accepted.status).toBe("confirmed");
    expect(money.keep).toHaveBeenCalledWith(accepted);
    expect(notifier.bookingChanged).toHaveBeenCalledWith(
      accepted,
      expect.objectContaining({
        customer: ["Booking BK01 confirmed", expect.any(String)],
      }),
    );
  });

  it("refuses a request that was already answered or ran out", async () => {
    const { service, booking, money } = setup({ moved: false });
    await expect(service.accept(booking, now)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(money.keep).not.toHaveBeenCalled();
  });
});

describe("BookingDecisionsService.decline", () => {
  it("closes the request with the reason and refunds the deposit", async () => {
    const { service, booking, updates, money, notifier } = setup();
    const declined = await service.decline(
      booking,
      "fully_booked",
      undefined,
      now,
    );
    expect(updates[0].update.$set).toMatchObject({
      status: "declined",
      declineReason: "fully_booked",
      closedBy: "shop",
      closedAt: now,
    });
    expect(money.giveBack).toHaveBeenCalledWith(declined);
    const [, messages] = notifier.bookingChanged.mock.calls[0] as any;
    expect(messages.customer[1]).toContain("Fully booked that day");
    expect(messages.customer[1]).toContain("NGN 10,000.00 deposit");
  });
});

describe("BookingDecisionsService.suggest", () => {
  const later = new Date("2026-11-20T10:00:00Z");

  it("moves the booking to the free time and gives the customer a day to answer", async () => {
    const { service, booking, updates, shops } = setup();
    await service.suggest(booking, later, now);
    expect(shops.assertOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Array),
      later,
      null,
      { exceptBookingId: bookingId },
    );
    expect(updates[0].update.$set).toMatchObject({
      status: "suggested",
      requestedStartsAt: startsAt,
      startsAt: later,
      endsAt: new Date("2026-11-20T14:00:00Z"),
      blockEndsAt: new Date("2026-11-20T14:30:00Z"),
      answerBy: new Date("2026-11-17T10:00:00Z"),
    });
  });

  it("won't suggest the time already asked for", async () => {
    const { service, booking } = setup();
    await expect(service.suggest(booking, startsAt, now)).rejects.toThrow(
      "Pick a different time",
    );
  });

  it("only answers a request once", async () => {
    const { service, booking } = setup({ booking: { status: "suggested" } });
    await expect(service.suggest(booking, later, now)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it("reschedules a confirmed booking, which the customer then answers", async () => {
    const { service, booking, updates } = setup({
      booking: { status: "confirmed" },
    });
    await service.suggest(booking, later, now);
    expect(updates[0].filter).toMatchObject({ status: "confirmed" });
    expect(updates[0].update.$set).toMatchObject({
      status: "suggested",
      startsAt: later,
    });
    expect(updates[0].update.$unset).toMatchObject({ timeChange: 1 });
  });
});

describe("BookingDecisionsService.answer", () => {
  const suggested = {
    status: "suggested",
    answerBy: new Date("2026-11-17T10:00:00Z"),
  };

  it("confirms the new time when the customer takes it", async () => {
    const { service, booking, updates, money, notifier } = setup({
      booking: suggested,
    });
    const confirmed = await service.answer(booking, true, now);
    expect(notifier.bookingChanged).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        shop: expect.any(Array),
        customer: [
          expect.stringContaining("confirmed"),
          expect.stringContaining("See you"),
        ],
      }),
    );
    expect(updates[0].filter).toMatchObject({
      status: "suggested",
      answerBy: { $gt: now },
    });
    expect(confirmed.status).toBe("confirmed");
    expect(money.keep).toHaveBeenCalled();
  });

  it("takes another free time the customer picks on the same sheet", async () => {
    const { service, booking, updates, shops } = setup({ booking: suggested });
    const other = new Date("2026-11-19T12:00:00Z");
    await service.answer(booking, true, now, other);
    expect(shops.assertOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Array),
      other,
      null,
      { exceptBookingId: bookingId },
    );
    expect(updates[0].update.$set).toMatchObject({
      status: "confirmed",
      startsAt: other,
      endsAt: new Date("2026-11-19T16:00:00Z"),
      blockEndsAt: new Date("2026-11-19T16:30:00Z"),
    });
  });

  it("doesn't check the calendar again for the suggested time itself", async () => {
    const { service, booking, updates, shops } = setup({ booking: suggested });
    await service.answer(booking, true, now, startsAt);
    expect(shops.assertOpen).not.toHaveBeenCalled();
    expect(updates[0].update.$set.startsAt).toBeUndefined();
  });

  it("closes and refunds when the customer turns it down", async () => {
    const { service, booking, updates, money } = setup({ booking: suggested });
    await service.answer(booking, false, now);
    expect(updates[0].update.$set).toMatchObject({
      status: "declined",
      closedBy: "customer",
    });
    expect(money.giveBack).toHaveBeenCalled();
  });
});

describe("BookingDecisionsService.closeUnanswered", () => {
  it("closes a request the shop didn't answer and refunds it", async () => {
    const { booking } = setup();
    const { service, updates, money, notifier } = setup({ due: [booking] });
    await service.closeUnanswered(now);
    expect(updates[0].filter).toMatchObject({
      status: "requested",
      respondBy: { $lte: now },
    });
    expect(updates[0].update.$set).toMatchObject({
      status: "unanswered",
      closedBy: "shop",
      closedAt: now,
    });
    expect(money.giveBack).toHaveBeenCalled();
    const [, messages] = notifier.bookingChanged.mock.calls[0] as any;
    expect(messages.customer[0]).toBe("Booking BK01 expired");
  });

  it("leaves a booking another tick already closed", async () => {
    const { booking } = setup();
    const { service, money } = setup({ due: [booking], moved: false });
    await service.closeUnanswered(now);
    expect(money.giveBack).not.toHaveBeenCalled();
  });

  it("marks who didn't answer", async () => {
    const due = { status: "suggested", answerBy: now };
    const ctx = setup({ booking: due });
    const { service, updates, money, notifier } = setup({
      booking: due,
      due: [ctx.booking],
    });
    await service.closeUnanswered(now);
    expect(updates[0].filter).toMatchObject({ status: "suggested" });
    expect(updates[0].update.$set).toMatchObject({
      status: "unanswered",
      closedBy: "customer",
    });
    expect(money.giveBack).toHaveBeenCalled();
    expect(notifier.bookingChanged).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        shop: expect.any(Array),
        customer: expect.any(Array),
      }),
    );
  });
});

describe("BookingDecisionsService with quotes", () => {
  const asked = { status: "asked", deposit: 0, depositPaidAt: undefined };

  it("declines a quote request without a refund line", async () => {
    const { service, booking, updates, notifier } = setup({ booking: asked });
    await service.decline(booking, "unclear", undefined, now);
    expect(updates[0].filter.status).toEqual({ $in: ["requested", "asked"] });
    const [, messages] = notifier.bookingChanged.mock.calls[0] as any;
    expect(messages.customer[0]).toBe("Quote request BK01 declined");
    expect(messages.customer[1]).not.toContain("deposit");
  });

  it("looks for quotes nobody priced or paid in time", async () => {
    const { service, bookingModel } = setup();
    await service.closeUnanswered(now);
    const [filter] = bookingModel.find.mock.calls[0] as any;
    expect(filter.$or).toEqual(
      expect.arrayContaining([
        { status: "asked", respondBy: { $lte: now } },
        { status: "quoted", answerBy: { $lte: now } },
      ]),
    );
  });

  it("closes a quote request the shop never priced", async () => {
    const ctx = setup({ booking: { ...asked, respondBy: now } });
    const { service, updates, notifier } = setup({
      booking: asked,
      due: [ctx.booking],
    });
    await service.closeUnanswered(now);
    expect(updates[0].filter).toMatchObject({ status: "asked" });
    expect(updates[0].update.$set).toMatchObject({
      status: "unanswered",
      closedBy: "shop",
    });
    const [, messages] = notifier.bookingChanged.mock.calls[0] as any;
    expect(messages.customer[0]).toBe("Quote request BK01 expired");
    expect(messages.shop[0]).toBe("Quote request BK01 expired");
  });

  it("closes a quote the customer never paid", async () => {
    const quoted = {
      status: "quoted",
      deposit: 23_750,
      depositPaidAt: undefined,
    };
    const ctx = setup({ booking: { ...quoted, answerBy: now } });
    const { service, updates, notifier } = setup({
      booking: quoted,
      due: [ctx.booking],
    });
    await service.closeUnanswered(now);
    expect(updates[0].filter).toMatchObject({ status: "quoted" });
    expect(updates[0].update.$set).toMatchObject({
      status: "unanswered",
      closedBy: "customer",
    });
    const [, messages] = notifier.bookingChanged.mock.calls[0] as any;
    expect(messages.customer[0]).toBe("Quote BK01 expired");
    expect(messages.shop[1]).toContain("didn't pay the deposit in time");
  });
});
